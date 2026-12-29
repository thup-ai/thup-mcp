/**
 * Color-invariant sub-pixel registration for generative before/after image comparisons.
 *
 * Generative image APIs frequently snap outputs to discrete native aspect ratios or introduce
 * subtle crops, translations, and anisotropic scaling. Standard before/after slider libraries
 * assume pixel-identical geometry, causing visible jumps or ghosting across the split seam.
 *
 * This zero-dependency, DOM-free kernel estimates the normalized rectangle of `result` in
 * `original` coordinates by aligning Sobel edge-magnitude pyramids (invariant to colorization,
 * relighting, and contrast changes) via coarse-to-fine pattern search and residual refinement.
 *
 * Built and battle-tested in production at THUP.AI (https://thup.ai).
 */

export interface GrayImage {
  width: number;
  height: number;
  /** Row-major Rec.709 luminance in [0, 1]. */
  data: Float32Array;
}

/**
 * Normalized rectangle describing where the full `result` image sits in `original` coordinates
 * (`{ x: 0, y: 0, width: 1, height: 1 }` means exact overlap).
 */
export interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CompareAlignment {
  placement: Placement;
  /** Normalized cross-correlation (NCC) of Sobel edge magnitudes in [-1, 1]. */
  score: number;
  /** True only when NCC exceeds `ALIGN_MIN_SCORE` with sufficient overlap. */
  confident: boolean;
}

/** Minimum NCC required to trust the estimated registration (unrelated images score ~0-0.15). */
export const ALIGN_MIN_SCORE = 0.35;
/** Minimum fraction of `original` samples that must fall inside `result` to score a candidate. */
export const ALIGN_MIN_OVERLAP = 0.6;
/** Recommended max edge in pixels (~0.1-0.2 s runtime, ~1 px accuracy on 1024 px inputs). */
export const ALIGN_INPUT_EDGE = 1024;

const IDENTITY: Placement = { x: 0, y: 0, width: 1, height: 1 };

/** Convert an RGBA buffer into a Rec.709 grayscale image (alpha composited over white). */
export function grayFromRgba(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
): GrayImage {
  const data = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const a = rgba[i * 4 + 3]! / 255;
    const lum =
      (0.2126 * rgba[i * 4]! +
        0.7152 * rgba[i * 4 + 1]! +
        0.0722 * rgba[i * 4 + 2]!) /
      255;
    data[i] = lum * a + (1 - a);
  }
  return { width, height, data };
}

/** 2x2 area-averaged downscale. */
export function halve(img: GrayImage): GrayImage {
  const width = Math.max(1, Math.floor(img.width / 2));
  const height = Math.max(1, Math.floor(img.height / 2));
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(img.width - 1, x * 2);
      const sy = Math.min(img.height - 1, y * 2);
      const sx1 = Math.min(img.width - 1, sx + 1);
      const sy1 = Math.min(img.height - 1, sy + 1);
      data[y * width + x] =
        (img.data[sy * img.width + sx]! +
          img.data[sy * img.width + sx1]! +
          img.data[sy1 * img.width + sx]! +
          img.data[sy1 * img.width + sx1]!) /
        4;
    }
  }
  return { width, height, data };
}

const at = (img: GrayImage, x: number, y: number) =>
  img.data[
    Math.min(img.height - 1, Math.max(0, y)) * img.width +
      Math.min(img.width - 1, Math.max(0, x))
  ]!;

/** 3x3 box pre-smoothing followed by Sobel gradient magnitude (color & tone invariant). */
export function edges(img: GrayImage): GrayImage {
  const { width, height } = img;
  const smooth = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) sum += at(img, x + dx, y + dy);
      }
      smooth[y * width + x] = sum / 9;
    }
  }
  const s: GrayImage = { width, height, data: smooth };
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx =
        at(s, x + 1, y - 1) +
        2 * at(s, x + 1, y) +
        at(s, x + 1, y + 1) -
        at(s, x - 1, y - 1) -
        2 * at(s, x - 1, y) -
        at(s, x - 1, y + 1);
      const gy =
        at(s, x - 1, y + 1) +
        2 * at(s, x, y + 1) +
        at(s, x + 1, y + 1) -
        at(s, x - 1, y - 1) -
        2 * at(s, x, y - 1) -
        at(s, x + 1, y - 1);
      data[y * width + x] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return { width, height, data };
}

function sample(img: GrayImage, u: number, v: number): number {
  if (u < 0 || u > 1 || v < 0 || v > 1) return Number.NaN;
  const px = Math.min(img.width - 1, Math.max(0, u * img.width - 0.5));
  const py = Math.min(img.height - 1, Math.max(0, v * img.height - 0.5));
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(img.width - 1, x0 + 1);
  const y1 = Math.min(img.height - 1, y0 + 1);
  const fx = px - x0;
  const fy = py - y0;
  const d = img.data;
  const w = img.width;
  return (
    (d[y0 * w + x0]! * (1 - fx) + d[y0 * w + x1]! * fx) * (1 - fy) +
    (d[y1 * w + x0]! * (1 - fx) + d[y1 * w + x1]! * fx) * fy
  );
}

