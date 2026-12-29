/**
 * Zero-WASM streaming PNG mask validator, transcoder, and polygon rasterizer.
 *
 * Decoding a 4K RGBA mask (e.g., 3504x2336 = 32.7 MB raw pixels) inside a WASM image codec
 * pushes V8 + WASM linear memory past Cloudflare Workers' 128 MB isolate limit (Error 1102).
 *
 * This module parses PNG chunks directly and uses native Web Streams
 * (`DecompressionStream` / `CompressionStream("deflate")`) to unfilter and re-encode scanlines
 * sequentially:
 * - 4K OpenAI alpha-mask -> binary RGB mask (white=255 editable, black=0 locked): < 300 KB RAM
 * - 4K scanline polygon binary grayscale mask generation: < 128 KB RAM, < 5 ms
 *
 * Built and battle-tested in production at THUP.AI (https://thup.ai).
 */
import { ImageIoError } from "./extract-base64-stream.js";
const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ENCODE_BATCH_ROWS = 16;
const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();
function crc32(type, data) {
    let c = 0xffffffff;
    for (let i = 0; i < type.length; i++)
        c = CRC_TABLE[(c ^ type[i]) & 0xff] ^ (c >>> 8);
    for (let i = 0; i < data.length; i++)
        c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function makeChunk(typeName, data) {
    const type = new Uint8Array(4);
    for (let i = 0; i < 4; i++)
        type[i] = typeName.charCodeAt(i);
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(type, 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(type, data));
    return out;
}
function parseAlphaPng(bytes) {
    if (bytes.length < 33)
        throw new ImageIoError("INVALID_MASK");
    for (let i = 0; i < 8; i++) {
        if (bytes[i] !== PNG_SIG[i])
            throw new ImageIoError("INVALID_MASK");
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(8) !== 13 ||
        bytes[12] !== 0x49 ||
        bytes[13] !== 0x48 ||
        bytes[14] !== 0x44 ||
        bytes[15] !== 0x52) {
        throw new ImageIoError("INVALID_MASK");
    }
    const width = dv.getUint32(16);
    const height = dv.getUint32(20);
    const bitDepth = bytes[24];
    const colorType = bytes[25];
    const compression = bytes[26];
    const filter = bytes[27];
    const interlace = bytes[28];
    if (width === 0 ||
        height === 0 ||
        (bitDepth !== 8 && bitDepth !== 16) ||
        (colorType !== 4 && colorType !== 6) ||
        compression !== 0 ||
        filter !== 0 ||
        (interlace !== 0 && interlace !== 1)) {
        throw new ImageIoError("INVALID_MASK");
    }
    if (interlace === 1) {
        throw new ImageIoError("INTERLACED_PNG_UNSUPPORTED", "Adam7 interlaced PNG masks require non-streaming decode");
    }
    const channels = colorType === 6 ? 4 : 2;
    const bpp = channels * (bitDepth === 16 ? 2 : 1);
    const stride = width * bpp;
    if (!Number.isSafeInteger(stride) || stride <= 0)
        throw new ImageIoError("INVALID_MASK");
    const idats = [];
    let offset = 8;
    let seenIend = false;
    while (offset + 12 <= bytes.length) {
        const length = dv.getUint32(offset);
        if (offset + 12 + length > bytes.length)
            throw new ImageIoError("INVALID_MASK");
        const t0 = bytes[offset + 4];
        const t1 = bytes[offset + 5];
        const t2 = bytes[offset + 6];
        const t3 = bytes[offset + 7];
        if (t0 === 0x49 && t1 === 0x44 && t2 === 0x41 && t3 === 0x54) {
            if (length > 0)
                idats.push(bytes.subarray(offset + 8, offset + 8 + length));
        }
        else if (t0 === 0x49 && t1 === 0x45 && t2 === 0x4e && t3 === 0x44) {
            seenIend = true;
            break;
        }
        offset += 12 + length;
    }
    if (!seenIend || idats.length === 0)
        throw new ImageIoError("INVALID_MASK");
    return { width, height, bitDepth, colorType, interlace, bpp, stride, idats };
}
function unfilterRow(filterType, src, srcOff, cur, prev, stride, bpp) {
    if (filterType === 0) {
        cur.set(src.subarray(srcOff, srcOff + stride));
        return;
    }
    if (filterType === 1) {
        for (let i = 0; i < bpp; i++)
            cur[i] = src[srcOff + i];
        for (let i = bpp; i < stride; i++)
            cur[i] = (src[srcOff + i] + cur[i - bpp]) & 0xff;
        return;
    }
    if (filterType === 2) {
        for (let i = 0; i < stride; i++)
            cur[i] = (src[srcOff + i] + prev[i]) & 0xff;
        return;
    }
    if (filterType === 3) {
        for (let i = 0; i < bpp; i++)
            cur[i] = (src[srcOff + i] + (prev[i] >> 1)) & 0xff;
        for (let i = bpp; i < stride; i++) {
            cur[i] = (src[srcOff + i] + ((cur[i - bpp] + prev[i]) >> 1)) & 0xff;
        }
        return;
    }
    if (filterType === 4) {
        for (let i = 0; i < bpp; i++)
            cur[i] = (src[srcOff + i] + prev[i]) & 0xff;
        for (let i = bpp; i < stride; i++) {
            const a = cur[i - bpp];
            const b = prev[i];
            const c = prev[i - bpp];
            const p = a + b - c;
            const pa = p >= a ? p - a : a - p;
            const pb = p >= b ? p - b : b - p;
            const pc = p >= c ? p - c : c - p;
            const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            cur[i] = (src[srcOff + i] + pr) & 0xff;
        }
        return;
    }
    throw new ImageIoError("INVALID_MASK");
}
async function forEachScanline(parsed, onRow) {
    const { height, bpp, stride, idats } = parsed;
    const rowLen = 1 + stride;
    const line = new Uint8Array(rowLen);
    let prev = new Uint8Array(stride);
    let cur = new Uint8Array(stride);
    let linePos = 0;
    let rows = 0;
    const ds = new DecompressionStream("deflate");
    const writer = ds.writable.getWriter();
    const feed = (async () => {
        try {
            for (const slice of idats)
                await writer.write(slice);
            await writer.close();
        }
        catch {
            // Downstream read loop surfaces stream failure as INVALID_MASK.
        }
    })();
    const reader = ds.readable.getReader();
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (value && value.length > 0) {
                let off = 0;
                while (off < value.length) {
                    if (rows >= height)
                        throw new ImageIoError("INVALID_MASK");
                    if (linePos === 0 && value.length - off >= rowLen) {
                        unfilterRow(value[off], value, off + 1, cur, prev, stride, bpp);
                        off += rowLen;
                    }
                    else {
                        const take = Math.min(rowLen - linePos, value.length - off);
                        line.set(value.subarray(off, off + take), linePos);
                        linePos += take;
                        off += take;
                        if (linePos < rowLen)
                            continue;
                        unfilterRow(line[0], line, 1, cur, prev, stride, bpp);
                        linePos = 0;
                    }
                    await onRow(cur, rows);
                    const swap = prev;
                    prev = cur;
                    cur = swap;
                    rows++;
                }
            }
            if (done)
                break;
        }
    }
    catch (error) {
        await reader.cancel().catch(() => undefined);
        await feed;
        if (error instanceof ImageIoError)
            throw error;
        throw new ImageIoError("INVALID_MASK");
    }
    await feed;
    if (rows !== height || linePos !== 0)
        throw new ImageIoError("INVALID_MASK");
}
function rowHasEditablePixel(row, stride, bpp, bitDepth) {
    if (bitDepth === 8) {
        for (let i = bpp - 1; i < stride; i += bpp) {
            if (row[i] < 255)
                return true;
        }
        return false;
    }
    for (let i = bpp - 2; i < stride; i += bpp) {
        if (row[i] < 255 || row[i + 1] < 255)
            return true;
    }
    return false;
}
/**
 * Validate an OpenAI-convention alpha PNG mask (RGBA or Grayscale+Alpha, 8-bit or 16-bit)
 * using streaming decompression. Throws `MASK_REQUIRED` if completely opaque, or `INVALID_MASK`
 * if malformed or truncated.
 */
