/**
 * Pure-TS Spot Healing Brush & Clone Stamp pixel engine (zero DOM dependencies).
 *
 * Adaptive hybrid pipeline (runs on a tight local ROI crop inside the Web Worker):
 * 1. Small specks / hairline scratches (`maxInscribedRadius <= 5`):
 *    Telea Fast Marching Method (FMM, 2004) + subtle perimeter-matched monochrome grain.
 * 2. Medium / large blemishes & strokes (`maxInscribedRadius > 5`):
 *    - Compact holes: 2-level coarse-to-fine local-ring collar-SSD donor search.
 *    - Elongated / border strokes: Criminisi-inspired onion-peel exemplar synthesis
 *      (isophote priority preserves straight edges, stripes, collars).
 *    - Seamless blending: Warm-started Red-Black SOR Poisson solver (`Δu = div(∇donor)`)
 *      with Neumann boundary handling at image/alpha borders so there are zero edge halos.
 * 3. Clone Stamp:
 *    - `blend: "normal"` = direct alpha-feathered donor copy (`opacity * brushAlpha`).
 *    - `blend: "heal"` = Poisson seamless Healing Brush using the explicitly picked donor offset.
 */
import { clamp01, clampByte } from "./brush-mask.js";
// ---------------------------------------------------------------------------
// Fast Marching Method (Telea 2004)
// ---------------------------------------------------------------------------
const FMM_KNOWN = 0;
const FMM_BAND = 1;
const FMM_INSIDE = 2;
const FMM_TRANSPARENT = 3;
class MinHeap {
    indices;
    keys;
    count = 0;
    constructor(capacity) {
        const cap = Math.max(16, capacity);
        this.indices = new Int32Array(cap);
        this.keys = new Float32Array(cap);
    }
    get size() {
        return this.count;
    }
    push(index, key) {
        if (this.count >= this.indices.length) {
            const nextCap = this.indices.length * 2;
            const nextIdx = new Int32Array(nextCap);
            const nextKeys = new Float32Array(nextCap);
            nextIdx.set(this.indices);
            nextKeys.set(this.keys);
            this.indices = nextIdx;
            this.keys = nextKeys;
        }
        let pos = this.count++;
        this.indices[pos] = index;
        this.keys[pos] = key;
        while (pos > 0) {
            const parent = (pos - 1) >> 1;
            if (this.keys[parent] <= key)
                break;
            this.indices[pos] = this.indices[parent];
            this.keys[pos] = this.keys[parent];
            this.indices[parent] = index;
            this.keys[parent] = key;
            pos = parent;
        }
    }
    pop() {
        const top = this.indices[0];
        const lastPos = --this.count;
        if (lastPos > 0) {
            const idx = this.indices[lastPos];
            const key = this.keys[lastPos];
            let pos = 0;
            const half = lastPos >> 1;
            while (pos < half) {
                let child = (pos << 1) + 1;
                const right = child + 1;
                if (right < lastPos && this.keys[right] < this.keys[child]) {
                    child = right;
                }
                if (key <= this.keys[child])
                    break;
                this.indices[pos] = this.indices[child];
                this.keys[pos] = this.keys[child];
                pos = child;
            }
            this.indices[pos] = idx;
            this.keys[pos] = key;
        }
        return top;
    }
}
function solveEikonalPair(t1, k1, t2, k2) {
    if (k1 && k2) {
        const diff = t1 - t2;
        const disc = 2 - diff * diff;
        if (disc >= 0) {
            return 0.5 * (t1 + t2 + Math.sqrt(disc));
        }
        return Math.min(t1, t2) + 1;
    }
    if (k1)
        return t1 + 1;
    if (k2)
        return t2 + 1;
    return 1e9;
}
function solveEikonal(T, flags, w, h, x, y) {
    const idx = y * w + x;
    const kL = x > 0 && flags[idx - 1] === FMM_KNOWN;
    const kR = x + 1 < w && flags[idx + 1] === FMM_KNOWN;
    const kU = y > 0 && flags[idx - w] === FMM_KNOWN;
    const kD = y + 1 < h && flags[idx + w] === FMM_KNOWN;
    const tL = kL ? T[idx - 1] : 1e9;
    const tR = kR ? T[idx + 1] : 1e9;
    const tU = kU ? T[idx - w] : 1e9;
    const tD = kD ? T[idx + w] : 1e9;
    const tH = Math.min(tL, tR);
    const kH = kL || kR;
    const tV = Math.min(tU, tD);
    const kV = kU || kD;
    return solveEikonalPair(tH, kH, tV, kV);
}
function hashSigned(x, y) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    n = (n ^ (n >>> 16)) >>> 0;
    return (n / 0xffffffff) * 2 - 1;
}
/**
 * Telea Fast Marching Method inpainting in place on an RGBA ROI buffer.
 * Preserves transparent pixels (`alpha === 0`) untouched.
 */
