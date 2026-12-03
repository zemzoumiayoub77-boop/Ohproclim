import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { sniffImage } from '@/lib/image-sniff';

const make = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#17689e' } });

describe('sniffImage', () => {
  it('reads lossy WebP dimensions', async () => {
    const buf = await make(1600, 1067).webp({ quality: 80 }).toBuffer();
    expect(sniffImage(new Uint8Array(buf))).toEqual({ mime: 'image/webp', ext: 'webp', width: 1600, height: 1067 });
  });

  it('reads lossless and extended WebP dimensions', async () => {
    const lossless = await make(321, 123).webp({ lossless: true }).toBuffer();
    expect(sniffImage(new Uint8Array(lossless))).toMatchObject({ width: 321, height: 123 });
    const alpha = await sharp({ create: { width: 640, height: 480, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.5 } } }).webp().toBuffer();
    expect(sniffImage(new Uint8Array(alpha))).toMatchObject({ mime: 'image/webp', width: 640, height: 480 });
  });

  it('reads JPEG dimensions (baseline and progressive, with EXIF)', async () => {
    const jpg = await make(800, 533).jpeg().withMetadata().toBuffer();
    expect(sniffImage(new Uint8Array(jpg))).toEqual({ mime: 'image/jpeg', ext: 'jpg', width: 800, height: 533 });
    const prog = await make(1200, 900).jpeg({ progressive: true }).toBuffer();
    expect(sniffImage(new Uint8Array(prog))).toMatchObject({ width: 1200, height: 900 });
  });

  it('rejects other formats and junk', async () => {
    const png = await make(10, 10).png().toBuffer();
    expect(sniffImage(new Uint8Array(png))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPXXXX'))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });
});