export async function assertAlphaMaskHasEditablePixel(bytes) {
    const parsed = parseAlphaPng(bytes);
    let selected = false;
    await forEachScanline(parsed, (row) => {
        if (!selected && rowHasEditablePixel(row, parsed.stride, parsed.bpp, parsed.bitDepth)) {
            selected = true;
        }
    });
    if (!selected)
        throw new ImageIoError("MASK_REQUIRED");
}
/**
 * Stream-transcode an OpenAI-convention alpha mask PNG (`alpha < 255` = editable) into a
 * Gemini / binary RGB mask PNG (`255` = editable white, `0` = locked black) in < 300 KB RAM.
 */
export async function convertAlphaMaskToBinaryRgbPng(bytes) {
    const parsed = parseAlphaPng(bytes);
    const { width, height, bpp, bitDepth } = parsed;
    const outRowLen = 1 + width * 3;
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    const idatPromise = new Response(cs.readable).arrayBuffer();
    idatPromise.catch(() => undefined);
    let batch = new Uint8Array(Math.min(ENCODE_BATCH_ROWS, height) * outRowLen);
    let batchRows = 0;
    const flush = async () => {
        if (batchRows === 0)
            return;
        const chunk = batchRows * outRowLen === batch.length
            ? batch
            : batch.subarray(0, batchRows * outRowLen);
        batchRows = 0;
        await writer.write(chunk);
    };
    try {
        await forEachScanline(parsed, async (row, y) => {
            if (batchRows === 0) {
                const remaining = height - y;
                batch = new Uint8Array(Math.min(ENCODE_BATCH_ROWS, remaining) * outRowLen);
            }
            const rowOff = batchRows * outRowLen;
            batch[rowOff] = 0;
            if (bitDepth === 8) {
                for (let x = 0, s = bpp - 1, d = rowOff + 1; x < width; x++, s += bpp, d += 3) {
                    const v = row[s] < 255 ? 255 : 0;
                    batch[d] = batch[d + 1] = batch[d + 2] = v;
                }
            }
            else {
                for (let x = 0, s = bpp - 2, d = rowOff + 1; x < width; x++, s += bpp, d += 3) {
                    const v = row[s] < 255 || row[s + 1] < 255 ? 255 : 0;
                    batch[d] = batch[d + 1] = batch[d + 2] = v;
                }
            }
            batchRows++;
            if (batchRows * outRowLen >= batch.length)
                await flush();
        });
        await flush();
        await writer.close();
    }
    catch (error) {
        await writer.abort(error).catch(() => undefined);
        if (error instanceof ImageIoError)
            throw error;
        throw new ImageIoError("INVALID_MASK");
    }
    const idatData = new Uint8Array(await idatPromise);
    const ihdrData = new Uint8Array(13);
    const dv = new DataView(ihdrData.buffer);
    dv.setUint32(0, width);
    dv.setUint32(4, height);
    ihdrData[8] = 8;
    ihdrData[9] = 2; // 8-bit RGB
    const ihdr = makeChunk("IHDR", ihdrData);
    const idat = makeChunk("IDAT", idatData);
    const iend = makeChunk("IEND", new Uint8Array(0));
    const out = new Uint8Array(PNG_SIG.length + ihdr.length + idat.length + iend.length);
    let pos = 0;
    for (const part of [PNG_SIG, ihdr, idat, iend]) {
        out.set(part, pos);
        pos += part.length;
    }
    return out;
}
/**
 * Zero-WASM scanline even-odd polygon rasterizer emitting an 8-bit grayscale binary mask PNG
 * (white 255 inside polygon, black 0 outside). Peak working memory < 128 KB at 4K (< 5 ms).
 */