interface Grid {
  u: Float32Array;
  v: Float32Array;
  value: Float32Array;
}

function gridOf(img: GrayImage, cap: number): Grid {
  const stride = Math.max(1, Math.ceil(Math.sqrt((img.width * img.height) / cap)));
  const u: number[] = [];
  const v: number[] = [];
  const value: number[] = [];
  for (let y = Math.floor(stride / 2); y < img.height; y += stride) {
    for (let x = Math.floor(stride / 2); x < img.width; x += stride) {
      u.push((x + 0.5) / img.width);
      v.push((y + 0.5) / img.height);
      value.push(img.data[y * img.width + x]!);
    }
  }
  return {
    u: Float32Array.from(u),
    v: Float32Array.from(v),
    value: Float32Array.from(value),
  };
}

function score(grid: Grid, result: GrayImage, p: Placement): number {
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  const total = grid.u.length;
  for (let i = 0; i < total; i++) {
    const b = sample(
      result,
      (grid.u[i]! - p.x) / p.width,
      (grid.v[i]! - p.y) / p.height,
    );
    if (Number.isNaN(b)) continue;
    const a = grid.value[i]!;
    n++;
    sa += a;
    sb += b;
    saa += a * a;
    sbb += b * b;
    sab += a * b;
  }
  if (n < total * ALIGN_MIN_OVERLAP || n < 16) return -1;
  const va = saa - (sa * sa) / n;
  const vb = sbb - (sb * sb) / n;
  if (va <= 1e-9 || vb <= 1e-9) return -1;
  return (sab - (sa * sb) / n) / Math.sqrt(va * vb);
}

function warp(
  result: GrayImage,
  p: Placement,
  width: number,
  height: number,
): GrayImage {
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[y * width + x] = sample(
        result,
        ((x + 0.5) / width - p.x) / p.width,
        ((y + 0.5) / height - p.y) / p.height,
      );
    }
  }
  return { width, height, data };
}

const compose = (p: Placement, q: Placement): Placement => ({
  x: q.x + p.x * q.width,
  y: q.y + p.y * q.height,
  width: p.width * q.width,
  height: p.height * q.height,
});

const valid = (p: Placement) =>
  p.width >= 0.3 && p.height >= 0.3 && p.width <= 3 && p.height <= 3;

function refine(
  grid: Grid,
  result: GrayImage,
  start: Placement,
  startScore: number,
  step: number,
  minStep: number,
) {
  let best = start;
  let bestScore = startScore;
  for (let guard = 0; step >= minStep && guard < 400; guard++) {
    const s = step;
    const cx = best.x + best.width / 2;
    const cy = best.y + best.height / 2;
    const zoom = (k: number): Placement => ({
      x: cx - (best.width * k) / 2,
      y: cy - (best.height * k) / 2,
      width: best.width * k,
      height: best.height * k,
    });
    const moves: Placement[] = [
      { ...best, x: best.x + s },
      { ...best, x: best.x - s },
      { ...best, y: best.y + s },
      { ...best, y: best.y - s },
      { ...best, x: cx - (best.width + s) / 2, width: best.width + s },
      { ...best, x: cx - (best.width - s) / 2, width: best.width - s },
      { ...best, y: cy - (best.height + s) / 2, height: best.height + s },
      { ...best, y: cy - (best.height - s) / 2, height: best.height - s },
      zoom(1 + s),
      zoom(1 - s),
    ];
    let improved = false;
    for (const m of moves) {
      if (!valid(m)) continue;
      const value = score(grid, result, m);
      if (value > bestScore + 1e-7) {
        best = m;
        bestScore = value;
        improved = true;
      }
    }
    if (!improved) step /= 2;
  }
  return { placement: best, score: bestScore };
}

function cover(original: GrayImage, result: GrayImage): Placement {
  const ro = original.width / original.height;
  const rr = result.width / result.height;
  if (rr >= ro) {
    const width = rr / ro;
    return { x: (1 - width) / 2, y: 0, width, height: 1 };
  }
  const height = ro / rr;
  return { x: 0, y: (1 - height) / 2, width: 1, height };
}

/** Fallback letterbox/pillarbox placement (`object-fit: contain`) in original coordinates. */
export function containPlacement(
  original: { width: number; height: number },
  result: { width: number; height: number },
): Placement {
  const ro = original.width / original.height;
  const rr = result.width / result.height;
  if (rr >= ro) {
    const height = ro / rr;
    return { x: 0, y: (1 - height) / 2, width: 1, height };
  }
  const width = rr / ro;
  return { x: (1 - width) / 2, y: 0, width, height: 1 };
}

/** Convert a normalized Placement into percentage CSS positioning for an overlay `<img>`. */
export function placementToCssPercent(placement: Placement): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  return {
    left: `${(placement.x * 100).toFixed(4)}%`,
    top: `${(placement.y * 100).toFixed(4)}%`,
    width: `${(placement.width * 100).toFixed(4)}%`,
    height: `${(placement.height * 100).toFixed(4)}%`,
  };
}

