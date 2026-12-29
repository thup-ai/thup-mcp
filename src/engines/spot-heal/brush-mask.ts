/**
 * Pure-TS brush stroke rasterization and ROI RGBA helpers (zero DOM dependencies).
 *
 * Converts a polyline brush stroke into:
 * - a tight integer `maskRect` (bounding box of painted pixels),
 * - a padded `roiRect` (context region for patch search / convolution / Poisson boundary),
 * - a smooth float `alpha` matte (`0..1`) with cubic smoothstep falloff controlled by `hardness`,
 * - a `binaryMask` (`0 | 1`) and `maxInscribedRadius` for adaptive inpainting dispatch.
 */
import type { RetouchPoint, RetouchRect } from "./types.js";

export interface RasterizedStrokeMask {
  /** Tight bounding box of pixels where `alpha > 0`, in image coordinates. */
  maskRect: RetouchRect;
  /** Padded working ROI in image coordinates (`roiRect` always contains `maskRect`). */
  roiRect: RetouchRect;
  /** Smooth brush weight `0..1`, length `roiRect.width * roiRect.height`. */
  alpha: Float32Array;
  /** Binary stroke interior (`alpha >= 0.08`), length `roiRect.width * roiRect.height`. */
  binaryMask: Uint8Array;
  /** Count of pixels with `binaryMask[i] === 1`. */
  maskPixelCount: number;
  /** Approximate max distance from any masked pixel to the mask boundary (in px). */
  maxInscribedRadius: number;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

export function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/** Distance squared from point `(px, py)` to segment `(ax, ay)-(bx, by)`. */
function distSqToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

/** Remove duplicate or sub-pixel redundant points so segment loops stay fast. */
export function simplifyStrokePoints(
  points: readonly RetouchPoint[],
  minStep = 0.75,
): RetouchPoint[] {
  const out: RetouchPoint[] = [];
  const minStepSq = minStep * minStep;
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const prev = out[out.length - 1];
    if (!prev) {
      out.push({ x: pt.x, y: pt.y });
      continue;
    }
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    if (dx * dx + dy * dy >= minStepSq) {
      out.push({ x: pt.x, y: pt.y });
    }
  }
  if (points.length > 1 && out.length > 0) {
    const last = points[points.length - 1]!;
    const prev = out[out.length - 1]!;
    if (
      Number.isFinite(last.x) &&
      Number.isFinite(last.y) &&
      (last.x !== prev.x || last.y !== prev.y)
    ) {
      out.push({ x: last.x, y: last.y });
    }
  }
  return out;
}

/**
 * Exact 2-pass Chamfer-like distance transform inside a binary mask to estimate
 * the maximum inscribed radius (how "thick" the painted region actually is).
 */
function estimateMaxInscribedRadius(
  binaryMask: Uint8Array,
  width: number,
  height: number,
): number {
  const total = width * height;
  const dist = new Float32Array(total);
  const INF = width + height + 2;
  for (let i = 0; i < total; i++) {
    dist[i] = binaryMask[i] ? INF : 0;
  }
  // Forward pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      if (!binaryMask[idx]) continue;
      let d = dist[idx]!;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        d = 1;
      } else {
        const left = dist[idx - 1]! + 1;
        const up = dist[idx - width]! + 1;
        const ul = dist[idx - width - 1]! + 1.4142;
        const ur = dist[idx - width + 1]! + 1.4142;
        if (left < d) d = left;
        if (up < d) d = up;
        if (ul < d) d = ul;
        if (ur < d) d = ur;
      }
      dist[idx] = d;
    }
  }
  // Backward pass
  let maxDist = 0;
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const idx = row + x;
      if (!binaryMask[idx]) continue;
      let d = dist[idx]!;
      if (x < width - 1) {
        const right = dist[idx + 1]! + 1;
        if (right < d) d = right;
      }
      if (y < height - 1) {
        const down = dist[idx + width]! + 1;
        if (down < d) d = down;
        if (x > 0) {
          const dl = dist[idx + width - 1]! + 1.4142;
          if (dl < d) d = dl;
        }
        if (x < width - 1) {
          const dr = dist[idx + width + 1]! + 1.4142;
          if (dr < d) d = dr;
        }
      }
      dist[idx] = d;
      if (d > maxDist) maxDist = d;
    }
  }
  return maxDist;
}