export function inpaintTeleaRoi(rgba, w, h, binaryMask, matchGrain = false) {
    const total = w * h;
    const flags = new Uint8Array(total);
    const T = new Float32Array(total);
    const heap = new MinHeap(Math.max(64, total >> 2));
    // Optional perimeter grain estimate (monochrome luminance std dev on 3px outer ring).
    let ringSum = 0;
    let ringSqSum = 0;
    let ringCount = 0;
    for (let i = 0; i < total; i++) {
        if (rgba[i * 4 + 3] === 0) {
            flags[i] = FMM_TRANSPARENT;
            T[i] = 1e9;
        }
        else if (binaryMask[i]) {
            flags[i] = FMM_INSIDE;
            T[i] = 1e9;
        }
        else {
            flags[i] = FMM_KNOWN;
            T[i] = 0;
        }
    }
    // Seed narrow band: INSIDE pixels adjacent to at least one KNOWN pixel.
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const idx = row + x;
            if (flags[idx] !== FMM_INSIDE)
                continue;
            const adjKnown = (x > 0 && flags[idx - 1] === FMM_KNOWN) ||
                (x + 1 < w && flags[idx + 1] === FMM_KNOWN) ||
                (y > 0 && flags[idx - w] === FMM_KNOWN) ||
                (y + 1 < h && flags[idx + w] === FMM_KNOWN);
            if (adjKnown) {
                flags[idx] = FMM_BAND;
                T[idx] = 1;
                heap.push(idx, 1);
            }
        }
    }
    if (matchGrain) {
        for (let y = 0; y < h; y++) {
            const row = y * w;
            for (let x = 0; x < w; x++) {
                const idx = row + x;
                if (flags[idx] !== FMM_KNOWN)
                    continue;
                // Check if within 2px of an INSIDE/BAND pixel
                let near = false;
                for (let dy = -2; dy <= 2 && !near; dy++) {
                    const ny = y + dy;
                    if (ny < 0 || ny >= h)
                        continue;
                    const nrow = ny * w;
                    for (let dx = -2; dx <= 2; dx++) {
                        const nx = x + dx;
                        if (nx < 0 || nx >= w)
                            continue;
                        const f = flags[nrow + nx];
                        if (f === FMM_BAND || f === FMM_INSIDE) {
                            near = true;
                            break;
                        }
                    }
                }
                if (near) {
                    const p = idx * 4;
                    const lum = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
                    ringSum += lum;
                    ringSqSum += lum * lum;
                    ringCount++;
                }
            }
        }
    }
    const R = 3;
    const R2 = R * R;
    const filledOrder = [];
    while (heap.size > 0) {
        const idx = heap.pop();
        if (flags[idx] === FMM_KNOWN)
            continue;
        flags[idx] = FMM_KNOWN;
        const x = idx % w;
        const y = (idx - x) / w;
        // Estimate arrival-time gradient ∇T at (x, y)
        const gradTx = x > 0 && x + 1 < w && flags[idx - 1] === FMM_KNOWN && flags[idx + 1] === FMM_KNOWN
            ? 0.5 * (T[idx + 1] - T[idx - 1])
            : x > 0 && flags[idx - 1] === FMM_KNOWN
                ? T[idx] - T[idx - 1]
                : x + 1 < w && flags[idx + 1] === FMM_KNOWN
                    ? T[idx + 1] - T[idx]
                    : 0;
        const gradTy = y > 0 && y + 1 < h && flags[idx - w] === FMM_KNOWN && flags[idx + w] === FMM_KNOWN
            ? 0.5 * (T[idx + w] - T[idx - w])
            : y > 0 && flags[idx - w] === FMM_KNOWN
                ? T[idx] - T[idx - w]
                : y + 1 < h && flags[idx + w] === FMM_KNOWN
                    ? T[idx + w] - T[idx]
                    : 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumW = 0;
        let minR = 255;
        let maxR = 0;
        let minG = 255;
        let maxG = 0;
        let minB = 255;
        let maxB = 0;
        const y0 = Math.max(0, y - R);
        const y1 = Math.min(h - 1, y + R);
        const x0 = Math.max(0, x - R);
        const x1 = Math.min(w - 1, x + R);
        const tCenter = T[idx];
        for (let ny = y0; ny <= y1; ny++) {
            const dy = y - ny;
            const dy2 = dy * dy;
            const nrow = ny * w;
            for (let nx = x0; nx <= x1; nx++) {
                const dx = x - nx;
                const d2 = dx * dx + dy2;
                if (d2 === 0 || d2 > R2)
                    continue;
                const nIdx = nrow + nx;
                if (flags[nIdx] !== FMM_KNOWN)
                    continue;
                const dist = Math.sqrt(d2);
                const dir = Math.max(0.08, Math.abs(dx * gradTx + dy * gradTy) / dist);
                const dst = 1 / d2;
                const lev = 1 / (1 + Math.abs(tCenter - T[nIdx]));
                const weight = dir * dst * lev;
                const np = nIdx * 4;
                const nr = rgba[np];
                const ng = rgba[np + 1];
                const nb = rgba[np + 2];
                if (nr < minR)
                    minR = nr;
                if (nr > maxR)
                    maxR = nr;
                if (ng < minG)
                    minG = ng;
                if (ng > maxG)
                    maxG = ng;
                if (nb < minB)
                    minB = nb;
                if (nb > maxB)
                    maxB = nb;
                // First-order directional transport along local known image gradient
                let ixR = 0;
                let ixG = 0;
                let ixB = 0;
                let iyR = 0;
                let iyG = 0;
                let iyB = 0;
                if (nx > 0 && nx + 1 < w && flags[nIdx - 1] === FMM_KNOWN && flags[nIdx + 1] === FMM_KNOWN) {
                    const lp = (nIdx - 1) * 4;
                    const rp = (nIdx + 1) * 4;
                    ixR = 0.5 * (rgba[rp] - rgba[lp]);
                    ixG = 0.5 * (rgba[rp + 1] - rgba[lp + 1]);
                    ixB = 0.5 * (rgba[rp + 2] - rgba[lp + 2]);
                }
                if (ny > 0 && ny + 1 < h && flags[nIdx - w] === FMM_KNOWN && flags[nIdx + w] === FMM_KNOWN) {
                    const up = (nIdx - w) * 4;
                    const dp = (nIdx + w) * 4;
                    iyR = 0.5 * (rgba[dp] - rgba[up]);
                    iyG = 0.5 * (rgba[dp + 1] - rgba[up + 1]);
                    iyB = 0.5 * (rgba[dp + 2] - rgba[up + 2]);
                }
                // Dampen gradient extrapolation slightly to stay stable on noisy old scans
                sumR += weight * (nr + 0.5 * (ixR * dx + iyR * dy));
                sumG += weight * (ng + 0.5 * (ixG * dx + iyG * dy));
                sumB += weight * (nb + 0.5 * (ixB * dx + iyB * dy));
                sumW += weight;
            }
        }
        if (sumW > 0) {
            const p = idx * 4;
            const rVal = Math.max(minR, Math.min(maxR, sumR / sumW));
            const gVal = Math.max(minG, Math.min(maxG, sumG / sumW));
            const bVal = Math.max(minB, Math.min(maxB, sumB / sumW));
            rgba[p] = clampByte(rVal);
            rgba[p + 1] = clampByte(gVal);
            rgba[p + 2] = clampByte(bVal);
            filledOrder.push(idx);
        }
        // Advance 4-connected neighbors without per-iteration array allocation
        const advance = (nIdx) => {
            const f = flags[nIdx];
            if (f === FMM_INSIDE || f === FMM_BAND) {
                const nx = nIdx % w;
                const ny = (nIdx - nx) / w;
                const nextT = solveEikonal(T, flags, w, h, nx, ny);
                if (nextT < T[nIdx]) {
                    T[nIdx] = nextT;
                    flags[nIdx] = FMM_BAND;
                    heap.push(nIdx, nextT);
                }
            }
        };
        if (x > 0)
            advance(idx - 1);
        if (x + 1 < w)
            advance(idx + 1);
        if (y > 0)
            advance(idx - w);
        if (y + 1 < h)
            advance(idx + w);
    }
    // Subtle monochrome grain match for tiny spots on textured scans
    if (matchGrain && ringCount >= 16 && filledOrder.length > 0) {
        const mean = ringSum / ringCount;
        const variance = Math.max(0, ringSqSum / ringCount - mean * mean);
        const std = Math.sqrt(variance);
        // Only inject subtle grain when the surrounding ring actually has film texture (not flat gradient)
        const amp = std > 3.5 ? Math.min(7, (std - 3.5) * 0.28) : 0;
        if (amp > 0.3) {
            for (const idx of filledOrder) {
                const x = idx % w;
                const y = (idx - x) / w;
                const delta = hashSigned(x + 19, y + 37) * amp;
                const p = idx * 4;
                rgba[p] = clampByte(rgba[p] + delta);
                rgba[p + 1] = clampByte(rgba[p + 1] + delta);
                rgba[p + 2] = clampByte(rgba[p + 2] + delta);
            }
        }
    }
}
// ---------------------------------------------------------------------------
// Local-Ring Patch Search + Criminisi Exemplar Donor Synthesis
// ---------------------------------------------------------------------------
function synthesizeDonorRigid(rgba, w, h, binaryMask, validSrc, holePixels, holeBBox, donorOut, donorCollarValidOut) {
    const bw = holeBBox.x1 - holeBBox.x0;
    const bh = holeBBox.y1 - holeBBox.y0;
    // Rigid shift works best when the hole leaves plenty of clean room in the ROI
    if (bw > w - 12 || bh > h - 12 || bw > 220 || bh > 220)
        return false;
    // Build unmasked opaque collar (1..5px around hole) for alignment scoring
    const collarRaw = [];
    const cx0 = Math.max(0, holeBBox.x0 - 5);
    const cy0 = Math.max(0, holeBBox.y0 - 5);
    const cx1 = Math.min(w, holeBBox.x1 + 5);
    const cy1 = Math.min(h, holeBBox.y1 + 5);
    for (let y = cy0; y < cy1; y++) {
        const row = y * w;
        for (let x = cx0; x < cx1; x++) {
            const idx = row + x;
            if (!validSrc[idx])
                continue;
            // Check if within 4px of binaryMask
            let near = false;
            for (let dy = -4; dy <= 4 && !near; dy += 2) {
                const ny = y + dy;
                if (ny < 0 || ny >= h)
                    continue;
                const nrow = ny * w;
                for (let dx = -4; dx <= 4; dx += 2) {
                    const nx = x + dx;
                    if (nx < 0 || nx >= w)
                        continue;
                    if (binaryMask[nrow + nx]) {
                        near = true;
                        break;
                    }
                }
            }
            if (near)
                collarRaw.push(idx);
        }
    }
    if (collarRaw.length < 8)
        return false;
    // Subsample collar to <= 160 samples for O(1) shift evaluation
    const step = Math.max(1, Math.floor(collarRaw.length / 160));
    const collarX = new Int32Array(Math.ceil(collarRaw.length / step));
    const collarY = new Int32Array(collarX.length);
    const collarR = new Uint8Array(collarX.length);
    const collarG = new Uint8Array(collarX.length);
    const collarB = new Uint8Array(collarX.length);
    let collarLen = 0;
    for (let i = 0; i < collarRaw.length; i += step) {
        const idx = collarRaw[i];
        const x = idx % w;
        const y = (idx - x) / w;
        collarX[collarLen] = x;
        collarY[collarLen] = y;
        collarR[collarLen] = rgba[idx * 4];
        collarG[collarLen] = rgba[idx * 4 + 1];
        collarB[collarLen] = rgba[idx * 4 + 2];
        collarLen++;
    }
    // Subsample hole pixels for fast O(1) rejection; defer full hole check to winning candidates only!
    const probeStep = Math.max(1, Math.floor(holePixels.length / 56));
    const probeX = new Int32Array(Math.ceil(holePixels.length / probeStep));
    const probeY = new Int32Array(probeX.length);
    let probeLen = 0;
    for (let i = 0; i < holePixels.length; i += probeStep) {
        const idx = holePixels[i];
        const x = idx % w;
        const y = (idx - x) / w;
        probeX[probeLen] = x;
        probeY[probeLen] = y;
        probeLen++;
    }
    const dxMin = -holeBBox.x0;
    const dxMax = w - holeBBox.x1;
    const dyMin = -holeBBox.y0;
    const dyMax = h - holeBBox.y1;
    const isProbeValid = (dx, dy) => {
        for (let i = 0; i < probeLen; i++) {
            const sx = probeX[i] + dx;
            const sy = probeY[i] + dy;
            if (sx < 0 || sx >= w || sy < 0 || sy >= h || !validSrc[sy * w + sx]) {
                return false;
            }
        }
        return true;
    };
    const isFullHoleValid = (dx, dy) => {
        for (const idx of holePixels) {
            const hx = idx % w;
            const hy = (idx - hx) / w;
            const sx = hx + dx;
            const sy = hy + dy;
            if (sx < 0 || sx >= w || sy < 0 || sy >= h || !validSrc[sy * w + sx]) {
                return false;
            }
        }
        return true;
    };
    const minCollar = Math.max(4, collarLen >> 2);
    const scoreShift = (dx, dy, cutoff) => {
        const distPen = 0.12 * Math.hypot(dx, dy);
        if (distPen >= cutoff)
            return Infinity;
        let err = 0;
        let count = 0;
        const maxErrBudget = Number.isFinite(cutoff)
            ? (cutoff - distPen) * collarLen
            : Infinity;
        for (let i = 0; i < collarLen; i++) {
            const sx = collarX[i] + dx;
            const sy = collarY[i] + dy;
            if (sx < 0 || sx >= w || sy < 0 || sy >= h)
                continue;
            const sIdx = sy * w + sx;
            if (!validSrc[sIdx])
                continue;
            const sp = sIdx * 4;
            const dr = rgba[sp] - collarR[i];
            const dg = rgba[sp + 1] - collarG[i];
            const db = rgba[sp + 2] - collarB[i];
            err += dr * dr + dg * dg + db * db;
            count++;
            if (err > maxErrBudget)
                return Infinity;
        }
        if (count < minCollar)
            return Infinity;
        return err / count + distPen;
    };
    const coarseStride = Math.max(2, Math.min(6, Math.round(Math.max(w, h) / 48)));
    const topCandidates = [];
    for (let dy = dyMin; dy <= dyMax; dy += coarseStride) {
        for (let dx = dxMin; dx <= dxMax; dx += coarseStride) {
            if (dx === 0 && dy === 0)
                continue;
            if (!isProbeValid(dx, dy))
                continue;
            const cutoff = topCandidates.length < 6 ? Infinity : topCandidates[5].score;
            const score = scoreShift(dx, dy, cutoff);
            if (!Number.isFinite(score) || score >= cutoff)
                continue;
            if (!isFullHoleValid(dx, dy))
                continue;
            if (topCandidates.length < 6) {
                topCandidates.push({ dx, dy, score });
                topCandidates.sort((a, b) => a.score - b.score);
            }
            else {
                topCandidates[5] = { dx, dy, score };
                topCandidates.sort((a, b) => a.score - b.score);
            }
        }
    }
    if (topCandidates.length === 0)
        return false;
    let bestDx = topCandidates[0].dx;
    let bestDy = topCandidates[0].dy;
    let bestScore = topCandidates[0].score;
    // Fine stride-1 refinement around top coarse candidates
    const refineR = Math.min(4, coarseStride);
    for (const cand of topCandidates) {
        for (let oy = -refineR; oy <= refineR; oy++) {
            const dy = cand.dy + oy;
            if (dy < dyMin || dy > dyMax)
                continue;
            for (let ox = -refineR; ox <= refineR; ox++) {
                const dx = cand.dx + ox;
                if (dx < dxMin || dx > dxMax || (dx === 0 && dy === 0))
                    continue;
                if (!isProbeValid(dx, dy))
                    continue;
                const score = scoreShift(dx, dy, bestScore);
                if (score < bestScore && isFullHoleValid(dx, dy)) {
                    bestScore = score;
                    bestDx = dx;
                    bestDy = dy;
                }
            }
        }
    }
    // Copy winning donor patch into donorOut for all masked pixels
    for (const idx of holePixels) {
        const hx = idx % w;
        const hy = (idx - hx) / w;
        const sIdx = (hy + bestDy) * w + (hx + bestDx);
        const sp = sIdx * 4;
        const dp = idx * 4;
        donorOut[dp] = rgba[sp];
        donorOut[dp + 1] = rgba[sp + 1];
        donorOut[dp + 2] = rgba[sp + 2];
    }
    // Populate 1px outer collar on ∂Ω from `(x + bestDx, y + bestDy)` so Poisson boundary
    // gradients (`donor[p] - donor[q]`) measure donor-domain differences instead of canceling `target[q]`.
    const bx0 = Math.max(0, holeBBox.x0 - 1);
    const by0 = Math.max(0, holeBBox.y0 - 1);
    const bx1 = Math.min(w, holeBBox.x1 + 1);
    const by1 = Math.min(h, holeBBox.y1 + 1);
    for (let y = by0; y < by1; y++) {
        const sy = y + bestDy;
        if (sy < 0 || sy >= h)
            continue;
        const row = y * w;
        const sRow = sy * w;
        for (let x = bx0; x < bx1; x++) {
            const idx = row + x;
            if (binaryMask[idx])
                continue;
            const adj = (x > 0 && binaryMask[idx - 1] === 1) ||
                (x + 1 < w && binaryMask[idx + 1] === 1) ||
                (y > 0 && binaryMask[idx - w] === 1) ||
                (y + 1 < h && binaryMask[idx + w] === 1);
            if (!adj)
                continue;
            const sx = x + bestDx;
            if (sx < 0 || sx >= w)
                continue;
            const sIdx = sRow + sx;
            if (!validSrc[sIdx])
                continue;
            const sp = sIdx * 4;
            const dp = idx * 4;
            donorOut[dp] = rgba[sp];
            donorOut[dp + 1] = rgba[sp + 1];
            donorOut[dp + 2] = rgba[sp + 2];
            donorCollarValidOut[idx] = 1;
        }
    }
    return true;
}
/**
 * Optimized Criminisi-inspired onion-peel exemplar core:
 * - Incremental active frontier (never rescans the whole ROI per iteration).
 * - Bounded precomputed fallback ring centers (never scans 60k+ pixels per iteration).
 * - Subsampled patch comparison + early-exit on near-exact flat/smooth matches.
 * - Optional `(offsetXOut, offsetYOut)` recording for crisp multi-scale 4K upsampling.
 */
