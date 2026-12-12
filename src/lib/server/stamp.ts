/**
 * Company stamp image: kept in the PRIVATE bucket (never public; shown only
 * on admin pages behind Cloudflare Access), its record in company_settings
 * under the key 'invoice_stamp'. A new upload replaces the old file.
 */
import { sniffPng } from '@/lib/image-sniff';
import { STAMP } from '@/lib/invoices/stamp';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import type { Bucket } from '@/lib/server/media-store';

export interface Stamp {
  key: string;
  width: number;
  height: number;
  updatedAt: string;
}

/** Address of the picture for <img> (changes with each upload, so no stale copy). */
export const stampUrl = (s: Stamp) => `/api/admin/invoices/stamp?v=${encodeURIComponent(s.updatedAt)}`;

export async function getStamp(db: Db): Promise<Stamp | null> {
  const row = await db.prepare("SELECT value FROM company_settings WHERE key = 'invoice_stamp'").first<{ value: string }>();
  if (!row) return null;
  try {
    const v = JSON.parse(row.value) as Partial<Stamp>;
    return typeof v.key === 'string' && v.key.startsWith('invoices/stamp-') && Number(v.width) > 0 && Number(v.height) > 0
      ? { key: v.key, width: Number(v.width), height: Number(v.height), updatedAt: String(v.updatedAt ?? '') }
      : null;
  } catch {
    return null;
  }
}

/** Checks the PNG (signature, size) and stores it; returns the new record. */
export async function saveStamp(db: Db, bucket: Pick<Bucket, 'put' | 'delete'>, bytes: Uint8Array, now = new Date()): Promise<Stamp> {
  if (!bytes.length) throw new AdminError(400, 'Image manquante.');
  if (bytes.length > STAMP.maxBytes) throw new AdminError(413, 'Image du cachet trop lourde.');
  const info = sniffPng(bytes);
  if (!info) throw new AdminError(415, 'Format non accepté (PNG attendu).');
  const long = Math.max(info.width, info.height);
  if (long > STAMP.maxSide + 16) throw new AdminError(400, 'Image non réduite.');
  if (long < STAMP.minSide) throw new AdminError(400, `Image trop petite (${info.width} × ${info.height} px). Prenez une photo plus nette du cachet.`);
  const old = await getStamp(db);
  const updatedAt = now.toISOString();
  const stamp: Stamp = { key: `invoices/stamp-${now.getTime()}.png`, width: info.width, height: info.height, updatedAt };
  await bucket.put(stamp.key, bytes, { httpMetadata: { contentType: 'image/png', cacheControl: 'private, no-store' } });
  await db
    .prepare("INSERT INTO company_settings (key, value) VALUES ('invoice_stamp', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(stamp))
    .run();
  if (old && old.key !== stamp.key) await bucket.delete(old.key).catch(() => {});
  return stamp;
}

export async function deleteStamp(db: Db, bucket: Pick<Bucket, 'delete'>): Promise<void> {
  const old = await getStamp(db);
  await db.prepare("DELETE FROM company_settings WHERE key = 'invoice_stamp'").run();
  if (old) await bucket.delete(old.key).catch(() => {});
}
