import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from './helpers/d1-sqlite';
import { parseProjectInput, type ProjectInput } from '@/lib/admin/project-input';
import {
  AdminError, addProjectImage, createProject, deleteProject, deleteProjectImage, getAdminProject, listAdminProjects,
  moveImage, nextImageKey, setCoverImage, setProjectStatus, updateProject, type Db,
} from '@/lib/server/admin-projects';
import type { DatabaseSync } from 'node:sqlite';
import { isPublicMediaKey } from '@/lib/media';

let db: Db;
let raw: DatabaseSync;
let serviceId: number;

beforeEach(() => {
  ({ d1: db, raw } = testDb());
  serviceId = (raw.prepare("INSERT INTO services (slug, category, title_fr, status) VALUES ('installation-climatisation','installation','Installation','published') RETURNING id").get() as { id: number }).id;
});

const input = (over: Record<string, unknown> = {}): ProjectInput => {
  const r = parseProjectInput({ titleFr: 'Installation VRF d’un hôtel', city: 'Rabat', year: 2025, serviceId, ...over });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

async function withPhoto(projectId: number) {
  const { key, sortOrder } = await nextImageKey(db, projectId, 'webp');
  return addProjectImage(db, projectId, { key, sortOrder, mime: 'image/webp', width: 1600, height: 1067, bytes: 200_000 });
}

const expectAdminError = async (p: Promise<unknown>, status: number) => {
  await expect(p).rejects.toBeInstanceOf(AdminError);
  await p.catch((e: AdminError) => expect(e.status).toBe(status));
};

describe('project management', () => {
  it('creates a draft with a generated, unique slug', async () => {
    const a = await createProject(db, input());
    const b = await createProject(db, input());
    expect(a.slug).toBe('installation-vrf-d-un-hotel-rabat');
    expect(b.slug).toBe('installation-vrf-d-un-hotel-rabat-2');
    const p = await getAdminProject(db, a.id);
    expect(p).toMatchObject({ status: 'draft', year: 2025, month: null, serviceId, images: [], coverImageId: null });
  });

  it('refuses a slug already used, on create and on update', async () => {
    const a = await createProject(db, input({ slug: 'villa-rabat' }));
    const b = await createProject(db, input({ slug: 'villa-casa' }));
    await expectAdminError(createProject(db, input({ slug: 'villa-rabat' })), 409);
    await expectAdminError(updateProject(db, b.id, input({ slug: 'villa-rabat' })), 409);
    await updateProject(db, a.id, input({ slug: 'villa-rabat', titleFr: 'Nouveau titre', month: 6 }));
    expect(await getAdminProject(db, a.id)).toMatchObject({ titleFr: 'Nouveau titre', month: 6, slug: 'villa-rabat' });
  });

  it('refuses an unknown service and unknown projects', async () => {
    await expectAdminError(createProject(db, input({ serviceId: 999 })), 400);
    await expectAdminError(getAdminProject(db, 12345), 404);
    await expectAdminError(updateProject(db, 12345, input()), 404);
  });

  it('cannot publish without a photo; first photo becomes the cover', async () => {
    const { id } = await createProject(db, input());
    await expectAdminError(setProjectStatus(db, id, 'published'), 400);
    const first = await withPhoto(id);
    expect(first.coverImageId).toBe(first.image.id);
    expect(isPublicMediaKey(first.image.key)).toBe(true);
    expect(first.image.key).toMatch(/^projects\/installation-vrf-d-un-hotel-rabat\/installation-vrf-d-un-hotel-rabat-01-[a-z0-9]{6}\.webp$/);
    const second = await withPhoto(id);
    expect(second.coverImageId).toBe(first.image.id);
    await setProjectStatus(db, id, 'published');
    const p = await getAdminProject(db, id);
    expect(p.status).toBe('published');
    expect(p.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await listAdminProjects(db))[0]).toMatchObject({ id, imageCount: 2, status: 'published', serviceTitle: 'Installation' });
    await setProjectStatus(db, id, 'draft');
    expect((await getAdminProject(db, id)).status).toBe('draft');
  });

  it('changes the cover and the photo order', async () => {
    const { id } = await createProject(db, input());
    const a = await withPhoto(id);
    const b = await withPhoto(id);
    const c = await withPhoto(id);
    await setCoverImage(db, id, c.image.id);
    expect((await getAdminProject(db, id)).coverImageId).toBe(c.image.id);
    await moveImage(db, id, c.image.id, -1);
    expect((await getAdminProject(db, id)).images.map((i) => i.id)).toEqual([a.image.id, c.image.id, b.image.id]);
    await moveImage(db, id, a.image.id, -1); // already first: no change
    expect((await getAdminProject(db, id)).images.map((i) => i.id)).toEqual([a.image.id, c.image.id, b.image.id]);
  });

  it('cannot use a photo of another project as cover', async () => {
    const p1 = await createProject(db, input());
    const p2 = await createProject(db, input());
    const photo = await withPhoto(p2.id);
    await expectAdminError(setCoverImage(db, p1.id, photo.image.id), 404);
    await expectAdminError(deleteProjectImage(db, p1.id, photo.image.id), 404);
  });

  it('deleting the cover promotes the next photo and returns both R2 keys', async () => {
    const { id } = await createProject(db, input());
    const a = await withPhoto(id);
    const b = await withPhoto(id);
    const r = await deleteProjectImage(db, id, a.image.id);
    expect(r.keys).toEqual([a.image.key, a.image.key.replace(/\.webp$/, '-800.webp')]);
    expect(r.coverImageId).toBe(b.image.id);
    expect((await getAdminProject(db, id)).coverImageId).toBe(b.image.id);
  });

  it('keeps at least one photo on a published project', async () => {
    const { id } = await createProject(db, input());
    const a = await withPhoto(id);
    await setProjectStatus(db, id, 'published');
    await expectAdminError(deleteProjectImage(db, id, a.image.id), 400);
    await setProjectStatus(db, id, 'draft');
    expect((await deleteProjectImage(db, id, a.image.id)).coverImageId).toBeNull();
  });

  it('deletes a project with its photos and returns every R2 key', async () => {
    const { id } = await createProject(db, input());
    await withPhoto(id);
    await withPhoto(id);
    await setProjectStatus(db, id, 'published');
    const keys = await deleteProject(db, id);
    expect(keys).toHaveLength(4);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM project_images').get()).toEqual({ n: 0 });
    await expectAdminError(getAdminProject(db, id), 404);
  });

  it('limits the number of photos per project', async () => {
    const { id } = await createProject(db, input());
    for (let i = 0; i < 30; i++) await withPhoto(id);
    await expectAdminError(nextImageKey(db, id, 'webp'), 400);
  });
});
