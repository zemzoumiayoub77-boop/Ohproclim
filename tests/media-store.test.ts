/**
 * Phase 10: private master copies, public copies only for published
 * projects, storage check and repair.
 */
import { describe, expect, it } from 'vitest';
import { addProjectImage, createProject, deleteProject, nextImageKey, projectImageKeys, setProjectStatus } from '@/lib/server/admin-projects';
import { cardKey } from '@/lib/media';
import { parseProjectInput, type ProjectInput } from '@/lib/admin/project-input';
import { inspectStorage, MissingPhotoError, ORPHAN_MIN_AGE_MS, PUBLIC_CACHE, publishImages, removeImages, repairStorage, storeImage, unpublishImages, type Bucket, type Buckets } from '@/lib/server/media-store';
import { testDb } from './helpers/d1-sqlite';

/** In-memory R2 bucket. */
class MemBucket implements Bucket {
  readonly files = new Map<string, { bytes: Uint8Array<ArrayBuffer>; contentType?: string; cacheControl?: string; uploaded: Date }>();
  now = Date.now();
  async get(key: string) {
    const f = this.files.get(key);
    if (!f) return null;
    return {
      body: new Blob([f.bytes]).stream(),
      arrayBuffer: async () => f.bytes.slice().buffer,
      httpMetadata: f.contentType ? { contentType: f.contentType } : {},
      size: f.bytes.byteLength,
    };
  }
  async put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }) {
    let bytes: Uint8Array<ArrayBuffer>;
    if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
    else {
      const view = value as ArrayBufferView;
      bytes = new Uint8Array(view.byteLength);
      bytes.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    }
    this.files.set(key, { bytes, ...options?.httpMetadata, uploaded: new Date(this.now) });
  }
  async delete(keys: string | string[]) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.files.delete(k);
  }
  async list(o: { prefix?: string } = {}) {
    const objects = [...this.files].filter(([k]) => k.startsWith(o.prefix ?? '')).map(([key, f]) => ({ key, size: f.bytes.byteLength, uploaded: f.uploaded }));
    return { objects, truncated: false };
  }
}

const OLD = Date.now() - ORPHAN_MIN_AGE_MS - 60_000;

function setup() {
  const { d1, raw } = testDb();
  const PRIVATE = new MemBucket();
  const MEDIA = new MemBucket();
  PRIVATE.now = MEDIA.now = OLD;
  const b: Buckets = { PRIVATE, MEDIA };
  return { d1, raw, b, PRIVATE, MEDIA };
}