function pyramid(img: GrayImage, minEdge: number): GrayImage[] {
  const levels = [img];
  while (Math.max(levels[0]!.width, levels[0]!.height) / 2 >= minEdge) {
    levels.unshift(halve(levels[0]!));
  }
  return levels;
}

/**
 * Estimate the normalized rectangle of `result` aligned to `original` coordinates.
 * Recommended input long edge: `ALIGN_INPUT_EDGE` (1024 px). Run inside a Web Worker in browsers.
 */
export function alignResultToOriginal(
  original: GrayImage,
  result: GrayImage,
): CompareAlignment {
  const oLevels = pyramid(original, 48).map(edges);
  const rLevels = pyramid(result, 48);
  const rEdges = rLevels.map(edges);
  const pick = (o: GrayImage) => {
    const target = Math.max(o.width, o.height);
    return rEdges.reduce((a, b) =>
      Math.abs(Math.max(b.width, b.height) - target) <
      Math.abs(Math.max(a.width, a.height) - target)
        ? b
        : a,
    );
  };

  // 1. Coarse global search on the smallest pyramid level (scale 0.6x-1.6x, shift +-40%).
  const o0 = oLevels[0]!;
  const r0 = pick(o0);
  const g0 = gridOf(o0, 1024);
  const base = cover(original, result);
  const candidates: { placement: Placement; score: number }[] = [];
  const consider = (placement: Placement) => {
    if (!valid(placement)) return;
    const value = score(g0, r0, placement);
    if (value > -1) candidates.push({ placement, score: value });
  };
  consider(IDENTITY);
  consider(containPlacement(original, result));
  for (let k = 0.6; k <= 1.6001; k *= 1.04) {
    for (let dy = -0.4; dy <= 0.4001; dy += 0.04) {
      for (let dx = -0.4; dx <= 0.4001; dx += 0.04) {
        const width = base.width * k;
        const height = base.height * k;
        consider({
          x: 0.5 + dx - width / 2,
          y: 0.5 + dy - height / 2,
          width,
          height,
        });
      }
    }
  }
  if (!candidates.length) {
    return { placement: IDENTITY, score: -1, confident: false };
  }
  candidates.sort((a, b) => b.score - a.score);
  const seeds: typeof candidates = [];
  for (const c of candidates) {
    if (
      seeds.every(
        (s) =>
          Math.abs(s.placement.x - c.placement.x) +
            Math.abs(s.placement.y - c.placement.y) +
            Math.abs(s.placement.width - c.placement.width) >
          0.06,
      )
    ) {
      seeds.push(c);
    }
    if (seeds.length === 4) break;
  }

  // 2. Coarse-to-fine pattern search across pyramid levels (down to ~0.25 px step).
  let finals = seeds;
  for (const [index, o] of oLevels.entries()) {
    const r = pick(o);
    const grid = gridOf(o, index === oLevels.length - 1 ? 16384 : 4096);
    const edge = Math.max(o.width, o.height);
    finals = finals.map((s) =>
      refine(
        grid,
        r,
        s.placement,
        score(grid, r, s.placement),
        index === 0 ? 0.04 : 2 / edge,
        0.25 / edge,
      ),
    );
    finals.sort((a, b) => b.score - a.score);
    if (index > 0) finals = finals.slice(0, 2);
  }

  // 3. Scale-matched residual pass: warp `result` into `original` scale before extracting edges,
  //    eliminating the ~0.3% edge-thickness scale bias when comparing mismatched resolutions.
  const oFine = oLevels[oLevels.length - 1]!;
  const rFine = rLevels[rLevels.length - 1]!;
  const gFine = gridOf(oFine, 16384);
  const fineEdge = Math.max(oFine.width, oFine.height);
  let placement = finals[0]!.placement;
  let finalScore = finals[0]!.score;
  for (let pass = 0; pass < 3; pass++) {
    const warped = edges(warp(rFine, placement, oFine.width, oFine.height));
    const residual = refine(
      gFine,
      warped,
      IDENTITY,
      score(gFine, warped, IDENTITY),
      2 / fineEdge,
      0.1 / fineEdge,
    );
    placement = compose(placement, residual.placement);
    finalScore = residual.score;
    const q = residual.placement;
    if (
      Math.max(
        Math.abs(q.x),
        Math.abs(q.y),
        Math.abs(q.width - 1),
        Math.abs(q.height - 1),
      ) <
      0.2 / fineEdge
    ) {
      break;
    }
  }

  // Snap near-identity alignments to exact unity to prevent sub-pixel resampling softness.
  if (
    Math.abs(placement.x) < 0.0015 &&
    Math.abs(placement.y) < 0.0015 &&
    Math.abs(placement.width - 1) < 0.003 &&
    Math.abs(placement.height - 1) < 0.003
  ) {
    placement = IDENTITY;
  }

  return {
    placement,
    score: finalScore,
    confident: finalScore >= ALIGN_MIN_SCORE,
  };
}