function synthesizeDonorExemplarCore(rgba, w, h, binaryMask, validSrc, inscribedRadius, donorOut, offsetXOut, offsetYOut) {
    const total = w * h;
    const p = Math.max(3, Math.min(7, Math.round(inscribedRadius * 0.5)));
    const patchDia = 2 * p + 1;
    const patchArea = patchDia * patchDia;
    // Precompute integral image of `validSrc` so checking whether a full (2p+1)x(2p+1) source
    // patch is 100% valid unmasked opaque pixels is O(1).
    const strideI = w + 1;
    const integral = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
        let rowSum = 0;
        const iRow = (y + 1) * strideI;
        const prevRow = y * strideI;
        const sRow = y * w;
        for (let x = 0; x < w; x++) {
            rowSum += validSrc[sRow + x];
            integral[iRow + x + 1] = integral[prevRow + x + 1] + rowSum;
        }
    }
    const validCenters = new Uint8Array(total);
    const allValidRaw = [];
    for (let y = p; y < h - p; y++) {
        const y0 = y - p;
        const y1 = y + p + 1;
        const r0 = y0 * strideI;
        const r1 = y1 * strideI;
        const row = y * w;
        for (let x = p; x < w - p; x++) {
            const x0 = x - p;
            const x1 = x + p + 1;
            const sum = integral[r1 + x1] -
                integral[r0 + x1] -
                integral[r1 + x0] +
                integral[r0 + x0];
            if (sum === patchArea) {
                const idx = row + x;
                validCenters[idx] = 1;
                if (((x - p) & 1) === 0 && ((y - p) & 1) === 0) {
                    allValidRaw.push(idx);
                }
            }
        }
    }
    if (allValidRaw.length === 0) {
        // Fallback if valid centers only occurred on odd coordinates
        for (let i = 0; i < total; i++) {
            if (validCenters[i])
                allValidRaw.push(i);
        }
    }
    if (allValidRaw.length === 0) {
        inpaintTeleaRoi(donorOut, w, h, binaryMask, false);
        return;
    }
    // Bounded fallback candidate list (<= 280 well-distributed valid centers across ROI)
    const fallbackStep = Math.max(1, Math.floor(allValidRaw.length / 280));
    const fallbackCenters = new Int32Array(Math.ceil(allValidRaw.length / fallbackStep));
    let fallbackLen = 0;
    for (let i = 0; i < allValidRaw.length; i += fallbackStep) {
        fallbackCenters[fallbackLen++] = allValidRaw[i];
    }
    const filled = new Uint8Array(total);
    const conf = new Float32Array(total);
    let remaining = 0;
    for (let i = 0; i < total; i++) {
        if (!binaryMask[i]) {
            filled[i] = 1;
            conf[i] = rgba[i * 4 + 3] === 0 ? 0 : 1;
        }
        else if (rgba[i * 4 + 3] === 0) {
            filled[i] = 1;
            conf[i] = 0;
        }
        else {
            remaining++;
        }
    }
    // Incremental active frontier list (unfilled pixels 4-adjacent to a filled pixel)
    const inFrontier = new Uint8Array(total);
    let frontier = new Int32Array(Math.max(64, Math.min(total, remaining * 2)));
    let frontierLen = 0;
    const pushFrontier = (idx) => {
        if (filled[idx] === 1 || inFrontier[idx] === 1)
            return;
        inFrontier[idx] = 1;
        if (frontierLen >= frontier.length) {
            const next = new Int32Array(frontier.length * 2);
            next.set(frontier);
            frontier = next;
        }
        frontier[frontierLen++] = idx;
    };
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const idx = row + x;
            if (filled[idx])
                continue;
            if ((x > 0 && filled[idx - 1] === 1) ||
                (x + 1 < w && filled[idx + 1] === 1) ||
                (y > 0 && filled[idx - w] === 1) ||
                (y + 1 < h && filled[idx + w] === 1)) {
                pushFrontier(idx);
            }
        }
    }
    const searchR = Math.max(20, Math.min(40, p * 5));
    const localStride = Math.max(2, Math.min(3, Math.floor(p * 0.5)));
    const maxIter = Math.min(260, Math.max(16, Math.ceil(remaining / Math.max(4, p)) + 16));
    const maxPatchEvals = 140_000;
    let totalEvals = 0;
    let iter = 0;
    // Reusable scratch buffers for known patch samples (at most 40 samples)
    const maxSamples = 40;
    const knownDx = new Int32Array(maxSamples);
    const knownDy = new Int32Array(maxSamples);
    const knownR = new Uint8Array(maxSamples);
    const knownG = new Uint8Array(maxSamples);
    const knownB = new Uint8Array(maxSamples);
    while (remaining > 0 && frontierLen > 0 && iter++ < maxIter && totalEvals < maxPatchEvals) {
        // Compact frontier & pick highest-priority front pixel in O(|frontier|) instead of O(w*h)
        let bestQ = -1;
        let bestPriority = -1;
        let writePos = 0;
        // If frontier is huge, stride scan slightly to keep priority selection O(<= 320)
        const fStride = Math.max(1, Math.floor(frontierLen / 320));
        for (let fi = 0; fi < frontierLen; fi++) {
            const idx = frontier[fi];
            if (filled[idx]) {
                inFrontier[idx] = 0;
                continue;
            }
            frontier[writePos++] = idx;
            if (fStride > 1 && fi % fStride !== 0 && bestQ >= 0)
                continue;
            const x = idx % w;
            const y = (idx - x) / w;
            const fL = x > 0 ? filled[idx - 1] : 0;
            const fR = x + 1 < w ? filled[idx + 1] : 0;
            const fU = y > 0 ? filled[idx - w] : 0;
            const fD = y + 1 < h ? filled[idx + w] : 0;
            // Fast 9-point patch confidence estimate (O(1) vs O(p^2))
            const yMin = Math.max(0, y - p);
            const yMax = Math.min(h - 1, y + p);
            const xMin = Math.max(0, x - p);
            const xMax = Math.min(w - 1, x + p);
            const cSum = conf[yMin * w + xMin] +
                conf[yMin * w + x] +
                conf[yMin * w + xMax] +
                conf[y * w + xMin] +
                conf[idx] +
                conf[y * w + xMax] +
                conf[yMax * w + xMin] +
                conf[yMax * w + x] +
                conf[yMax * w + xMax];
            const C = cSum / 9;
            // Contour normal from filled mask gradient + isophote alignment
            const nx = fR - fL;
            const ny = fD - fU;
            const nLen = Math.hypot(nx, ny) || 1;
            let maxIso = 0;
            const gy0 = Math.max(1, y - 1);
            const gy1 = Math.min(h - 2, y + 1);
            const gx0 = Math.max(1, x - 1);
            const gx1 = Math.min(w - 2, x + 1);
            for (let gy = gy0; gy <= gy1; gy++) {
                const grow = gy * w;
                for (let gx = gx0; gx <= gx1; gx++) {
                    const gIdx = grow + gx;
                    if (!filled[gIdx - 1] ||
                        !filled[gIdx + 1] ||
                        !filled[gIdx - w] ||
                        !filled[gIdx + w]) {
                        continue;
                    }
                    const lL = 0.3 * donorOut[(gIdx - 1) * 4] +
                        0.59 * donorOut[(gIdx - 1) * 4 + 1] +
                        0.11 * donorOut[(gIdx - 1) * 4 + 2];
                    const lR = 0.3 * donorOut[(gIdx + 1) * 4] +
                        0.59 * donorOut[(gIdx + 1) * 4 + 1] +
                        0.11 * donorOut[(gIdx + 1) * 4 + 2];
                    const lU = 0.3 * donorOut[(gIdx - w) * 4] +
                        0.59 * donorOut[(gIdx - w) * 4 + 1] +
                        0.11 * donorOut[(gIdx - w) * 4 + 2];
                    const lD = 0.3 * donorOut[(gIdx + w) * 4] +
                        0.59 * donorOut[(gIdx + w) * 4 + 1] +
                        0.11 * donorOut[(gIdx + w) * 4 + 2];
                    const ix = 0.5 * (lR - lL);
                    const iy = 0.5 * (lD - lU);
                    const dot = Math.abs((-iy * nx + ix * ny) / nLen);
                    if (dot > maxIso)
                        maxIso = dot;
                }
            }
            const priority = C * (0.15 + maxIso / 255);
            if (priority > bestPriority) {
                bestPriority = priority;
                bestQ = idx;
            }
        }
        frontierLen = writePos;
        if (bestQ < 0)
            break;
        const qx = bestQ % w;
        const qy = (bestQ - qx) / w;
        // Collect up to 40 evenly distributed known pixels inside target patch around (qx, qy)
        let rawKnown = 0;
        for (let dy = -p; dy <= p; dy++) {
            const ty = qy + dy;
            if (ty < 0 || ty >= h)
                continue;
            const trow = ty * w;
            for (let dx = -p; dx <= p; dx++) {
                const tx = qx + dx;
                if (tx < 0 || tx >= w)
                    continue;
                const tIdx = trow + tx;
                if (filled[tIdx] && donorOut[tIdx * 4 + 3] > 0)
                    rawKnown++;
            }
        }
        const sampleStep = Math.max(1, Math.ceil(rawKnown / maxSamples));
        let kLen = 0;
        let seen = 0;
        for (let dy = -p; dy <= p && kLen < maxSamples; dy++) {
            const ty = qy + dy;
            if (ty < 0 || ty >= h)
                continue;
            const trow = ty * w;
            for (let dx = -p; dx <= p && kLen < maxSamples; dx++) {
                const tx = qx + dx;
                if (tx < 0 || tx >= w)
                    continue;
                const tIdx = trow + tx;
                if (filled[tIdx] && donorOut[tIdx * 4 + 3] > 0) {
                    if (seen++ % sampleStep !== 0)
                        continue;
                    knownDx[kLen] = dx;
                    knownDy[kLen] = dy;
                    const tp = tIdx * 4;
                    knownR[kLen] = donorOut[tp];
                    knownG[kLen] = donorOut[tp + 1];
                    knownB[kLen] = donorOut[tp + 2];
                    kLen++;
                }
            }
        }
        // Search best valid source patch in local window around (qx, qy)
        const sx0 = Math.max(p, qx - searchR);
        const sx1 = Math.min(w - 1 - p, qx + searchR);
        const sy0 = Math.max(p, qy - searchR);
        const sy1 = Math.min(h - 1 - p, qy + searchR);
        let bestSx = -1;
        let bestSy = -1;
        let bestErr = Infinity;
        // Near-exact match threshold (avg RGB error <= ~2.5 per channel -> stops flat-region worst-case immediately)
        const goodEnoughErr = kLen * 18;
        const evalPatch = (sx, sy) => {
            totalEvals++;
            let err = 0;
            for (let i = 0; i < kLen; i++) {
                const sp = ((sy + knownDy[i]) * w + (sx + knownDx[i])) * 4;
                const dr = rgba[sp] - knownR[i];
                const dg = rgba[sp + 1] - knownG[i];
                const db = rgba[sp + 2] - knownB[i];
                err += dr * dr + dg * dg + db * db;
                if (err >= bestErr)
                    return err;
            }
            return err + 0.1 * kLen * Math.hypot(sx - qx, sy - qy);
        };
        // Coarse local window pass
        outerLocal: for (let sy = sy0; sy <= sy1; sy += localStride) {
            const row = sy * w;
            for (let sx = sx0; sx <= sx1; sx += localStride) {
                if (!validCenters[row + sx])
                    continue;
                const err = evalPatch(sx, sy);
                if (err < bestErr) {
                    bestErr = err;
                    bestSx = sx;
                    bestSy = sy;
                    if (bestErr <= goodEnoughErr)
                        break outerLocal;
                }
            }
        }
        // Bounded fallback ring list if local window had no valid centers (deep inside large hole)
        if (bestSx < 0) {
            for (let i = 0; i < fallbackLen; i++) {
                const cIdx = fallbackCenters[i];
                const sx = cIdx % w;
                const sy = (cIdx - sx) / w;
                const err = evalPatch(sx, sy);
                if (err < bestErr) {
                    bestErr = err;
                    bestSx = sx;
                    bestSy = sy;
                    if (bestErr <= goodEnoughErr)
                        break;
                }
            }
        }
        if (bestSx < 0)
            break;
        // Fine stride-1 refinement around winning coarse center (skip if already near-exact)
        if (bestErr > goodEnoughErr) {
            const rx0 = Math.max(p, bestSx - 1);
            const rx1 = Math.min(w - 1 - p, bestSx + 1);
            const ry0 = Math.max(p, bestSy - 1);
            const ry1 = Math.min(h - 1 - p, bestSy + 1);
            for (let sy = ry0; sy <= ry1; sy++) {
                const row = sy * w;
                for (let sx = rx0; sx <= rx1; sx++) {
                    if (!validCenters[row + sx])
                        continue;
                    const err = evalPatch(sx, sy);
                    if (err < bestErr) {
                        bestErr = err;
                        bestSx = sx;
                        bestSy = sy;
                    }
                }
            }
        }
        // Copy winning patch into all unfilled pixels of target patch & push newly exposed frontier neighbors
        const nextConf = Math.max(0.25, bestPriority);
        const offX = bestSx - qx;
        const offY = bestSy - qy;
        for (let dy = -p; dy <= p; dy++) {
            const ty = qy + dy;
            if (ty < 0 || ty >= h)
                continue;
            const trow = ty * w;
            const srow = (bestSy + dy) * w;
            for (let dx = -p; dx <= p; dx++) {
                const tx = qx + dx;
                if (tx < 0 || tx >= w)
                    continue;
                const tIdx = trow + tx;
                if (filled[tIdx])
                    continue;
                const sp = (srow + (bestSx + dx)) * 4;
                const tp = tIdx * 4;
                donorOut[tp] = rgba[sp];
                donorOut[tp + 1] = rgba[sp + 1];
                donorOut[tp + 2] = rgba[sp + 2];
                filled[tIdx] = 1;
                conf[tIdx] = nextConf;
                if (offsetXOut && offsetYOut) {
                    offsetXOut[tIdx] = offX;
                    offsetYOut[tIdx] = offY;
                }
                remaining--;
            }
        }
        // Enqueue unfilled pixels bordering the newly filled patch box
        const ny0 = Math.max(0, qy - p - 1);
        const ny1 = Math.min(h - 1, qy + p + 1);
        const nx0 = Math.max(0, qx - p - 1);
        const nx1 = Math.min(w - 1, qx + p + 1);
        for (let ny = ny0; ny <= ny1; ny++) {
            const nrow = ny * w;
            for (let nx = nx0; nx <= nx1; nx++) {
                const nIdx = nrow + nx;
                if (filled[nIdx] === 1 || inFrontier[nIdx] === 1)
                    continue;
                if ((nx > 0 && filled[nIdx - 1] === 1) ||
                    (nx + 1 < w && filled[nIdx + 1] === 1) ||
                    (ny > 0 && filled[nIdx - w] === 1) ||
                    (ny + 1 < h && filled[nIdx + w] === 1)) {
                    pushFrontier(nIdx);
                }
            }
        }
    }
    // If any straggler pixels remain (pathological stroke covering whole ROI), finish cleanly with Telea
    if (remaining > 0) {
        const leftover = new Uint8Array(total);
        for (let i = 0; i < total; i++) {
            if (!filled[i])
                leftover[i] = 1;
        }
        inpaintTeleaRoi(donorOut, w, h, leftover, false);
    }
}
/**
 * Multi-scale Criminisi exemplar synthesis:
 * - Small/medium ROIs run directly at 1:1.
 * - Large 4K strokes downsample 2x–4x to find donor offsets in ~15–40 ms, then project
 *   offsets back to full 4K resolution to copy crisp native-resolution donor texture!
 */
