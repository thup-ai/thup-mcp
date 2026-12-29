export type NormalizedPoint = readonly [number, number];
/**
 * Validate an OpenAI-convention alpha PNG mask (RGBA or Grayscale+Alpha, 8-bit or 16-bit)
 * using streaming decompression. Throws `MASK_REQUIRED` if completely opaque, or `INVALID_MASK`
 * if malformed or truncated.
 */
export declare function assertAlphaMaskHasEditablePixel(bytes: Uint8Array): Promise<void>;
/**
 * Stream-transcode an OpenAI-convention alpha mask PNG (`alpha < 255` = editable) into a
 * Gemini / binary RGB mask PNG (`255` = editable white, `0` = locked black) in < 300 KB RAM.
 */
export declare function convertAlphaMaskToBinaryRgbPng(bytes: Uint8Array): Promise<Uint8Array>;
/**
 * Zero-WASM scanline even-odd polygon rasterizer emitting an 8-bit grayscale binary mask PNG
 * (white 255 inside polygon, black 0 outside). Peak working memory < 128 KB at 4K (< 5 ms).
 */
export declare function renderPolygonMaskPng(width: number, height: number, polygon: readonly NormalizedPoint[]): Promise<Uint8Array>;
