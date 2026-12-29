import { describe, expect, test } from "bun:test";

import {
  assertAlphaMaskHasEditablePixel,
  convertAlphaMaskToBinaryRgbPng,
  extractBase64Image,
  renderPolygonMaskPng,
} from "../src/engines/edge-io/index.js";

function chunkStream(text: string, chunkSize: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) {
        controller.enqueue(bytes.subarray(i, Math.min(bytes.length, i + chunkSize)));
      }
      controller.close();
    },
  });
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

const SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function makeChunk(name: string, data: Uint8Array): Uint8Array {
  const type = new TextEncoder().encode(name);
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(type, 4);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 0; i < 4; i++) c = CRC[(c ^ type[i]!) & 0xff]! ^ (c >>> 8);
  for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  dv.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

async function encodeCustomPng(opts: {
  width: number;
  height: number;
  bitDepth: 8 | 16;
  colorType: 4 | 6;
  rawRows: Uint8Array[];
  filters: (0 | 1 | 2 | 3 | 4)[];
  idatSplitBytes?: number;
}): Promise<Uint8Array> {
  const { width, height, bitDepth, colorType, rawRows, filters, idatSplitBytes } = opts;
  const channels = colorType === 6 ? 4 : 2;
  const bpp = channels * (bitDepth === 16 ? 2 : 1);
  const stride = width * bpp;

  const cs = new CompressionStream("deflate");
  const writer = cs.writable.getWriter();
  const idatPromise = new Response(cs.readable).arrayBuffer();
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const cur = rawRows[y]!;
    const f = filters[y % filters.length]!;
    const line = new Uint8Array(1 + stride);
    line[0] = f;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp]! : 0;
      const b = prev[i]!;
      const c = i >= bpp ? prev[i - bpp]! : 0;
      const pred =
        f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
      line[1 + i] = (cur[i]! - pred) & 0xff;
    }
    await writer.write(line);
    prev = cur;
  }
  await writer.close();
  const compressed = new Uint8Array(await idatPromise);

  const ihdrData = new Uint8Array(13);
  const dv = new DataView(ihdrData.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdrData[8] = bitDepth;
  ihdrData[9] = colorType;

  const parts: Uint8Array[] = [SIG, makeChunk("IHDR", ihdrData)];
  if (idatSplitBytes && idatSplitBytes > 0) {
    for (let off = 0; off < compressed.length; off += idatSplitBytes) {
      parts.push(
        makeChunk("IDAT", compressed.subarray(off, Math.min(compressed.length, off + idatSplitBytes))),
      );
    }
  } else {
    parts.push(makeChunk("IDAT", compressed));
  }
  parts.push(makeChunk("IEND", new Uint8Array(0)));
  return concat(parts);
}

async function decodeUnfilteredPng(png: Uint8Array): Promise<{
  width: number;
  height: number;
  colorType: number;
  pixels: Uint8Array;
}> {
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = dv.getUint32(16);
  const height = dv.getUint32(20);
  const colorType = png[25]!;
  const idats: Uint8Array[] = [];
  let off = 8;
  while (off + 12 <= png.length) {
    const len = dv.getUint32(off);
    const kind = String.fromCharCode(png[off + 4]!, png[off + 5]!, png[off + 6]!, png[off + 7]!);
    if (kind === "IDAT") idats.push(png.subarray(off + 8, off + 8 + len));
    if (kind === "IEND") break;
    off += 12 + len;
  }
  const ds = new DecompressionStream("deflate");
  const w = ds.writable.getWriter();
  const outPromise = new Response(ds.readable).arrayBuffer();
  for (const s of idats) await w.write(s as BufferSource);
  await w.close();
  const raw = new Uint8Array(await outPromise);
  const bpp = colorType === 2 ? 3 : 1;
  const pixels = new Uint8Array(width * height * bpp);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * bpp);
    expect(raw[rowStart]).toBe(0);
    pixels.set(raw.subarray(rowStart + 1, rowStart + 1 + width * bpp), y * width * bpp);
  }
  return { width, height, colorType, pixels };
}

