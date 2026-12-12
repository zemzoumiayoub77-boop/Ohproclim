/**
 * Photo storage on Cloudflare R2 (Phase 10).
 *
 *   PRIVATE (ohproclim-private, never public)
 *     projects/…  master copy of EVERY project photo (drafts included)
 *     quotes/…    photos sent with quote requests
 *   MEDIA (ohproclim-media, public at media.ohproclim.com)
 *     projects/…  copies of the photos of PUBLISHED projects only
 *
 * So a photo of a project that is still a draft (or was unpublished) is not
 * on the public Internet. Publishing copies its photos to MEDIA before the
 * project goes live; unpublishing or deleting removes them from MEDIA.
 * The administrator sees photos through /api/admin/media/… (Access only).
 *
 * Everything goes through the Worker's R2 bindings: no R2 key or secret ever
 * reaches a browser.
 */
import { cardKey } from '@/lib/media';
import type { Db } from '@/lib/server/admin-projects';

/** The subset of the R2 binding used here (lets tests use an in-memory bucket). */
export interface Bucket {
  get(key: string): Promise<{ body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string }; size: number } | null>;
  put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{ objects: { key: string; size: number; uploaded: Date }[]; truncated: boolean; cursor?: string }>;
}

export interface Buckets {
  PRIVATE: Bucket;
  MEDIA: Bucket;
}

/**
 * Cache rule for public photos: browsers and Cloudflare's cache keep them one
 * day. A photo removed from MEDIA (project unpublished or deleted) can still
 * be served from a cache for up to 24 h to someone who already has its exact
 * address; after that it is gone everywhere.
 */
export const PUBLIC_CACHE = 'public, max-age=86400';
const PRIVATE_CACHE = 'private, no-store';

export const objectKeys = (key: string): string[] => [key, cardKey(key)];

/** Stores a new photo: always in PRIVATE, and in MEDIA when the project is already live. */
export async function storeImage(b: Buckets, keys: { key: string; bytes: Uint8Array; mime: string }[], published: boolean): Promise<void> {
  await Promise.all(keys.map((k) => b.PRIVATE.put(k.key, k.bytes, { httpMetadata: { contentType: k.mime, cacheControl: PRIVATE_CACHE } })));
  if (published) {
    try {
      await Promise.all(keys.map((k) => b.MEDIA.put(k.key, k.bytes, { httpMetadata: { contentType: k.mime, cacheControl: PUBLIC_CACHE } })));
    } catch (err) {
      await removeImages(b, keys.map((k) => k.key)).catch(() => undefined);
      throw err;
    }
  }
}

/** Runs `fn` over `items`, `size` at a time. */
async function inBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

async function copy(from: Bucket, to: Bucket, key: string, cacheControl: string): Promise<boolean> {
  const obj = await from.get(key);
  if (!obj) return false;
  await to.put(key, await obj.arrayBuffer(), { httpMetadata: { contentType: obj.httpMetadata?.contentType ?? mimeOf(key), cacheControl } });
  return true;
}

const mimeOf = (key: string) => (key.endsWith('.jpg') ? 'image/jpeg' : 'image/webp');

/**
 * Copies photos to the public bucket. Throws (and the project stays a draft)
 * if a master copy is missing: the site must never show a broken photo.
 */
export async function publishImages(b: Buckets, keys: string[]): Promise<void> {
  const missing: string[] = [];
  await inBatches(keys, 6, async (key) => {
    if (!(await copy(b.PRIVATE, b.MEDIA, key, PUBLIC_CACHE))) missing.push(key);
  });
  if (missing.length) throw new MissingPhotoError(missing);
}

export class MissingPhotoError extends Error {
  constructor(readonly keys: string[]) {
    super(`missing in private storage: ${keys.join(', ')}`);
  }
}

/** Removes the public copies (project unpublished). */
export async function unpublishImages(b: Buckets, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) await b.MEDIA.delete(keys.slice(i, i + 1000));
}

/** Removes a photo everywhere (photo or project deleted). */
export async function removeImages(b: Buckets, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const part = keys.slice(i, i + 1000);
    await Promise.all([b.MEDIA.delete(part), b.PRIVATE.delete(part)]);
  }
}

/* ------------------------------------------------------- check and repair */

export interface StorageReport {
  photos: number;
  private: { objects: number; bytes: number };
  public: { objects: number; bytes: number };
  /** Master copy missing but the public copy exists: will be copied back. */
  missingPrivate: string[];
  /** Published photo not on the public site: will be copied. */
  missingPublic: string[];
  /** Public project file that should not be public (draft, deleted, unknown): will be removed.
   *  Only the projects/ folder of the public bucket is ever touched. */
  extraPublic: string[];
  /** Private file no longer used by any project or quote (older than 1 h): will be deleted. */
  orphans: string[];
  /** Photo recorded in the database but found nowhere: cannot be repaired automatically. */
  lost: { key: string; projectId: number; title: string }[];
  ok: boolean;
}

