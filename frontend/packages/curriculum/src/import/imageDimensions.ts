/**
 * Image dimensions from the file header (A5-T2), for the same 50-megapixel rule the server applies
 * at `POST /assets` (API §5: width × height read from the header; larger images get 413).
 *
 * The client check is only there for fast feedback: it refuses an image before uploading it. The
 * server's answer is authoritative. Nothing is decoded: only header fields are read, from at most
 * `IMAGE_HEADER_BYTES` bytes, so a hostile file cannot make this allocate or loop much.
 */

/** The server's image limit (API §5): 50 megapixels. */
export const MAX_IMAGE_PIXELS = 50_000_000;

/** Bytes read to find the dimensions. A JPEG's frame header can follow large metadata segments. */
export const IMAGE_HEADER_BYTES = 256 * 1024;

export interface ImageDimensions {
  readonly width: number;
  readonly height: number;
}

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u16le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, i: number) => u16le(b, i) | ((b[i + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, i: number) => u16be(b, i) * 0x10000 + u16be(b, i + 2);
const ascii = (b: Uint8Array, i: number, n: number) =>
  String.fromCharCode(...b.subarray(i, Math.min(b.length, i + n)));

function png(b: Uint8Array): ImageDimensions | null {
  // 8-byte signature, then the IHDR chunk: length, "IHDR", width, height (big-endian).
  if (b.length < 24 || ascii(b, 12, 4) !== 'IHDR') return null;
  return { width: u32be(b, 16), height: u32be(b, 20) };
}

function gif(b: Uint8Array): ImageDimensions | null {
  if (b.length < 10) return null;
  return { width: u16le(b, 6), height: u16le(b, 8) };
}

function webp(b: Uint8Array): ImageDimensions | null {
  if (b.length < 30) return null;
  switch (ascii(b, 12, 4)) {
    case 'VP8 ': // Lossy: 14-bit sizes after the frame tag and start code.
      return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    case 'VP8L': {
      // Lossless: 14-bit width-1 and height-1 packed after the 0x2f signature byte.
      const b0 = b[21] ?? 0;
      const b1 = b[22] ?? 0;
      const b2 = b[23] ?? 0;
      const b3 = b[24] ?? 0;
      return {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
    case 'VP8X': // Extended: 24-bit canvas width-1 and height-1.
      return { width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
    default:
      return null;
  }
}

/** Start-of-frame markers carry the dimensions; C4 (DHT), C8 (JPG) and CC (DAC) do not. */
const isSof = (m: number) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;

function jpeg(b: Uint8Array): ImageDimensions | null {
  let i = 2; // after SOI
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2; // markers without a length
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image, or scan data first
    const length = u16be(b, i + 2);
    if (length < 2) return null;
    if (isSof(marker)) {
      if (i + 8 >= b.length) return null;
      return { width: u16be(b, i + 7), height: u16be(b, i + 5) };
    }
    i += 2 + length;
  }
  return null;
}

/**
 * Reads an image's pixel dimensions from its first bytes (PNG, JPEG, GIF, WebP). Returns null for
 * other types, or when the header is not within `bytes`.
 */
export function readImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  const b = bytes.subarray(0, IMAGE_HEADER_BYTES);
  let dims: ImageDimensions | null = null;
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') dims = png(b);
  else if (b[0] === 0xff && b[1] === 0xd8) dims = jpeg(b);
  else if (ascii(b, 0, 4) === 'GIF8') dims = gif(b);
  else if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') dims = webp(b);
  return dims && dims.width > 0 && dims.height > 0 ? dims : null;
}

/** Reads the dimensions from the start of a file. */
export async function readImageFileDimensions(file: Blob): Promise<ImageDimensions | null> {
  return readImageDimensions(new Uint8Array(await file.slice(0, IMAGE_HEADER_BYTES).arrayBuffer()));
}

/** True when the image is within the server's 50 MP limit. */
export function isWithinImagePixelLimit(dims: ImageDimensions): boolean {
  return dims.width * dims.height <= MAX_IMAGE_PIXELS;
}

/** The plain-text message for an image over the limit. */
export function imageTooLargeMessage(name: string, dims: ImageDimensions): string {
  const mp = Math.round((dims.width * dims.height) / 100_000) / 10;
  return `"${name}" is ${dims.width} × ${dims.height} pixels (${mp} megapixels). The limit is 50 megapixels.`;
}