describe("extractBase64Image", () => {
  test("extracts OpenAI b64_json across 7-byte chunks and preserves valid JSON skeleton", async () => {
    const payload = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7]);
    const b64 = Buffer.from(payload).toString("base64");
    const json = JSON.stringify({ created: 1700000000, data: [{ b64_json: b64 }] });

    const out: Uint8Array[] = [];
    const res = await extractBase64Image(chunkStream(json, 7), async (b) => {
      out.push(b);
    });
    expect(res.found).toBe(true);
    expect(res.imageBytes).toBe(payload.length);
    expect(concat(out)).toEqual(payload);
    expect(JSON.parse(res.skeleton)).toEqual({ created: 1700000000, data: [{ b64_json: "" }] });
  });

  test("discards Gemini thinking-draft image when 'thought': true appears AFTER inlineData", async () => {
    const draft = new Uint8Array([9, 9, 9, 9, 9, 9]);
    const finalImg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 42, 43, 44, 45]);
    const json = JSON.stringify({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                inlineData: { mimeType: "image/jpeg", data: Buffer.from(draft).toString("base64") },
                thought: true,
              },
              {
                inlineData: {
                  mimeType: "image/jpeg",
                  data: Buffer.from(finalImg).toString("base64"),
                },
              },
            ],
          },
        },
      ],
    });

    let sinkChunks: Uint8Array[] = [];
    let resets = 0;
    const res = await extractBase64Image(
      chunkStream(json, 13),
      async (b) => {
        sinkChunks.push(b);
      },
      undefined,
      {
        onReset: () => {
          resets++;
          sinkChunks = [];
        },
      },
    );

    expect(resets).toBe(1);
    expect(res.found).toBe(true);
    expect(res.imageBytes).toBe(finalImg.length);
    expect(concat(sinkChunks)).toEqual(finalImg);
    const parsed = JSON.parse(res.skeleton) as { candidates: { finishReason: string }[] };
    expect(parsed.candidates[0]?.finishReason).toBe("STOP");
  });
});

describe("streaming-png-mask", () => {
  test("validates and transcodes all 5 PNG filter modes across split IDATs accurately", async () => {
    const width = 23;
    const height = 17;
    const rawRows: Uint8Array[] = [];
    const expectedEditable = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const row = new Uint8Array(width * 4);
      for (let x = 0; x < width; x++) {
        const editable = (x + y * 3) % 7 === 0;
        row[x * 4] = (x * 11) & 0xff;
        row[x * 4 + 1] = (y * 13) & 0xff;
        row[x * 4 + 2] = 128;
        row[x * 4 + 3] = editable ? 0 : 255;
        expectedEditable[y * width + x] = editable ? 1 : 0;
      }
      rawRows.push(row);
    }

    const mask = await encodeCustomPng({
      width,
      height,
      bitDepth: 8,
      colorType: 6,
      rawRows,
      filters: [0, 1, 2, 3, 4],
      idatSplitBytes: 17,
    });

    await assertAlphaMaskHasEditablePixel(mask);
    const rgbPng = await convertAlphaMaskToBinaryRgbPng(mask);
    const decoded = await decodeUnfilteredPng(rgbPng);
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
    expect(decoded.colorType).toBe(2);
    for (let i = 0; i < width * height; i++) {
      const want = expectedEditable[i] ? 255 : 0;
      expect([decoded.pixels[i * 3], decoded.pixels[i * 3 + 1], decoded.pixels[i * 3 + 2]]).toEqual([
        want,
        want,
        want,
      ]);
    }
  });

  test("rejects completely opaque masks with MASK_REQUIRED", async () => {
    const row = new Uint8Array(8 * 4).fill(255);
    const opaque = await encodeCustomPng({
      width: 8,
      height: 4,
      bitDepth: 8,
      colorType: 6,
      rawRows: [row, row, row, row],
      filters: [0],
    });
    await expect(assertAlphaMaskHasEditablePixel(opaque)).rejects.toMatchObject({
      code: "MASK_REQUIRED",
    });
  });

  test("4K (3504x2336) mask streaming transcode & polygon rasterizer stay compact and fast", async () => {
    const width = 3504;
    const height = 2336;
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    const idatPromise = new Response(cs.readable).arrayBuffer();
    const opaqueRow = new Uint8Array(1 + width * 4);
    for (let x = 0; x < width; x++) opaqueRow[1 + x * 4 + 3] = 255;
    const holeRow = opaqueRow.slice();
    for (let x = 1400; x < 2100; x++) holeRow[1 + x * 4 + 3] = 0;
    for (let y = 0; y < height; y++) {
      await writer.write(y >= 900 && y < 1400 ? holeRow : opaqueRow);
    }
    await writer.close();
    const idat = new Uint8Array(await idatPromise);
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, width);
    dv.setUint32(4, height);
    ihdr[8] = 8;
    ihdr[9] = 6;
    const mask4k = concat([SIG, makeChunk("IHDR", ihdr), makeChunk("IDAT", idat), makeChunk("IEND", new Uint8Array(0))]);

    await assertAlphaMaskHasEditablePixel(mask4k);
    const rgb4k = await convertAlphaMaskToBinaryRgbPng(mask4k);
    expect(rgb4k.length).toBeLessThan(100_000);

    const polyPng = await renderPolygonMaskPng(3840, 2160, [
      [0.1, 0.1],
      [0.9, 0.1],
      [0.9, 0.9],
      [0.1, 0.9],
    ]);
    expect(polyPng.length).toBeLessThan(60_000);
    const polyDec = await decodeUnfilteredPng(polyPng);
    expect(polyDec.pixels[0]).toBe(0);
    expect(polyDec.pixels[1080 * 3840 + 1920]).toBe(255);
  });
});
