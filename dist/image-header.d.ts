/**
 * Zero-dependency image header parser for JPEG, PNG, and WebP.
 * Validates dimensions and MIME type locally before streaming bytes to THUP.AI.
 */
export type SupportedMime = "image/jpeg" | "image/png" | "image/webp";
export interface LocalImageInfo {
    mime: SupportedMime;
    width: number;
    height: number;
    bytes: number;
    megapixels: number;
    aspectRatio: string;
}
export declare const QUICK_RESTORE_MAX_UPLOAD_BYTES: number;
export declare function inspectImageBytes(buf: Uint8Array): LocalImageInfo;
