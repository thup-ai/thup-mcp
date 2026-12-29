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

export type ImageIoErrorCode =
  | "PAYLOAD_TOO_LARGE"
  | "INVALID_JSON_RESPONSE"
  | "UNRESETTABLE_DRAFT_OVERFLOW"
  | "INVALID_MASK"
  | "MASK_REQUIRED"
  | "INTERLACED_PNG_UNSUPPORTED"
  | "INVALID_DIMENSIONS";

export class ImageIoError extends Error {
  readonly code: ImageIoErrorCode;
  constructor(code: ImageIoErrorCode, message?: string) {
    super(message ?? code);
    this.name = "ImageIoError";
    this.code = code;
  }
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
  createMultipartUpload(
    key: string,
    options?: Record<string, unknown>,
  ): Promise<R2MultipartUploadLike>;
}

/** R2 multipart parts must share one size (>= 5 MiB) except the final part. */
export const R2_PART_SIZE = 8 * 1024 * 1024;

/** Fixed-memory chunked multipart writer for Cloudflare R2 (or compatible storage). */
export class R2ChunkWriter {
  private buffer: Uint8Array;
  private filled = 0;
  private total = 0;
  private upload: R2MultipartUploadLike | null = null;
  private parts: R2UploadedPartLike[] = [];

  constructor(
    private bucket: R2BucketLike,
    private key: string,
    private options: Record<string, unknown> = {},
    private maxBytes = 64 * 1024 * 1024,
    private partSize = R2_PART_SIZE,
  ) {
    this.buffer = new Uint8Array(partSize);
  }

  get size(): number {
    return this.total;
  }

  async write(bytes: Uint8Array): Promise<void> {
    this.total += bytes.length;
    if (this.total > this.maxBytes) {
      throw new ImageIoError("PAYLOAD_TOO_LARGE", `Stream exceeded maxBytes (${this.maxBytes})`);
    }
    let offset = 0;
    while (offset < bytes.length) {
      const take = Math.min(this.partSize - this.filled, bytes.length - offset);
      this.buffer.set(bytes.subarray(offset, offset + take), this.filled);
      this.filled += take;
      offset += take;
      if (this.filled === this.partSize) await this.flushPart();
    }
  }

  private async flushPart(): Promise<void> {
    this.upload ??= await this.bucket.createMultipartUpload(this.key, this.options);
    this.parts.push(
      await this.upload.uploadPart(this.parts.length + 1, this.buffer.slice(0, this.filled)),
    );
    this.filled = 0;
  }

  async close(): Promise<number> {
    if (!this.upload) {
      await this.bucket.put(this.key, this.buffer.slice(0, this.filled), this.options);
    } else {
      if (this.filled) await this.flushPart();
      await this.upload.complete(this.parts);
    }
    return this.total;
  }

  async abort(): Promise<void> {
    await this.upload?.abort().catch(() => undefined);
    this.upload = null;
  }

  async reset(): Promise<void> {
    await this.abort();
    this.parts = [];
    this.filled = 0;
    this.total = 0;
  }
}

/** Stream any ReadableStream directly into an R2ChunkWriter with bounded memory. */
export async function streamToR2(
  body: ReadableStream<Uint8Array>,
  writer: R2ChunkWriter,
): Promise<number> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      await writer.write(value);
    }
    return await writer.close();
  } catch (error) {
    await writer.abort();
    await reader.cancel().catch(() => undefined);
    throw error;
  }
}

const B64 = new Uint8Array(256).fill(255);
"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  .split("")
  .forEach((ch, i) => (B64[ch.charCodeAt(0)] = i));
B64["-".charCodeAt(0)] = 62;
B64["_".charCodeAt(0)] = 63;

class Base64Sink {
  private quad = new Uint8Array(4);
  private n = 0;
  private out: Uint8Array;
  private used = 0;

  constructor(
    private emit: (bytes: Uint8Array) => Promise<void>,
    chunk = 192 * 1024,
  ) {
    this.out = new Uint8Array(chunk);
  }

  async push(code: number): Promise<void> {
    const v = B64[code]!;
    if (v === 255) return;
    this.quad[this.n++] = v;
    if (this.n === 4) {
      this.out[this.used++] = (this.quad[0]! << 2) | (this.quad[1]! >> 4);
      this.out[this.used++] = ((this.quad[1]! & 15) << 4) | (this.quad[2]! >> 2);
      this.out[this.used++] = ((this.quad[2]! & 3) << 6) | this.quad[3]!;
      this.n = 0;
      if (this.used + 3 > this.out.length) await this.drain();
    }
  }

  private async drain(): Promise<void> {
    if (!this.used) return;
    await this.emit(this.out.slice(0, this.used));
    this.used = 0;
  }