async function listAll(bucket: Bucket, prefix: string) {
  const out: { key: string; size: number; uploaded: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    out.push(...page.objects.map((o) => ({ key: o.key, size: o.size, uploaded: new Date(o.uploaded) })));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** Files younger than this are never treated as orphans (upload in progress). */
export const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000;

export async function inspectStorage(db: Db, b: Buckets, now = Date.now()): Promise<StorageReport> {
  const [imgs, quotes, priv, privQuotes, pub, backups] = await Promise.all([
    db
      .prepare('SELECT i.r2_key, p.id AS project_id, p.title_fr, p.status FROM project_images i JOIN projects p ON p.id = i.project_id')
      .all<{ r2_key: string; project_id: number; title_fr: string; status: string }>(),
    db.prepare('SELECT attachment_key FROM quote_requests WHERE attachment_key IS NOT NULL').all<{ attachment_key: string }>(),
    listAll(b.PRIVATE, 'projects/'),
    listAll(b.PRIVATE, 'quotes/'),
    listAll(b.MEDIA, 'projects/'),
    // Weekly database backups (src/lib/server/backup.ts): counted in the space used, never touched here.
    // (The company stamp, invoices/stamp-*.png, is not listed at all: never treated as an orphan.)
    listAll(b.PRIVATE, 'backups/'),
  ]);
  const privKeys = new Set(priv.map((o) => o.key));
  const pubKeys = new Set(pub.map((o) => o.key));
  const expectedPrivate = new Set<string>();
  const expectedPublic = new Set<string>();
  const report: StorageReport = {
    photos: imgs.results.length,
    private: { objects: priv.length + privQuotes.length + backups.length, bytes: [...priv, ...privQuotes, ...backups].reduce((s, o) => s + o.size, 0) },
    public: { objects: pub.length, bytes: pub.reduce((s, o) => s + o.size, 0) },
    missingPrivate: [],
    missingPublic: [],
    extraPublic: [],
    orphans: [],
    lost: [],
    ok: true,
  };
  for (const img of imgs.results) {
    for (const key of objectKeys(img.r2_key)) {
      expectedPrivate.add(key);
      if (img.status === 'published') expectedPublic.add(key);
      if (!privKeys.has(key)) {
        if (pubKeys.has(key)) report.missingPrivate.push(key);
        else report.lost.push({ key, projectId: img.project_id, title: img.title_fr });
      } else if (img.status === 'published' && !pubKeys.has(key)) report.missingPublic.push(key);
    }
  }
  for (const o of pub) if (!expectedPublic.has(o.key) && !report.missingPrivate.includes(o.key)) report.extraPublic.push(o.key);
  // A public copy of a draft photo whose master is missing is copied back first, then removed.
  for (const key of report.missingPrivate) if (!expectedPublic.has(key)) report.extraPublic.push(key);
  const quoteKeys = new Set(quotes.results.map((q) => q.attachment_key));
  for (const o of priv) if (!expectedPrivate.has(o.key) && now - o.uploaded.getTime() > ORPHAN_MIN_AGE_MS) report.orphans.push(o.key);
  for (const o of privQuotes) if (!quoteKeys.has(o.key) && now - o.uploaded.getTime() > ORPHAN_MIN_AGE_MS) report.orphans.push(o.key);
  report.ok = !report.missingPrivate.length && !report.missingPublic.length && !report.extraPublic.length && !report.orphans.length && !report.lost.length;
  return report;
}

/** Fixes everything that can be fixed, then returns a fresh report. */
export async function repairStorage(db: Db, b: Buckets): Promise<{ before: StorageReport; after: StorageReport }> {
  const before = await inspectStorage(db, b);
  await inBatches(before.missingPrivate, 6, async (key) => {
    await copy(b.MEDIA, b.PRIVATE, key, PRIVATE_CACHE);
  });
  await inBatches(before.missingPublic, 6, async (key) => {
    await copy(b.PRIVATE, b.MEDIA, key, PUBLIC_CACHE);
  });
  for (let i = 0; i < before.extraPublic.length; i += 1000) await b.MEDIA.delete(before.extraPublic.slice(i, i + 1000));
  for (let i = 0; i < before.orphans.length; i += 1000) await b.PRIVATE.delete(before.orphans.slice(i, i + 1000));
  return { before, after: await inspectStorage(db, b) };
}