function input(slug: string): ProjectInput {
  const r = parseProjectInput({ titleFr: 'Climatisation villa', city: 'Rabat', year: 2026, slug });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

async function projectWithPhoto(d1: ReturnType<typeof testDb>['d1'], b: Buckets, slug = 'villa-rabat') {
  const { id } = await createProject(d1, input(slug));
  const { key, sortOrder, published } = await nextImageKey(d1, id, 'webp');
  await storeImage(b, [{ key, bytes: new Uint8Array([1, 2, 3]), mime: 'image/webp' }, { key: cardKey(key), bytes: new Uint8Array([4]), mime: 'image/webp' }], published);
  await addProjectImage(d1, id, { key, sortOrder, mime: 'image/webp', width: 1600, height: 1200, bytes: 3 });
  return { id, key };
}

describe('draft photos stay private', () => {
  it('a photo added to a draft is stored only in the private bucket', async () => {
    const { d1, b, PRIVATE, MEDIA } = setup();
    const { key } = await projectWithPhoto(d1, b);
    expect([...PRIVATE.files.keys()].sort()).toEqual([cardKey(key), key].sort());
    expect(MEDIA.files.size).toBe(0);
  });

  it('publishing copies the photos to the public bucket first, unpublishing removes them', async () => {
    const { d1, b, MEDIA } = setup();
    const { id, key } = await projectWithPhoto(d1, b);
    await setProjectStatus(d1, id, 'published', (keys) => publishImages(b, keys));
    expect(MEDIA.files.get(key)?.cacheControl).toBe(PUBLIC_CACHE);
    expect(MEDIA.files.get(key)?.contentType).toBe('image/webp');
    expect(MEDIA.files.has(cardKey(key))).toBe(true);

    await setProjectStatus(d1, id, 'draft');
    await unpublishImages(b, await projectImageKeys(d1, id));
    expect(MEDIA.files.size).toBe(0);
  });

  it('a photo added to a published project goes online at once', async () => {
    const { d1, b, MEDIA } = setup();
    const { id } = await projectWithPhoto(d1, b);
    await setProjectStatus(d1, id, 'published', (keys) => publishImages(b, keys));
    const { key, published } = await nextImageKey(d1, id, 'webp');
    expect(published).toBe(true);
    await storeImage(b, [{ key, bytes: new Uint8Array([9]), mime: 'image/webp' }], published);
    expect(MEDIA.files.has(key)).toBe(true);
  });

  it('publishing is refused, and the project stays a draft, if a master photo is missing', async () => {
    const { d1, raw, b, PRIVATE } = setup();
    const { id, key } = await projectWithPhoto(d1, b);
    await PRIVATE.delete(key);
    await expect(setProjectStatus(d1, id, 'published', (keys) => publishImages(b, keys))).rejects.toBeInstanceOf(MissingPhotoError);
    expect(raw.prepare('SELECT status FROM projects WHERE id = ?').get(id)).toEqual({ status: 'draft' });
  });

  it('deleting removes every copy', async () => {
    const { d1, b, PRIVATE, MEDIA } = setup();
    const { id } = await projectWithPhoto(d1, b);
    await setProjectStatus(d1, id, 'published', (keys) => publishImages(b, keys));
    await removeImages(b, await deleteProject(d1, id));
    expect(PRIVATE.files.size + MEDIA.files.size).toBe(0);
  });
});

describe('storage check and repair', () => {
  it('a clean storage reports no problem and its usage', async () => {
    const { d1, b } = setup();
    const { id } = await projectWithPhoto(d1, b);
    await setProjectStatus(d1, id, 'published', (keys) => publishImages(b, keys));
    const r = await inspectStorage(d1, b);
    expect(r.ok).toBe(true);
    expect(r.photos).toBe(1);
    expect(r.private).toEqual({ objects: 2, bytes: 4 });
    expect(r.public).toEqual({ objects: 2, bytes: 4 });
  });

  it('finds and fixes every kind of problem, without touching recent uploads or other folders', async () => {
    const { d1, raw, b, PRIVATE, MEDIA } = setup();
    // 1. legacy photo only in the public bucket (stored before Phase 10), project published
    const legacy = await projectWithPhoto(d1, b, 'legacy');
    await setProjectStatus(d1, legacy.id, 'published', (keys) => publishImages(b, keys));
    await PRIVATE.delete(legacy.key);
    // 2. draft photo leaked to the public bucket
    const draft = await projectWithPhoto(d1, b, 'draft');
    await MEDIA.put(draft.key, new Uint8Array([1]));
    // 3. published photo missing online
    const pub = await projectWithPhoto(d1, b, 'pub');
    await setProjectStatus(d1, pub.id, 'published', (keys) => publishImages(b, keys));
    await MEDIA.delete(cardKey(pub.key));
    // 4. orphans: old project file and old quote photo; a fresh upload (kept)
    await PRIVATE.put('projects/gone/gone-01-abc.webp', new Uint8Array([1]));
    await PRIVATE.put('quotes/2026/01/old.webp', new Uint8Array([1]));
    raw.exec("INSERT INTO quote_requests (full_name, phone, city, service_label, description, attachment_key, attachment_mime, ip_hash) VALUES ('Amine', '+212600000000', 'Rabat', 'X', 'Description assez longue', 'quotes/2026/01/kept.webp', 'image/webp', 'h')");
    await PRIVATE.put('quotes/2026/01/kept.webp', new Uint8Array([1]));
    PRIVATE.now = Date.now();
    await PRIVATE.put('projects/uploading/now-01-xyz.webp', new Uint8Array([1]));
    // 5. something outside projects/ in the public bucket is never touched
    await MEDIA.put('brand/logo.png', new Uint8Array([1]));

    const r = await inspectStorage(d1, b);
    expect(r.ok).toBe(false);
    expect(r.missingPrivate).toEqual([legacy.key]);
    expect(r.extraPublic).toEqual([draft.key]);
    expect(r.missingPublic).toEqual([cardKey(pub.key)]);
    expect(r.orphans.sort()).toEqual(['projects/gone/gone-01-abc.webp', 'quotes/2026/01/old.webp']);
    expect(r.lost).toEqual([]);

    const { after } = await repairStorage(d1, b);
    expect(after.ok).toBe(true);
    expect(PRIVATE.files.has(legacy.key)).toBe(true);
    expect(MEDIA.files.has(draft.key)).toBe(false);
    expect(MEDIA.files.has(cardKey(pub.key))).toBe(true);
    expect(PRIVATE.files.has('quotes/2026/01/kept.webp')).toBe(true);
    expect(PRIVATE.files.has('projects/uploading/now-01-xyz.webp')).toBe(true);
    expect(MEDIA.files.has('brand/logo.png')).toBe(true);
  });

  it('a photo found nowhere is reported with its project, not "repaired"', async () => {
    const { d1, b, PRIVATE } = setup();
    const { id, key } = await projectWithPhoto(d1, b);
    await PRIVATE.delete(key);
    const r = await inspectStorage(d1, b);
    expect(r.lost).toEqual([{ key, projectId: id, title: 'Climatisation villa' }]);
    const { after } = await repairStorage(d1, b);
    expect(after.lost).toHaveLength(1);
  });

  it('a draft photo that only exists publicly is copied back to private, then removed from public', async () => {
    const { d1, b, PRIVATE, MEDIA } = setup();
    const { key } = await projectWithPhoto(d1, b);
    await MEDIA.put(key, (await PRIVATE.files.get(key))!.bytes);
    await PRIVATE.delete(key);
    const { after } = await repairStorage(d1, b);
    expect(after.ok).toBe(true);
    expect(PRIVATE.files.has(key)).toBe(true);
    expect(MEDIA.files.has(key)).toBe(false);
  });
});
