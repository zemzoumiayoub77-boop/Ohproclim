import { beforeEach, describe, expect, it } from 'vitest';
import { sniffPng } from '@/lib/image-sniff';
import { opaqueBox, STAMP, stampAlpha } from '@/lib/invoices/stamp';
import { describeAdminAction } from '@/lib/server/admin-log';
import type { Db } from '@/lib/server/admin-projects';
import { deleteStamp, getStamp, saveStamp, stampUrl } from '@/lib/server/stamp';
import { testDb } from './helpers/d1-sqlite';
import { MemBucket } from './helpers/mem-bucket';

/** Smallest PNG header with the given size (only the header is read). */
function png(width: number, height: number, extra = 0): Uint8Array {
  const b = new Uint8Array(33 + extra);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}

describe('company stamp: picture rules', () => {
  it('reads PNG sizes and refuses other files', () => {
    expect(sniffPng(png(400, 300))).toEqual({ width: 400, height: 300 });
    expect(sniffPng(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>                 '))).toBeNull();
    expect(sniffPng(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)]))).toBeNull();
  });

  it('makes white paper transparent and keeps the ink', () => {
    expect(stampAlpha(255, 255, 255)).toBe(0);
    expect(stampAlpha(240, 238, 236)).toBe(0); // greyish paper in a photo
    expect(stampAlpha(30, 60, 160)).toBe(255); // blue ink
    expect(stampAlpha(150, 150, 150)).toBe(255);
    const edge = stampAlpha(200, 205, 210);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(255);
  });

  it('crops the empty margins', () => {
    const a = (x: number, y: number) => (x >= 10 && x < 30 && y >= 5 && y < 8 ? 255 : 0);
    expect(opaqueBox(a, 50, 20)).toEqual({ x: 10, y: 5, w: 20, h: 3 });
    expect(opaqueBox(() => 0, 5, 5)).toBeNull();
  });
});

describe('company stamp: storage', () => {
  let db: Db;
  let bucket: MemBucket;
  beforeEach(() => {
    db = testDb().d1;
    bucket = new MemBucket();
  });

  it('is kept in the private bucket and replaced by a new one', async () => {
    expect(await getStamp(db)).toBeNull();
    const a = await saveStamp(db, bucket, png(600, 400), new Date('2026-12-12T10:00:00Z'));
    expect(a).toMatchObject({ key: 'invoices/stamp-1797069600000.png', width: 600, height: 400 });
    expect(stampUrl(a)).toBe('/api/admin/invoices/stamp?v=2026-12-12T10%3A00%3A00.000Z');
    expect(await getStamp(db)).toEqual(a);
    expect([...bucket.files.keys()]).toEqual([a.key]);
    const b = await saveStamp(db, bucket, png(300, 300), new Date('2026-12-13T10:00:00Z'));
    expect([...bucket.files.keys()]).toEqual([b.key]); // old file removed
    await deleteStamp(db, bucket);
    expect(await getStamp(db)).toBeNull();
    expect(bucket.files.size).toBe(0);
  });

  it('refuses what the admin page would not send', async () => {
    await expect(saveStamp(db, bucket, new Uint8Array())).rejects.toMatchObject({ status: 400 });
    await expect(saveStamp(db, bucket, Uint8Array.from([0xff, 0xd8, 0xff, ...new Array(40).fill(0)]))).rejects.toMatchObject({ status: 415 });
    await expect(saveStamp(db, bucket, png(4000, 3000))).rejects.toMatchObject({ status: 400 });
    await expect(saveStamp(db, bucket, png(40, 30))).rejects.toMatchObject({ status: 400 });
    await expect(saveStamp(db, bucket, png(400, 300, STAMP.maxBytes))).rejects.toMatchObject({ status: 413 });
    expect(bucket.files.size).toBe(0);
    expect(await getStamp(db)).toBeNull();
  });

  it('is in the admin log', () => {
    expect(describeAdminAction('POST', '/api/admin/invoices/stamp')).toBe('Cachet de l’entreprise enregistré');
    expect(describeAdminAction('DELETE', '/api/admin/invoices/stamp')).toBe('Cachet de l’entreprise supprimé');
  });
});
