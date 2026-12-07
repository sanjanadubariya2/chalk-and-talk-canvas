// @vitest-environment node
/**
 * Image header dimensions and the 50 MP rule (A5-T2). Real PNG, JPEG and WebP files are encoded
 * with @napi-rs/canvas; GIF and the other WebP variants are built by hand. Public entry point only.
 */
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import {
  importFile,
  isWithinImagePixelLimit,
  MAX_IMAGE_PIXELS,
  readImageDimensions,
  readImageFileDimensions,
  type AssetUploader,
} from '../../index';

const encode = (mime: 'image/png' | 'image/jpeg' | 'image/webp', w: number, h: number) =>
  new Uint8Array(createCanvas(w, h).toBuffer(mime as 'image/png'));

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)),
  );
const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
const le24 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

/** A PNG header claiming the given size (signature + IHDR only). */
const pngHeader = (w: number, h: number) =>
  bytes(
    [0x89],
    'PNG',
    [0x0d, 0x0a, 0x1a, 0x0a],
    be32(13),
    'IHDR',
    be32(w),
    be32(h),
    [8, 6, 0, 0, 0],
  );

describe('readImageDimensions', () => {
  it('reads real PNG, JPEG and WebP files', () => {
    expect(readImageDimensions(encode('image/png', 321, 123))).toEqual({ width: 321, height: 123 });
    expect(readImageDimensions(encode('image/jpeg', 640, 480))).toEqual({
      width: 640,
      height: 480,
    });
    expect(readImageDimensions(encode('image/webp', 77, 99))).toEqual({ width: 77, height: 99 });
  });

  it('reads GIF and every WebP header variant', () => {
    expect(readImageDimensions(bytes('GIF89a', le16(500), le16(400), [0, 0, 0]))).toEqual({
      width: 500,
      height: 400,
    });
    const riff = (chunk: string, body: number[]) =>
      bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], body, new Array(16).fill(0));
    // VP8: frame tag (3), start code (3), then 14-bit sizes.
    expect(
      readImageDimensions(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(1000), ...le16(750)])),
    ).toEqual({ width: 1000, height: 750 });
    // VP8L: signature 0x2f, then width-1 and height-1 packed in 14 bits each.
    const w = 4000 - 1;
    const h = 3000 - 1;
    const packed = w | (h << 14);
    expect(readImageDimensions(riff('VP8L', [0x2f, ...be32(packed).reverse()]))).toEqual({
      width: 4000,
      height: 3000,
    });
    // VP8X: flags (4), then 24-bit width-1 and height-1.
    expect(readImageDimensions(riff('VP8X', [0, 0, 0, 0, ...le24(9999), ...le24(7999)]))).toEqual({
      width: 10000,
      height: 8000,
    });
  });

  it('finds a JPEG frame header after large metadata segments', () => {
    const app1 = [0xff, 0xe1, ...be16(60_002), ...new Array(60_000).fill(0)];
    const sof2 = [
      0xff,
      0xc2,
      ...be16(17),
      8,
      ...be16(2000),
      ...be16(3000),
      3,
      ...new Array(9).fill(0),
    ];
    expect(readImageDimensions(bytes([0xff, 0xd8], app1, sof2))).toEqual({
      width: 3000,
      height: 2000,
    });
  });

  it('returns null for other files, truncated headers and zero sizes', () => {
    expect(readImageDimensions(bytes('%PDF-1.7'))).toBeNull();
    expect(readImageDimensions(pngHeader(10, 10).subarray(0, 20))).toBeNull();
    expect(readImageDimensions(pngHeader(0, 10))).toBeNull();
    expect(readImageDimensions(bytes([0xff, 0xd8, 0xff, 0xda, 0, 4, 0, 0]))).toBeNull();
    expect(readImageDimensions(bytes([0xff, 0xd8, 0x00, 0x00]))).toBeNull();
  });

  it('reads from the start of a Blob', async () => {
    expect(await readImageFileDimensions(new Blob([encode('image/png', 12, 34)]))).toEqual({
      width: 12,
      height: 34,
    });
  });
});

describe('the 50 MP rule', () => {
  it('allows exactly 50 megapixels and refuses one pixel more', () => {
    expect(MAX_IMAGE_PIXELS).toBe(50_000_000);
    expect(isWithinImagePixelLimit({ width: 10_000, height: 5_000 })).toBe(true);
    expect(isWithinImagePixelLimit({ width: 10_000, height: 5_001 })).toBe(false);
  });

  it('importFile refuses an image over 50 MP before uploading it', async () => {
    const calls: string[] = [];
    const uploader: AssetUploader = {
      upload: (_file, filename) => {
        calls.push(filename);
        return Promise.reject(new Error('not expected'));
      },
    };
    const huge = new File([pngHeader(10_000, 6_000)], 'poster.png', { type: 'image/png' });
    const outcome = await importFile(huge, 'picker', {
      uploader,
      limits: { maxPdfBytes: 1e9, maxImageBytes: 1e9 },
    });
    expect(outcome).toMatchObject({ status: 'rejected', code: 'IMAGE_TOO_LARGE' });
    expect(outcome.status === 'rejected' && outcome.message).toContain('60 megapixels');
    expect(calls).toEqual([]);
  });
});
