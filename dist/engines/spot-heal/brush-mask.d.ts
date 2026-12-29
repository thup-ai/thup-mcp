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
export declare function clamp01(value: number): number;
export declare function clampByte(value: number): number;
/** Remove duplicate or sub-pixel redundant points so segment loops stay fast. */
export declare function simplifyStrokePoints(points: readonly RetouchPoint[], minStep?: number): RetouchPoint[];
/**
 * Rasterize a brush stroke polyline into a tight ROI mask.
 * Returns `null` when the stroke lies completely outside the image or has no valid points.
 */
export declare function rasterizeStrokeMask(rawPoints: readonly RetouchPoint[], rawRadius: number, rawHardness: number, imgWidth: number, imgHeight: number, extraPad?: number): RasterizedStrokeMask | null;
/** Extract a rectangular sub-region from a full RGBA buffer. */
export declare function extractRectRgba(full: Uint8ClampedArray, fullWidth: number, rect: RetouchRect): Uint8ClampedArray;
/** Copy a rectangular RGBA patch back into a full RGBA buffer in place. */
export declare function blitRectRgba(full: Uint8ClampedArray, fullWidth: number, rect: RetouchRect, patch: Uint8ClampedArray): void;
/** Check whether any pixel in an RGBA buffer has alpha < 255. */
export declare function hasAlphaRgba(rgba: Uint8ClampedArray): boolean;