  async finish(): Promise<void> {
    if (this.n === 2) this.out[this.used++] = (this.quad[0]! << 2) | (this.quad[1]! >> 4);
    if (this.n === 3) {
      this.out[this.used++] = (this.quad[0]! << 2) | (this.quad[1]! >> 4);
      this.out[this.used++] = ((this.quad[1]! & 15) << 4) | (this.quad[2]! >> 2);
    }
    this.n = 0;
    await this.drain();
  }
}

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

interface ObjectFrame {
  kind: "object";
  parentKey: string | null;
  thought: boolean;
  currentKey: string | null;
  expectingValue: boolean;
  literal: string;
  hasExtractedChild: boolean;
}
interface ArrayFrame {
  kind: "array";
}
type JsonFrame = ObjectFrame | ArrayFrame;

const DEFERRED_IMAGE_BUFFER_CAP = 4 * 1024 * 1024;

/**
 * Incrementally scan a Gemini (`inlineData.data` / `inline_data.data`) or OpenAI (`b64_json`)
 * JSON HTTP body stream, decoding the first final (non-thought) Base64 image directly into `sink`
 * while preserving the bounded JSON skeleton for `JSON.parse()` metadata/error inspection.
 */
export async function extractBase64Image(
  body: ReadableStream<Uint8Array>,
  sink: (bytes: Uint8Array) => Promise<void>,
  maxSkeleton = 2 * 1024 * 1024,
  options?: ExtractBase64Options,
): Promise<ExtractedJson> {
  const reader = body.getReader();
  const hasReset = typeof options?.onReset === "function";
  let skeleton = "";
  let pending = "";
  let mode: "json" | "string" | "payload" | "skip" = "json";
  let escape = false;
  let found = false;
  let imageBytes = 0;

  const frames: JsonFrame[] = [];
  let capturingKey = false;
  let keyBuf = "";
  let keyInvalid = false;

  let activePart: ObjectFrame | null = null;
  let payloadBuffered = false;
  let payloadBytes = 0;
  let deferredChunks: Uint8Array[] = [];
  let deferredBytes = 0;
  let deferredFlushed = false;
  let unresettableDraftFlushed = false;

  const decoder = new Base64Sink(async (bytes) => {
    payloadBytes += bytes.length;
    if (payloadBuffered) {
      if (!deferredFlushed && deferredBytes + bytes.length <= DEFERRED_IMAGE_BUFFER_CAP) {
        deferredChunks.push(bytes);
        deferredBytes += bytes.length;
        return;
      }
      if (!deferredFlushed) {
        for (const chunk of deferredChunks) await sink(chunk);
        deferredChunks = [];
        deferredFlushed = true;
      }
      deferredBytes += bytes.length;
      await sink(bytes);
      return;
    }
    imageBytes += bytes.length;
    await sink(bytes);
  });

  const flush = () => {
    if (!pending) return;
    skeleton += pending;
    pending = "";
    if (skeleton.length > maxSkeleton) {
      throw new ImageIoError(
        "INVALID_JSON_RESPONSE",
        `JSON skeleton exceeded maxSkeleton (${maxSkeleton})`,
      );
    }
  };

  const finalizeThoughtLiteral = (frame: ObjectFrame | undefined) => {
    if (!frame || !frame.expectingValue || frame.currentKey !== "thought") return;
    if (frame.literal === "true") frame.thought = true;
    frame.literal = "";
    frame.expectingValue = false;
    frame.currentKey = null;
  };

  const commitOrDiscardPart = async (closed: ObjectFrame) => {
    if (closed !== activePart) return;
    activePart = null;
    if (closed.thought) {
      if (hasReset) {
        await options!.onReset!();
        imageBytes = 0;
        found = false;
      } else if (!deferredFlushed) {
        deferredChunks = [];
        deferredBytes = 0;
        imageBytes = 0;
        found = false;
      } else {
        deferredChunks = [];
        deferredBytes = 0;
        imageBytes = 0;
        found = false;
        unresettableDraftFlushed = true;
      }
      deferredFlushed = false;
      return;
    }
    if (hasReset) {
      found = imageBytes > 0;
      return;
    }
    if (!deferredFlushed) {
      for (const chunk of deferredChunks) await sink(chunk);
      deferredChunks = [];
    }
    imageBytes = deferredBytes;
    deferredBytes = 0;
    deferredFlushed = false;
    found = imageBytes > 0;
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (let i = 0; i < value.length; i++) {
        const code = value[i]!;
        if (mode === "payload" || mode === "skip") {
          if (escape) {
            escape = false;
            if (code === 47 && mode === "payload") await decoder.push(code);
            continue;
          }
          if (code === 92) {
            escape = true;
            continue;
          }
          if (code === 34) {
            if (mode === "payload") {
              await decoder.finish();
              if (!activePart) {
                found = imageBytes > 0;
              } else if (payloadBytes === 0) {
                activePart.hasExtractedChild = false;
                activePart = null;
                deferredChunks = [];
                deferredBytes = 0;
                deferredFlushed = false;
              }
              payloadBuffered = false;
              payloadBytes = 0;
            }
            pending += '"';
            mode = "json";
            continue;
          }
          if (mode === "payload") await decoder.push(code);
          continue;
        }
        const ch = String.fromCharCode(code);
        if (mode === "string") {
          pending += ch;
          if (escape) {
            escape = false;
            if (capturingKey) keyInvalid = true;
          } else if (code === 92) {
            escape = true;
          } else if (code === 34) {
            mode = "json";
            if (capturingKey) {
              const top = frames[frames.length - 1];
              if (top?.kind === "object") {
                top.currentKey = keyInvalid ? null : keyBuf;
              }
              capturingKey = false;
              keyBuf = "";
              keyInvalid = false;
            }
          } else if (capturingKey) {
            if (keyBuf.length < 32) keyBuf += ch;
            else keyInvalid = true;
          }
          if (pending.length > 4096) flush();
          continue;
        }

        const top = frames[frames.length - 1];
        const topObj = top?.kind === "object" ? top : undefined;
        if (topObj?.expectingValue && topObj.currentKey === "thought") {
          if (code >= 97 && code <= 122) {
            if (topObj.literal.length < 10) topObj.literal += ch;
            pending += ch;
            if (pending.length > 4096) flush();
            continue;
          }
          if (topObj.literal.length > 0) {
            finalizeThoughtLiteral(topObj);
          } else if (code === 32 || code === 9 || code === 10 || code === 13) {
            pending += ch;
            if (pending.length > 4096) flush();
            continue;
          } else if (code !== 34 && code !== 123 && code !== 91) {
            topObj.expectingValue = false;
            topObj.currentKey = null;
          }
        }

        if (code === 34) {
          pending += ch;
          if (topObj && !topObj.expectingValue) {
            mode = "string";
            capturingKey = true;
            keyBuf = "";
            keyInvalid = false;
            continue;
          }
          const valKey = topObj?.expectingValue ? topObj.currentKey : null;
          if (topObj) {
            topObj.expectingValue = false;
            topObj.currentKey = null;
            topObj.literal = "";
          }
          if (valKey === "thoughtSignature" || valKey === "thought_signature") {
            mode = "skip";
          } else if (valKey === "b64_json") {
            if (found || activePart || unresettableDraftFlushed) {
              mode = "skip";
            } else {
              mode = "payload";
              payloadBuffered = false;
              payloadBytes = 0;
            }
          } else if (
            valKey === "data" &&
            topObj &&
            (topObj.parentKey === "inlineData" || topObj.parentKey === "inline_data")
          ) {
            const parent = frames[frames.length - 2];
            const partFrame = parent?.kind === "object" ? parent : null;
            if (
              (partFrame && partFrame.thought) ||
              found ||
              activePart ||
              unresettableDraftFlushed
            ) {
              mode = "skip";
            } else {
              mode = "payload";
              payloadBytes = 0;
              if (partFrame) {
                partFrame.hasExtractedChild = true;
                activePart = partFrame;
                payloadBuffered = !hasReset;
                deferredChunks = [];
                deferredBytes = 0;
                deferredFlushed = false;
              } else {
                payloadBuffered = false;
              }
            }
          } else {
            mode = "string";
            capturingKey = false;
          }
          continue;
        }

        if (code === 123) {
          const parentKey = topObj?.expectingValue ? topObj.currentKey : null;
          if (topObj) {
            topObj.expectingValue = false;
            topObj.currentKey = null;
            topObj.literal = "";
          }
          frames.push({
            kind: "object",
            parentKey,
            thought: false,
            currentKey: null,
            expectingValue: false,
            literal: "",
            hasExtractedChild: false,
          });
        } else if (code === 125) {
          finalizeThoughtLiteral(topObj);
          const closed = frames.pop();
          if (closed?.kind === "object" && closed.hasExtractedChild) {
            await commitOrDiscardPart(closed);
          }
        } else if (code === 91) {
          if (topObj) {
            topObj.expectingValue = false;
            topObj.currentKey = null;
            topObj.literal = "";
          }
          frames.push({ kind: "array" });
        } else if (code === 93) {
          frames.pop();
        } else if (code === 58) {
          if (topObj && topObj.currentKey !== null) {
            topObj.expectingValue = true;
            topObj.literal = "";
          }
        } else if (code === 44) {
          finalizeThoughtLiteral(topObj);
          if (topObj) {
            topObj.expectingValue = false;
            topObj.currentKey = null;
            topObj.literal = "";
          }
        }

        pending += ch;
        if (pending.length > 4096) flush();
      }
    }
    flush();
    const bytes = Uint8Array.from(skeleton, (c) => c.charCodeAt(0));
    const decodedSkeleton = new TextDecoder().decode(bytes);
    if (unresettableDraftFlushed) {
      throw new ImageIoError(
        "UNRESETTABLE_DRAFT_OVERFLOW",
        "Thinking draft exceeded buffer cap without an onReset handler",
      );
    }
    return { skeleton: decodedSkeleton, imageBytes, found };
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
}
