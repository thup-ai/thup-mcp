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

export const QUICK_RESTORE_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function readUint16BE(buf: Uint8Array, off: number): number {
  return ((buf[off]! << 8) | buf[off + 1]!) >>> 0;
}

function readUint32BE(buf: Uint8Array, off: number): number {
  return (
    ((buf[off]! << 24) |
      (buf[off + 1]! << 16) |
      (buf[off + 2]! << 8) |
      buf[off + 3]!) >>>
    0
  );
}

function readUint16LE(buf: Uint8Array, off: number): number {
  return (buf[off]! | (buf[off + 1]! << 8)) >>> 0;
}

function readUint24LE(buf: Uint8Array, off: number): number {
  return (buf[off]! | (buf[off + 1]! << 8) | (buf[off + 2]! << 16)) >>> 0;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function parsePng(buf: Uint8Array): { width: number; height: number } | null {
  if (
    buf.length < 24 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    return null;
  }
  const width = readUint32BE(buf, 16);
  const height = readUint32BE(buf, 20);
  return width > 0 && height > 0 ? { width, height } : null;
}

function parseJpeg(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < buf.length) {
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    if (offset >= buf.length) break;
    const marker = buf[offset++]!;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buf.length) break;
    const length = readUint16BE(buf, offset);
    if (length < 2 || offset + length > buf.length) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 7 < buf.length) {
      const height = readUint16BE(buf, offset + 3);
      const width = readUint16BE(buf, offset + 5);
      if (width > 0 && height > 0) return { width, height };
    }
    offset += length;
  }
  return null;
}

function parseWebp(buf: Uint8Array): { width: number; height: number } | null {
  if (
    buf.length < 30 ||
    buf[0] !== 0x52 ||
    buf[1] !== 0x49 ||
    buf[2] !== 0x46 ||
    buf[3] !== 0x46 ||
    buf[8] !== 0x57 ||
    buf[9] !== 0x45 ||
    buf[10] !== 0x42 ||
    buf[11] !== 0x50
  ) {
    return null;
  }
  const chunk = String.fromCharCode(buf[12]!, buf[13]!, buf[14]!, buf[15]!);
  if (chunk === "VP8X" && buf.length >= 30) {
    const width = readUint24LE(buf, 24) + 1;
    const height = readUint24LE(buf, 27) + 1;
    return { width, height };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    const width = readUint16LE(buf, 26) & 0x3fff;
    const height = readUint16LE(buf, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const b0 = buf[21]!;
    const b1 = buf[22]!;
    const b2 = buf[23]!;
    const b3 = buf[24]!;
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }
  return null;
}

export function inspectImageBytes(buf: Uint8Array): LocalImageInfo {
  let mime: SupportedMime | null = null;
  let dims: { width: number; height: number } | null = null;

  const png = parsePng(buf);
  if (png) {
    mime = "image/png";
    dims = png;
  } else {
    const jpeg = parseJpeg(buf);
    if (jpeg) {
      mime = "image/jpeg";
      dims = jpeg;
    } else {
      const webp = parseWebp(buf);
      if (webp) {
        mime = "image/webp";
        dims = webp;
      }
    }
  }

  if (!mime || !dims) {
    throw new Error(
      "Unsupported image format. THUP.AI Quick Restore accepts JPEG, PNG, or WebP files.",
    );
  }

  const g = gcd(dims.width, dims.height);
  const ratio = `${dims.width / g}:${dims.height / g}`;
  const megapixels = Math.round(((dims.width * dims.height) / 1_000_000) * 100) / 100;

  return {
    mime,
    width: dims.width,
    height: dims.height,
    bytes: buf.byteLength,
    megapixels,
    aspectRatio: ratio,
  };
}
