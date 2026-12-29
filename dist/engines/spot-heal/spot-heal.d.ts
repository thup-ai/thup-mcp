import type { CloneBlendMode, RetouchRect } from "./types.js";
/**
 * Telea Fast Marching Method inpainting in place on an RGBA ROI buffer.
 * Preserves transparent pixels (`alpha === 0`) untouched.
 */
export declare function inpaintTeleaRoi(rgba: Uint8ClampedArray, w: number, h: number, binaryMask: Uint8Array, matchGrain?: boolean): void;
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
export declare function poissonBlendRoi(targetRgba: Uint8ClampedArray, donorRgba: Uint8ClampedArray, w: number, h: number, alphaMask: Float32Array, binaryMask: Uint8Array, opacity?: number, iterations?: number, donorCollarValid?: Uint8Array): void;
/** Recommended ROI search padding around a spot-healing stroke (in pixels). */
export declare function spotHealSearchPad(radius: number): number;
/**
 * Apply Spot Healing Brush in place on `roiRgba`.
 * Transparent pixels (`alpha === 0`) are strictly preserved and never sampled as donors.
 */
export declare function applySpotHealRoi(roiRgba: Uint8ClampedArray, roiW: number, roiH: number, alphaMask: Float32Array, binaryMask: Uint8Array, maxInscribedRadius: number): void;
/**
 * Apply Clone Stamp (`blend: "normal"`) or Healing Brush (`blend: "heal"`) on `roiRgba`,
 * sampling donor pixels from the immutable pre-stroke `fullRgba` at `(x + dx, y + dy)`.
 */
export declare function applyCloneStampRoi(fullRgba: Uint8ClampedArray, fullW: number, fullH: number, roiRgba: Uint8ClampedArray, roiRect: RetouchRect, alphaMask: Float32Array, binaryMask: Uint8Array, offset: {
    dx: number;
    dy: number;
}, opacity?: number, blend?: CloneBlendMode, maxInscribedRadius?: number): void;