function synthesizeDonorExemplar(rgba, w, h, binaryMask, validSrc, holeCount, inscribedRadius, donorOut) {
    if (w * h <= 70_000 && holeCount <= 7_000 && Math.max(w, h) <= 320) {
        synthesizeDonorExemplarCore(rgba, w, h, binaryMask, validSrc, inscribedRadius, donorOut);
        return;
    }
    const scale = Math.max(2, Math.min(4, Math.ceil(Math.max(Math.max(w, h) / 260, Math.sqrt(Math.max(1, holeCount) / 5500)))));
    const sw = Math.max(8, Math.floor(w / scale));
    const sh = Math.max(8, Math.floor(h / scale));
    const sTotal = sw * sh;
    const sRgba = new Uint8ClampedArray(sTotal * 4);
    const sMask = new Uint8Array(sTotal);
    const sValid = new Uint8Array(sTotal);
    for (let sy = 0; sy < sh; sy++) {
        const y0 = sy * scale;
        const y1 = Math.min(h, y0 + scale);
        const sRow = sy * sw;
        for (let sx = 0; sx < sw; sx++) {
            const x0 = sx * scale;
            const x1 = Math.min(w, x0 + scale);
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            let aSum = 0;
            let cnt = 0;
            let anyMask = 0;
            let allValid = 1;
            for (let fy = y0; fy < y1; fy++) {
                const fRow = fy * w;
                for (let fx = x0; fx < x1; fx++) {
                    const fIdx = fRow + fx;
                    const fp = fIdx * 4;
                    rSum += rgba[fp];
                    gSum += rgba[fp + 1];
                    bSum += rgba[fp + 2];
                    aSum += rgba[fp + 3];
                    cnt++;
                    if (binaryMask[fIdx])
                        anyMask = 1;
                    if (!validSrc[fIdx])
                        allValid = 0;
                }
            }
            const cIdx = sRow + sx;
            const cp = cIdx * 4;
            const inv = 1 / Math.max(1, cnt);
            sRgba[cp] = Math.round(rSum * inv);
            sRgba[cp + 1] = Math.round(gSum * inv);
            sRgba[cp + 2] = Math.round(bSum * inv);
            sRgba[cp + 3] = aSum > 0 ? 255 : 0;
            sMask[cIdx] = anyMask;
            sValid[cIdx] = !anyMask && allValid ? 1 : 0;
        }
    }
    const sDonor = new Uint8ClampedArray(sRgba);
    const offsetX = new Int16Array(sTotal);
    const offsetY = new Int16Array(sTotal);
    synthesizeDonorExemplarCore(sRgba, sw, sh, sMask, sValid, Math.max(3, inscribedRadius / scale), sDonor, offsetX, offsetY);
    // Project coarse donor offsets back to crisp native full-resolution pixels (falling back to bilinear coarse donor)
    for (let y = 0; y < h; y++) {
        const cy = Math.min(sh - 1, Math.floor(y / scale));
        const fy = (y + 0.5) / scale - 0.5;
        const cy0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
        const cy1 = Math.min(sh - 1, cy0 + 1);
        const wy = Math.max(0, Math.min(1, fy - cy0));
        const row = y * w;
        const cRow = cy * sw;
        const r0 = cy0 * sw;
        const r1 = cy1 * sw;
        for (let x = 0; x < w; x++) {
            const idx = row + x;
            if (!binaryMask[idx] || rgba[idx * 4 + 3] === 0)
                continue;
            const cx = Math.min(sw - 1, Math.floor(x / scale));
            const cIdx = cRow + cx;
            const ox = offsetX[cIdx];
            const oy = offsetY[cIdx];
            const dp = idx * 4;
            if (ox !== 0 || oy !== 0) {
                const sx = x + ox * scale;
                const sy = y + oy * scale;
                if (sx >= 0 && sx < w && sy >= 0 && sy < h && validSrc[sy * w + sx]) {
                    const sp = (sy * w + sx) * 4;
                    donorOut[dp] = rgba[sp];
                    donorOut[dp + 1] = rgba[sp + 1];
                    donorOut[dp + 2] = rgba[sp + 2];
                    continue;
                }
            }
            // Bilinear upsample of coarse donor pixel
            const fx = (x + 0.5) / scale - 0.5;
            const cx0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
            const cx1 = Math.min(sw - 1, cx0 + 1);
            const wx = Math.max(0, Math.min(1, fx - cx0));
            const p00 = (r0 + cx0) * 4;
            const p10 = (r0 + cx1) * 4;
            const p01 = (r1 + cx0) * 4;
            const p11 = (r1 + cx1) * 4;
            const w00 = (1 - wx) * (1 - wy);
            const w10 = wx * (1 - wy);
            const w01 = (1 - wx) * wy;
            const w11 = wx * wy;
            donorOut[dp] = clampByte(sDonor[p00] * w00 +
                sDonor[p10] * w10 +
                sDonor[p01] * w01 +
                sDonor[p11] * w11);
            donorOut[dp + 1] = clampByte(sDonor[p00 + 1] * w00 +
                sDonor[p10 + 1] * w10 +
                sDonor[p01 + 1] * w01 +
                sDonor[p11 + 1] * w11);
            donorOut[dp + 2] = clampByte(sDonor[p00 + 2] * w00 +
                sDonor[p10 + 2] * w10 +
                sDonor[p01 + 2] * w01 +
                sDonor[p11 + 2] * w11);
        }
    }
}
// ---------------------------------------------------------------------------
// Warm-Started Red-Black SOR Poisson Seamless Blending (Pérez et al. 2003)
// ---------------------------------------------------------------------------
/**
 * Solves `Δu = div(∇donor)` inside `binaryMask` with Dirichlet boundary `u|_∂Ω = target|_∂Ω`
 * and Neumann zero-flux boundaries at image edges / transparent pixels, then composites
 * onto `targetRgba` in place weighted by `alphaMask * opacity`.
 *
 * When `donorCollarValid?.[q] === 1` for a boundary pixel `q ∈ ∂Ω`, `donorRgba[q]` holds the
 * shifted donor neighbor of `donorRgba[p]` so cross-boundary guidance `donor[p] - donor[q]`
 * is exact. Otherwise (`donorCollarValid` omitted or `0` at `q`), cross-boundary guidance is
 * dropped (`v_pq = 0`) so `target[q]` is never canceled out by an unshifted `donor[q] === target[q]`.
 */
