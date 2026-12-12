/**
 * Reads the real type and pixel size of an uploaded image from its bytes.
 *
 * The admin's browser resizes and compresses photos before upload, but the
 * server never trusts what the client says: it checks the file signature
 * ("magic bytes") and reads the dimensions from the image header itself.
 * Only WebP and JPEG are accepted (the two formats the browser produces).
 */

export type SniffedMime = 'image/webp' | 'image/jpeg';

export interface SniffedImage {
  mime: SniffedMime;
  ext: 'webp' | 'jpg';
  width: number;
  height: number;
}

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
const u16be = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const u16le = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16);
const u32le = (b: Uint8Array, at: number) => (u24le(b, at) | ((b[at + 3] ?? 0) << 24)) >>> 0;

function sniffWebp(b: Uint8Array): SniffedImage | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  const chunk = ascii(b, 12, 4);
  let width = 0;
  let height = 0;
  if (chunk === 'VP8 ') {
    // Lossy: key-frame start code 9D 01 2A, then 14-bit width/height.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    width = u16le(b, 26) & 0x3fff;
    height = u16le(b, 28) & 0x3fff;
  } else if (chunk === 'VP8L') {
    // Lossless: signature 0x2F, then 14-bit (width-1) and (height-1).
    if (b[20] !== 0x2f) return null;
    const bits = u32le(b, 21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  } else if (chunk === 'VP8X') {
    // Extended: 24-bit (width-1) and (height-1).
    width = u24le(b, 24) + 1;
    height = u24le(b, 27) + 1;
  } else {
    return null;
  }
  return width > 0 && height > 0 ? { mime: 'image/webp', ext: 'webp', width, height } : null;
}

function sniffJpeg(b: Uint8Array): SniffedImage | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let at = 2;
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2; // markers without a length
      continue;
    }
    const len = u16be(b, at + 2);
    if (len < 2) return null;
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = u16be(b, at + 5);
      const width = u16be(b, at + 7);
      return width > 0 && height > 0 ? { mime: 'image/jpeg', ext: 'jpg', width, height } : null;
    }
    if (marker === 0xda) return null; // start of scan before any frame header
    at += 2 + len;
  }
  return null;
}

export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  return sniffWebp(bytes) ?? sniffJpeg(bytes);
}

/**
 * PNG signature and size (IHDR), for the company stamp, which needs a
 * transparent background. Not accepted for project photos.
 */
export function sniffPng(b: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 33 || sig.some((v, i) => b[i] !== v) || ascii(b, 12, 4) !== 'IHDR') return null;
  const u32be = (at: number) => (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;
  const width = u32be(16);
  const height = u32be(20);
  return width > 0 && height > 0 ? { width, height } : null;
}
