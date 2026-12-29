/**
 * Zero-buffering streaming Base64 image extractor for Gemini & OpenAI JSON responses,
 * plus bounded 8 MiB multipart streaming writer for Cloudflare R2 (or compatible stores).
 *
 * Designed for 128 MB edge isolates (e.g., Cloudflare Workers) where `await response.json()`
 * on a 20-64 MB 4K/8K Base64 image payload triggers immediate OOM termination (Error 1102).
 *
 * Key capability: tracks structural JSON object frames so that Gemini thinking-model drafts
 * where `"thought": true` appears AFTER `"inlineData"` are automatically discarded via `onReset`
 * with zero in-memory buffering of the full image.
 *
 * Built and battle-tested in production at THUP.AI (https://thup.ai).
 */
export type ImageIoErrorCode = "PAYLOAD_TOO_LARGE" | "INVALID_JSON_RESPONSE" | "UNRESETTABLE_DRAFT_OVERFLOW" | "INVALID_MASK" | "MASK_REQUIRED" | "INTERLACED_PNG_UNSUPPORTED" | "INVALID_DIMENSIONS";
export declare class ImageIoError extends Error {
    readonly code: ImageIoErrorCode;
    constructor(code: ImageIoErrorCode, message?: string);
}
export interface R2UploadedPartLike {
    partNumber: number;
    etag: string;
}
export interface R2MultipartUploadLike {
    uploadPart(partNumber: number, value: Uint8Array): Promise<R2UploadedPartLike>;
    complete(parts: R2UploadedPartLike[]): Promise<unknown>;
    abort(): Promise<void>;
}
export interface R2BucketLike {
    put(key: string, value: Uint8Array, options?: Record<string, unknown>): Promise<unknown>;
    createMultipartUpload(key: string, options?: Record<string, unknown>): Promise<R2MultipartUploadLike>;
}
/** R2 multipart parts must share one size (>= 5 MiB) except the final part. */
export declare const R2_PART_SIZE: number;
/** Fixed-memory chunked multipart writer for Cloudflare R2 (or compatible storage). */
export declare class R2ChunkWriter {
    private bucket;
    private key;
    private options;
    private maxBytes;
    private partSize;
    private buffer;
    private filled;
    private total;
    private upload;
    private parts;
    constructor(bucket: R2BucketLike, key: string, options?: Record<string, unknown>, maxBytes?: number, partSize?: number);
    get size(): number;
    write(bytes: Uint8Array): Promise<void>;
    private flushPart;
    close(): Promise<number>;
    abort(): Promise<void>;
    reset(): Promise<void>;
}
/** Stream any ReadableStream directly into an R2ChunkWriter with bounded memory. */
export declare function streamToR2(body: ReadableStream<Uint8Array>, writer: R2ChunkWriter): Promise<number>;
export interface ExtractedJson {
    /** JSON response text with extracted/skipped base64 image payloads replaced by "". */
    skeleton: string;
    /** Decoded byte count of the accepted image payload written to `sink`. */
    imageBytes: number;
    /** Whether a non-thought image payload was found and emitted. */
    found: boolean;
}
export interface ExtractBase64Options {
    /**
     * Optional reset callback invoked when a Gemini thinking-draft image emits `"thought": true`
     * AFTER `"inlineData"`. Allows zero-buffering streaming directly into `R2ChunkWriter` while
     * cleanly discarding provisional drafts of arbitrary size.
     */
    onReset?: () => Promise<void> | void;
}
/**
 * Incrementally scan a Gemini (`inlineData.data` / `inline_data.data`) or OpenAI (`b64_json`)
 * JSON HTTP body stream, decoding the first final (non-thought) Base64 image directly into `sink`
 * while preserving the bounded JSON skeleton for `JSON.parse()` metadata/error inspection.
 */
export declare function extractBase64Image(body: ReadableStream<Uint8Array>, sink: (bytes: Uint8Array) => Promise<void>, maxSkeleton?: number, options?: ExtractBase64Options): Promise<ExtractedJson>;