export function poissonBlendRoi(targetRgba, donorRgba, w, h, alphaMask, binaryMask, opacity = 1, iterations = 50, donorCollarValid) {
    const total = w * h;
    const effOpacity = clamp01(opacity);
    if (effOpacity <= 1e-4)
        return;
    // Build dense list of opaque interior pixels and split by red/black parity for SOR
    const inOmega = new Uint8Array(total);
    const redList = [];
    const blackList = [];
    const allList = [];
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const idx = row + x;
            if (binaryMask[idx] && targetRgba[idx * 4 + 3] > 0) {
                inOmega[idx] = 1;
                allList.push(idx);
                if (((x + y) & 1) === 0)
                    redList.push(idx);
                else
                    blackList.push(idx);
            }
        }
    }
    const nMask = allList.length;
    if (nMask === 0)
        return;
    // Measure boundary DC color shift (target - donor on ∂Ω) for instant warm start
    let diffR = 0;
    let diffG = 0;
    let diffB = 0;
    let bndCount = 0;
    for (let i = 0; i < nMask; i++) {
        const idx = allList[i];
        const x = idx % w;
        const y = (idx - x) / w;
        const p = idx * 4;
        const check = (nIdx) => {
            if (!inOmega[nIdx] && targetRgba[nIdx * 4 + 3] > 0) {
                const tp = nIdx * 4;
                // Compare target rim against shifted donor collar when valid, else against adjacent interior donor pixel
                const refP = donorCollarValid?.[nIdx] === 1 ? tp : p;
                diffR += targetRgba[tp] - donorRgba[refP];
                diffG += targetRgba[tp + 1] - donorRgba[refP + 1];
                diffB += targetRgba[tp + 2] - donorRgba[refP + 2];
                bndCount++;
            }
        };
        if (x > 0)
            check(idx - 1);
        if (x + 1 < w)
            check(idx + 1);
        if (y > 0)
            check(idx - w);
        if (y + 1 < h)
            check(idx + w);
    }
    // If the mask touches NO opaque boundary pixels (e.g. entire image masked), fall back to direct copy
    if (bndCount === 0) {
        for (let i = 0; i < nMask; i++) {
            const idx = allList[i];
            const weight = alphaMask[idx] * effOpacity;
            const inv = 1 - weight;
            const p = idx * 4;
            targetRgba[p] = clampByte(targetRgba[p] * inv + donorRgba[p] * weight);
            targetRgba[p + 1] = clampByte(targetRgba[p + 1] * inv + donorRgba[p + 1] * weight);
            targetRgba[p + 2] = clampByte(targetRgba[p + 2] * inv + donorRgba[p + 2] * weight);
        }
        return;
    }
    const dcR = diffR / bndCount;
    const dcG = diffG / bndCount;
    const dcB = diffB / bndCount;
    // Working float planes for R, G, B (initialized to target outside Ω, warm-started donor inside Ω)
    const uR = new Float32Array(total);
    const uG = new Float32Array(total);
    const uB = new Float32Array(total);
    // 2-level coarse-to-fine warm start for large holes (>18k px): converges low-frequency
    // illumination 4x faster and cuts fine SOR iterations by ~2.5x!
    let coarseWarmed = false;
    if (nMask > 18_000 && w >= 64 && h >= 64) {
        const hw = Math.max(8, Math.ceil(w / 2));
        const hh = Math.max(8, Math.ceil(h / 2));
        const hTotal = hw * hh;
        const hTarget = new Uint8ClampedArray(hTotal * 4);
        const hDonor = new Uint8ClampedArray(hTotal * 4);
        const hAlpha = new Float32Array(hTotal);
        const hMask = new Uint8Array(hTotal);
        const hCollar = donorCollarValid ? new Uint8Array(hTotal) : undefined;
        for (let hy = 0; hy < hh; hy++) {
            const y0 = hy * 2;
            const y1 = Math.min(h - 1, y0 + 1);
            const hRow = hy * hw;
            for (let hx = 0; hx < hw; hx++) {
                const x0 = hx * 2;
                const x1 = Math.min(w - 1, x0 + 1);
                const i00 = y0 * w + x0;
                const i10 = y0 * w + x1;
                const i01 = y1 * w + x0;
                const i11 = y1 * w + x1;
                const hi = hRow + hx;
                const hp = hi * 4;
                const t00 = i00 * 4;
                const t10 = i10 * 4;
                const t01 = i01 * 4;
                const t11 = i11 * 4;
                hTarget[hp] = (targetRgba[t00] + targetRgba[t10] + targetRgba[t01] + targetRgba[t11]) >> 2;
                hTarget[hp + 1] = (targetRgba[t00 + 1] + targetRgba[t10 + 1] + targetRgba[t01 + 1] + targetRgba[t11 + 1]) >> 2;
                hTarget[hp + 2] = (targetRgba[t00 + 2] + targetRgba[t10 + 2] + targetRgba[t01 + 2] + targetRgba[t11 + 2]) >> 2;
                hTarget[hp + 3] =
                    targetRgba[t00 + 3] > 0 ||
                        targetRgba[t10 + 3] > 0 ||
                        targetRgba[t01 + 3] > 0 ||
                        targetRgba[t11 + 3] > 0
                        ? 255
                        : 0;
                hDonor[hp] = (donorRgba[t00] + donorRgba[t10] + donorRgba[t01] + donorRgba[t11]) >> 2;
                hDonor[hp + 1] = (donorRgba[t00 + 1] + donorRgba[t10 + 1] + donorRgba[t01 + 1] + donorRgba[t11 + 1]) >> 2;
                hDonor[hp + 2] = (donorRgba[t00 + 2] + donorRgba[t10 + 2] + donorRgba[t01 + 2] + donorRgba[t11 + 2]) >> 2;
                hDonor[hp + 3] = hTarget[hp + 3];
                const inCnt = (inOmega[i00] + inOmega[i10] + inOmega[i01] + inOmega[i11]);
                if (inCnt >= 2) {
                    hMask[hi] = 1;
                    hAlpha[hi] = 1;
                }
                else if (hCollar &&
                    (donorCollarValid[i00] === 1 ||
                        donorCollarValid[i10] === 1 ||
                        donorCollarValid[i01] === 1 ||
                        donorCollarValid[i11] === 1)) {
                    hCollar[hi] = 1;
                }
            }
        }
        poissonBlendRoi(hTarget, hDonor, hw, hh, hAlpha, hMask, 1, 40, hCollar);
        for (let y = 0; y < h; y++) {
            const hy = Math.min(hh - 1, y >> 1);
            const row = y * w;
            const hRow = hy * hw;
            for (let x = 0; x < w; x++) {
                const idx = row + x;
                const p = idx * 4;
                if (inOmega[idx]) {
                    const hp = (hRow + Math.min(hw - 1, x >> 1)) * 4;
                    uR[idx] = hTarget[hp];
                    uG[idx] = hTarget[hp + 1];
                    uB[idx] = hTarget[hp + 2];
                }
                else {
                    uR[idx] = targetRgba[p];
                    uG[idx] = targetRgba[p + 1];
                    uB[idx] = targetRgba[p + 2];
                }
            }
        }
        coarseWarmed = true;
    }
    if (!coarseWarmed) {
        for (let i = 0; i < total; i++) {
            const p = i * 4;
            if (inOmega[i]) {
                uR[i] = Math.max(0, Math.min(255, donorRgba[p] + dcR));
                uG[i] = Math.max(0, Math.min(255, donorRgba[p + 1] + dcG));
                uB[i] = Math.max(0, Math.min(255, donorRgba[p + 2] + dcB));
            }
            else {
                uR[i] = targetRgba[p];
                uG[i] = targetRgba[p + 1];
                uB[i] = targetRgba[p + 2];
            }
        }
    }
    // Precompute RHS (boundary Dirichlet sum + donor guidance divergence) & neighbor degree for Ω pixels
    const rhsR = new Float32Array(total);
    const rhsG = new Float32Array(total);
    const rhsB = new Float32Array(total);
    const invDeg = new Float32Array(total);
    for (let i = 0; i < nMask; i++) {
        const idx = allList[i];
        const x = idx % w;
        const y = (idx - x) / w;
        const p = idx * 4;
        const dR = donorRgba[p];
        const dG = donorRgba[p + 1];
        const dB = donorRgba[p + 2];
        let deg = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        const visitNeighbor = (nIdx) => {
            if (targetRgba[nIdx * 4 + 3] === 0)
                return; // Neumann boundary against transparent pixels
            deg++;
            const np = nIdx * 4;
            if (inOmega[nIdx]) {
                // Interior edge: full donor texture gradient v_pq = donor[p] - donor[q]
                sumR += dR - donorRgba[np];
                sumG += dG - donorRgba[np + 1];
                sumB += dB - donorRgba[np + 2];
            }
            else {
                // Dirichlet boundary value from target
                sumR += targetRgba[np];
                sumG += targetRgba[np + 1];
                sumB += targetRgba[np + 2];
                // Add donor cross-boundary gradient ONLY when `donor[q]` is a valid shifted collar pixel
                if (donorCollarValid?.[nIdx] === 1) {
                    sumR += dR - donorRgba[np];
                    sumG += dG - donorRgba[np + 1];
                    sumB += dB - donorRgba[np + 2];
                }
            }
        };
        if (x > 0)
            visitNeighbor(idx - 1);
        if (x + 1 < w)
            visitNeighbor(idx + 1);
        if (y > 0)
            visitNeighbor(idx - w);
        if (y + 1 < h)
            visitNeighbor(idx + w);
        rhsR[idx] = sumR;
        rhsG[idx] = sumG;
        rhsB[idx] = sumB;
        invDeg[idx] = deg > 0 ? 1 / deg : 0;
    }
    // Red-Black SOR iteration (omega = 1.75 gives ~6x faster convergence than Jacobi)
    const omega = 1.75;
    const baseIters = Math.max(15, Math.min(90, Math.round(iterations)));
    const iters = coarseWarmed ? Math.min(26, baseIters) : baseIters;
    const sweep = (list) => {
        for (const idx of list) {
            const inv = invDeg[idx];
            if (inv === 0)
                continue;
            const x = idx % w;
            const y = (idx - x) / w;
            let nR = rhsR[idx];
            let nG = rhsG[idx];
            let nB = rhsB[idx];
            if (x > 0 && inOmega[idx - 1]) {
                nR += uR[idx - 1];
                nG += uG[idx - 1];
                nB += uB[idx - 1];
            }
            if (x + 1 < w && inOmega[idx + 1]) {
                nR += uR[idx + 1];
                nG += uG[idx + 1];
                nB += uB[idx + 1];
            }
            if (y > 0 && inOmega[idx - w]) {
                nR += uR[idx - w];
                nG += uG[idx - w];
                nB += uB[idx - w];
            }
            if (y + 1 < h && inOmega[idx + w]) {
                nR += uR[idx + w];
                nG += uG[idx + w];
                nB += uB[idx + w];
            }
            const gsR = nR * inv;
            const gsG = nG * inv;
            const gsB = nB * inv;
            uR[idx] = uR[idx] + omega * (gsR - uR[idx]);
            uG[idx] = uG[idx] + omega * (gsG - uG[idx]);
            uB[idx] = uB[idx] + omega * (gsB - uB[idx]);
        }
    };
    for (let it = 0; it < iters; it++) {
        sweep(redList);
        sweep(blackList);
    }
    // Composite solved result smoothly using brush alpha * opacity (preserve alpha channel strictly)
    for (let i = 0; i < nMask; i++) {
        const idx = allList[i];
        const weight = clamp01(alphaMask[idx] * effOpacity);
        const inv = 1 - weight;
        const p = idx * 4;
        const sR = Math.max(0, Math.min(255, uR[idx]));
        const sG = Math.max(0, Math.min(255, uG[idx]));
        const sB = Math.max(0, Math.min(255, uB[idx]));
        targetRgba[p] = clampByte(targetRgba[p] * inv + sR * weight);
        targetRgba[p + 1] = clampByte(targetRgba[p + 1] * inv + sG * weight);
        targetRgba[p + 2] = clampByte(targetRgba[p + 2] * inv + sB * weight);
    }
}
// ---------------------------------------------------------------------------
// Public Entry Points: Spot Healing & Clone Stamp
// ---------------------------------------------------------------------------
/** Recommended ROI search padding around a spot-healing stroke (in pixels). */
export function spotHealSearchPad(radius) {
    return Math.max(40, Math.min(128, Math.ceil(radius * 2.0)));
}
/**
 * Apply Spot Healing Brush in place on `roiRgba`.
 * Transparent pixels (`alpha === 0`) are strictly preserved and never sampled as donors.
 */