export async function renderPolygonMaskPng(width, height, polygon) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (w > 16_384 || h > 16_384 || w * h > 64_000_000 || polygon.length < 3) {
        throw new ImageIoError("INVALID_DIMENSIONS");
    }
    const poly = polygon.map(([x, y]) => [x * w, y * h]);
    const outRowLen = 1 + w;
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    const idatPromise = new Response(cs.readable).arrayBuffer();
    idatPromise.catch(() => undefined);
    const xs = [];
    let batch = new Uint8Array(Math.min(ENCODE_BATCH_ROWS, h) * outRowLen);
    let batchRows = 0;
    const flush = async () => {
        if (batchRows === 0)
            return;
        const chunk = batchRows * outRowLen === batch.length
            ? batch
            : batch.subarray(0, batchRows * outRowLen);
        batchRows = 0;
        await writer.write(chunk);
    };
    try {
        for (let y = 0; y < h; y++) {
            if (batchRows === 0) {
                const remaining = h - y;
                batch = new Uint8Array(Math.min(ENCODE_BATCH_ROWS, remaining) * outRowLen);
            }
            const rowOff = batchRows * outRowLen;
            batch[rowOff] = 0;
            const py = y + 0.5;
            xs.length = 0;
            for (let i = 0; i < poly.length; i++) {
                const [x0, y0] = poly[i];
                const [x1, y1] = poly[(i + 1) % poly.length];
                if ((y0 <= py && y1 > py) || (y1 <= py && y0 > py)) {
                    xs.push(x0 + ((py - y0) * (x1 - x0)) / (y1 - y0));
                }
            }
            if (xs.length >= 2) {
                xs.sort((a, b) => a - b);
                for (let k = 0; k + 1 < xs.length; k += 2) {
                    const start = Math.max(0, Math.ceil(xs[k] - 0.5));
                    const end = Math.min(w, Math.ceil(xs[k + 1] - 0.5));
                    if (end > start)
                        batch.fill(255, rowOff + 1 + start, rowOff + 1 + end);
                }
            }
            batchRows++;
            if (batchRows * outRowLen >= batch.length)
                await flush();
        }
        await flush();
        await writer.close();
    }
    catch (error) {
        await writer.abort(error).catch(() => undefined);
        if (error instanceof ImageIoError)
            throw error;
        throw new ImageIoError("INVALID_MASK");
    }
    const idatData = new Uint8Array(await idatPromise);
    const ihdrData = new Uint8Array(13);
    const dv = new DataView(ihdrData.buffer);
    dv.setUint32(0, w);
    dv.setUint32(4, h);
    ihdrData[8] = 8;
    ihdrData[9] = 0; // 8-bit Grayscale
    const ihdr = makeChunk("IHDR", ihdrData);
    const idat = makeChunk("IDAT", idatData);
    const iend = makeChunk("IEND", new Uint8Array(0));
    const out = new Uint8Array(PNG_SIG.length + ihdr.length + idat.length + iend.length);
    let pos = 0;
    for (const part of [PNG_SIG, ihdr, idat, iend]) {
        out.set(part, pos);
        pos += part.length;
    }
    return out;
}
