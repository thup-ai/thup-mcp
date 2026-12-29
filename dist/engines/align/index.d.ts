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
export declare const ALIGN_MIN_SCORE = 0.35;
/** Minimum fraction of `original` samples that must fall inside `result` to score a candidate. */
export declare const ALIGN_MIN_OVERLAP = 0.6;
/** Recommended max edge in pixels (~0.1-0.2 s runtime, ~1 px accuracy on 1024 px inputs). */
export declare const ALIGN_INPUT_EDGE = 1024;
/** Convert an RGBA buffer into a Rec.709 grayscale image (alpha composited over white). */
export declare function grayFromRgba(rgba: ArrayLike<number>, width: number, height: number): GrayImage;
/** 2x2 area-averaged downscale. */
export declare function halve(img: GrayImage): GrayImage;
/** 3x3 box pre-smoothing followed by Sobel gradient magnitude (color & tone invariant). */
export declare function edges(img: GrayImage): GrayImage;
/** Fallback letterbox/pillarbox placement (`object-fit: contain`) in original coordinates. */
export declare function containPlacement(original: {
    width: number;
    height: number;
}, result: {
    width: number;
    height: number;
}): Placement;
/** Convert a normalized Placement into percentage CSS positioning for an overlay `<img>`. */
export declare function placementToCssPercent(placement: Placement): {
    left: string;
    top: string;
    width: string;
    height: string;
};
/**
 * Estimate the normalized rectangle of `result` aligned to `original` coordinates.
 * Recommended input long edge: `ALIGN_INPUT_EDGE` (1024 px). Run inside a Web Worker in browsers.
 */
export declare function alignResultToOriginal(original: GrayImage, result: GrayImage): CompareAlignment;