export function applySpotHealRoi(roiRgba, roiW, roiH, alphaMask, binaryMask, maxInscribedRadius) {
    const total = roiW * roiH;
    const validSrc = new Uint8Array(total);
    const holeList = [];
    let hx0 = roiW;
    let hy0 = roiH;
    let hx1 = -1;
    let hy1 = -1;
    for (let y = 0; y < roiH; y++) {
        const row = y * roiW;
        for (let x = 0; x < roiW; x++) {
            const idx = row + x;
            const opaque = roiRgba[idx * 4 + 3] > 0;
            if (binaryMask[idx] && opaque) {
                holeList.push(idx);
                if (x < hx0)
                    hx0 = x;
                if (y < hy0)
                    hy0 = y;
                if (x + 1 > hx1)
                    hx1 = x + 1;
                if (y + 1 > hy1)
                    hy1 = y + 1;
            }
            else if (!binaryMask[idx] && opaque) {
                validSrc[idx] = 1;
            }
        }
    }
    if (holeList.length === 0)
        return;
    // Small specks & thin scratches (<= 5px inscribed radius): fast Telea FMM + subtle grain match
    if (maxInscribedRadius <= 5) {
        const healed = new Uint8ClampedArray(roiRgba);
        inpaintTeleaRoi(healed, roiW, roiH, binaryMask, true);
        for (const idx of holeList) {
            const w = clamp01(alphaMask[idx]);
            const inv = 1 - w;
            const p = idx * 4;
            roiRgba[p] = clampByte(roiRgba[p] * inv + healed[p] * w);
            roiRgba[p + 1] = clampByte(roiRgba[p + 1] * inv + healed[p + 1] * w);
            roiRgba[p + 2] = clampByte(roiRgba[p + 2] * inv + healed[p + 2] * w);
        }
        return;
    }
    // Medium / large strokes: synthesize donor texture, then Poisson-blend seamlessly
    const donor = new Uint8ClampedArray(roiRgba);
    const donorCollarValid = new Uint8Array(total);
    const holePixels = Int32Array.from(holeList);
    const rigidOk = synthesizeDonorRigid(roiRgba, roiW, roiH, binaryMask, validSrc, holePixels, { x0: hx0, y0: hy0, x1: hx1, y1: hy1 }, donor, donorCollarValid);
    if (!rigidOk) {
        synthesizeDonorExemplar(roiRgba, roiW, roiH, binaryMask, validSrc, holeList.length, maxInscribedRadius, donor);
    }
    const iters = Math.max(30, Math.min(75, Math.round(maxInscribedRadius * 3.5)));
    poissonBlendRoi(roiRgba, donor, roiW, roiH, alphaMask, binaryMask, 1, iters, rigidOk ? donorCollarValid : undefined);
}
/**
 * Apply Clone Stamp (`blend: "normal"`) or Healing Brush (`blend: "heal"`) on `roiRgba`,
 * sampling donor pixels from the immutable pre-stroke `fullRgba` at `(x + dx, y + dy)`.
 */