/**
 * Rasterize a brush stroke polyline into a tight ROI mask.
 * Returns `null` when the stroke lies completely outside the image or has no valid points.
 */
export function rasterizeStrokeMask(
  rawPoints: readonly RetouchPoint[],
  rawRadius: number,
  rawHardness: number,
  imgWidth: number,
  imgHeight: number,
  extraPad = 0,
): RasterizedStrokeMask | null {
  if (imgWidth <= 0 || imgHeight <= 0) return null;
  const radius = Math.max(1, Number.isFinite(rawRadius) ? rawRadius : 1);
  const hardness = clamp01(Number.isFinite(rawHardness) ? rawHardness : 0.65);
  const points = simplifyStrokePoints(rawPoints, Math.max(0.5, radius * 0.12));
  if (points.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const reach = Math.ceil(radius) + 1;
  const mx0 = Math.max(0, Math.floor(minX - reach));
  const my0 = Math.max(0, Math.floor(minY - reach));
  const mx1 = Math.min(imgWidth, Math.ceil(maxX + reach));
  const my1 = Math.min(imgHeight, Math.ceil(maxY + reach));
  if (mx1 <= mx0 || my1 <= my0) return null;

  const pad = Math.max(0, Math.ceil(extraPad));
  const rx0 = Math.max(0, mx0 - pad);
  const ry0 = Math.max(0, my0 - pad);
  const rx1 = Math.min(imgWidth, mx1 + pad);
  const ry1 = Math.min(imgHeight, my1 + pad);
  const roiW = rx1 - rx0;
  const roiH = ry1 - ry0;

  const alpha = new Float32Array(roiW * roiH);
  const binaryMask = new Uint8Array(roiW * roiH);

  const rSq = radius * radius;
  const innerR = radius * hardness;
  const featherSpan = Math.max(1e-4, radius - innerR);
  const segCount = Math.max(1, points.length - 1);

  // Tight bounds for pixels that actually receive non-zero alpha.
  let tightX0 = imgWidth;
  let tightY0 = imgHeight;
  let tightX1 = -1;
  let tightY1 = -1;
  let maskPixelCount = 0;

  const localX0 = mx0 - rx0;
  const localY0 = my0 - ry0;
  const localX1 = mx1 - rx0;
  const localY1 = my1 - ry0;

  // For long strokes, rasterize per segment bbox to stay O(strokeLength * r^2) instead of O(bbox * segCount).
  const minDistSq = new Float32Array(roiW * roiH);
  minDistSq.fill(Infinity);

  if (points.length === 1) {
    const p0 = points[0]!;
    for (let ly = localY0; ly < localY1; ly++) {
      const py = ry0 + ly + 0.5;
      const dy = py - p0.y;
      const dy2 = dy * dy;
      if (dy2 > rSq) continue;
      const row = ly * roiW;
      for (let lx = localX0; lx < localX1; lx++) {
        const px = rx0 + lx + 0.5;
        const dx = px - p0.x;
        const d2 = dx * dx + dy2;
        if (d2 < minDistSq[row + lx]!) minDistSq[row + lx] = d2;
      }
    }
  } else {
    for (let s = 0; s < segCount; s++) {
      const a = points[s]!;
      const b = points[s + 1]!;
      const sx0 = Math.max(localX0, Math.floor(Math.min(a.x, b.x) - reach) - rx0);
      const sy0 = Math.max(localY0, Math.floor(Math.min(a.y, b.y) - reach) - ry0);
      const sx1 = Math.min(localX1, Math.ceil(Math.max(a.x, b.x) + reach) - rx0);
      const sy1 = Math.min(localY1, Math.ceil(Math.max(a.y, b.y) + reach) - ry0);
      for (let ly = sy0; ly < sy1; ly++) {
        const py = ry0 + ly + 0.5;
        const row = ly * roiW;
        for (let lx = sx0; lx < sx1; lx++) {
          const px = rx0 + lx + 0.5;
          const d2 = distSqToSegment(px, py, a.x, a.y, b.x, b.y);
          if (d2 < minDistSq[row + lx]!) minDistSq[row + lx] = d2;
        }
      }
    }
  }

  for (let ly = localY0; ly < localY1; ly++) {
    const row = ly * roiW;
    const iy = ry0 + ly;
    for (let lx = localX0; lx < localX1; lx++) {
      const d2 = minDistSq[row + lx]!;
      if (d2 >= rSq) continue;
      const dist = Math.sqrt(d2);
      let w: number;
      if (dist <= innerR) {
        w = 1;
      } else {
        const t = (dist - innerR) / featherSpan;
        // Cubic smoothstep falloff: 1 at innerR -> 0 at radius
        w = 1 - t * t * (3 - 2 * t);
      }
      if (w <= 1e-4) continue;
      alpha[row + lx] = w;
      if (w >= 0.08) {
        binaryMask[row + lx] = 1;
        maskPixelCount++;
      }
      const ix = rx0 + lx;
      if (ix < tightX0) tightX0 = ix;
      if (iy < tightY0) tightY0 = iy;
      if (ix + 1 > tightX1) tightX1 = ix + 1;
      if (iy + 1 > tightY1) tightY1 = iy + 1;
    }
  }

  if (tightX1 <= tightX0 || tightY1 <= tightY0) return null;

  // Ensure at least 1 binary pixel for sub-pixel/very-soft taps so healing always runs.
  if (maskPixelCount === 0) {
    const cx = Math.min(roiW - 1, Math.max(0, Math.round((tightX0 + tightX1) * 0.5) - rx0));
    const cy = Math.min(roiH - 1, Math.max(0, Math.round((tightY0 + tightY1) * 0.5) - ry0));
    binaryMask[cy * roiW + cx] = 1;
    alpha[cy * roiW + cx] = Math.max(alpha[cy * roiW + cx]!, 0.5);
    maskPixelCount = 1;
  }

  const maxInscribedRadius = estimateMaxInscribedRadius(binaryMask, roiW, roiH);

  return {
    maskRect: {
      x: tightX0,
      y: tightY0,
      width: tightX1 - tightX0,
      height: tightY1 - tightY0,
    },
    roiRect: {
      x: rx0,
      y: ry0,
      width: roiW,
      height: roiH,
    },
    alpha,
    binaryMask,
    maskPixelCount,
    maxInscribedRadius,
  };
}

/** Extract a rectangular sub-region from a full RGBA buffer. */
export function extractRectRgba(
  full: Uint8ClampedArray,
  fullWidth: number,
  rect: RetouchRect,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rect.width * rect.height * 4);
  const rowBytes = rect.width * 4;
  for (let y = 0; y < rect.height; y++) {
    const srcOffset = ((rect.y + y) * fullWidth + rect.x) * 4;
    out.set(full.subarray(srcOffset, srcOffset + rowBytes), y * rowBytes);
  }
  return out;
}

/** Copy a rectangular RGBA patch back into a full RGBA buffer in place. */
export function blitRectRgba(
  full: Uint8ClampedArray,
  fullWidth: number,
  rect: RetouchRect,
  patch: Uint8ClampedArray,
): void {
  const rowBytes = rect.width * 4;
  for (let y = 0; y < rect.height; y++) {
    const dstOffset = ((rect.y + y) * fullWidth + rect.x) * 4;
    const srcOffset = y * rowBytes;
    full.set(patch.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
  }
}

/** Check whether any pixel in an RGBA buffer has alpha < 255. */
export function hasAlphaRgba(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i]! < 255) return true;
  }
  return false;
}