export function applyCloneStampRoi(fullRgba, fullW, fullH, roiRgba, roiRect, alphaMask, binaryMask, offset, opacity = 1, blend = "normal", maxInscribedRadius = 12) {
    const effOpacity = clamp01(opacity);
    if (effOpacity <= 1e-4)
        return;
    const dx = Math.round(offset.dx);
    const dy = Math.round(offset.dy);
    const { x: rx, y: ry, width: roiW, height: roiH } = roiRect;
    if (blend === "normal") {
        for (let ly = 0; ly < roiH; ly++) {
            const iy = ry + ly;
            const sy = iy + dy;
            if (sy < 0 || sy >= fullH)
                continue;
            const row = ly * roiW;
            const sRow = sy * fullW;
            for (let lx = 0; lx < roiW; lx++) {
                const a = alphaMask[row + lx];
                if (a <= 1e-4)
                    continue;
                const ix = rx + lx;
                const sx = ix + dx;
                if (sx < 0 || sx >= fullW)
                    continue;
                const dp = (row + lx) * 4;
                if (roiRgba[dp + 3] === 0)
                    continue; // Preserve transparent destination pixels
                const sp = (sRow + sx) * 4;
                if (fullRgba[sp + 3] === 0)
                    continue; // Do not clone transparent holes
                const w = a * effOpacity;
                const inv = 1 - w;
                roiRgba[dp] = clampByte(roiRgba[dp] * inv + fullRgba[sp] * w);
                roiRgba[dp + 1] = clampByte(roiRgba[dp + 1] * inv + fullRgba[sp + 1] * w);
                roiRgba[dp + 2] = clampByte(roiRgba[dp + 2] * inv + fullRgba[sp + 2] * w);
            }
        }
        return;
    }
    // Healing Brush (`blend === "heal"`): assemble donor ROI from `fullRgba` and run Poisson blend
    const donor = new Uint8ClampedArray(roiRgba);
    const effectiveMask = new Uint8Array(roiW * roiH);
    let anyValid = false;
    for (let ly = 0; ly < roiH; ly++) {
        const sy = ry + ly + dy;
        const row = ly * roiW;
        for (let lx = 0; lx < roiW; lx++) {
            const idx = row + lx;
            if (!binaryMask[idx])
                continue;
            const sx = rx + lx + dx;
            if (sx < 0 || sx >= fullW || sy < 0 || sy >= fullH)
                continue;
            const sp = (sy * fullW + sx) * 4;
            if (fullRgba[sp + 3] === 0 || roiRgba[idx * 4 + 3] === 0)
                continue;
            const dp = idx * 4;
            donor[dp] = fullRgba[sp];
            donor[dp + 1] = fullRgba[sp + 1];
            donor[dp + 2] = fullRgba[sp + 2];
            effectiveMask[idx] = 1;
            anyValid = true;
        }
    }
    if (!anyValid)
        return;
    // Populate donor's 1px outer collar from shifted source so guidance gradients across ∂Ω stay clean
    const donorCollarValid = new Uint8Array(roiW * roiH);
    for (let ly = 0; ly < roiH; ly++) {
        const sy = ry + ly + dy;
        if (sy < 0 || sy >= fullH)
            continue;
        const row = ly * roiW;
        for (let lx = 0; lx < roiW; lx++) {
            const idx = row + lx;
            if (effectiveMask[idx])
                continue;
            const adj = (lx > 0 && effectiveMask[idx - 1] === 1) ||
                (lx + 1 < roiW && effectiveMask[idx + 1] === 1) ||
                (ly > 0 && effectiveMask[idx - roiW] === 1) ||
                (ly + 1 < roiH && effectiveMask[idx + roiW] === 1);
            if (!adj)
                continue;
            const sx = rx + lx + dx;
            if (sx < 0 || sx >= fullW)
                continue;
            const sp = (sy * fullW + sx) * 4;
            if (fullRgba[sp + 3] === 0)
                continue;
            const dp = idx * 4;
            donor[dp] = fullRgba[sp];
            donor[dp + 1] = fullRgba[sp + 1];
            donor[dp + 2] = fullRgba[sp + 2];
            donorCollarValid[idx] = 1;
        }
    }
    const iters = Math.max(30, Math.min(75, Math.round(maxInscribedRadius * 3.5)));
    poissonBlendRoi(roiRgba, donor, roiW, roiH, alphaMask, effectiveMask, effOpacity, iters, donorCollarValid);
}
