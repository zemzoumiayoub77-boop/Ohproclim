/**
 * Project management (administrator only): D1 reads/writes.
 *
 * Every query is a prepared statement with bound parameters. The functions
 * take the database as an argument so they can be tested against real SQLite
 * with the real migrations (tests/admin-projects.test.ts).
 * R2 objects are handled by the API routes; these functions return the keys
 * that must be deleted.
 */
import { cardKey } from '@/lib/media';
import { fromProjectDate, suggestSlug, toProjectDate, UPLOAD, type ProjectInput } from '@/lib/admin/project-input';

/** Structural subset of D1Database (lets tests use node:sqlite). */
export interface DbStatement {
  bind(...values: unknown[]): DbStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface Db {
  prepare(sql: string): DbStatement;
  batch(statements: DbStatement[]): Promise<unknown>;
}

export type ProjectStatus = 'draft' | 'published';

export class AdminError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export interface AdminImage {
  id: number;
  key: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
}

export interface AdminProjectListItem {
  id: number;
  slug: string;
  titleFr: string;
  city: string;
  projectDate: string | null;
  status: ProjectStatus;
  serviceTitle: string | null;
  imageCount: number;
  cover: AdminImage | null;
  updatedAt: string;
}

export interface AdminProject extends ProjectInput {
  id: number;
  status: ProjectStatus;
  publishedAt: string | null;
  updatedAt: string;
  coverImageId: number | null;
  images: AdminImage[];
}

export interface ServiceOption {
  id: number;
  title: string;
  published: boolean;
}

interface ProjectRow {
  id: number;
  slug: string;
  title_fr: string;
  title_ar: string;
  title_en: string;
  summary_fr: string;
  summary_ar: string;
  summary_en: string;
  city: string;
  city_ar: string;
  city_en: string;
  project_date: string | null;
  service_id: number | null;
  client_name: string | null;
  cover_image_id: number | null;
  status: ProjectStatus;
  published_at: string | null;
  updated_at: string;
}

interface ImageRow {
  id: number;
  r2_key: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
}

const toImage = (r: ImageRow): AdminImage => ({ id: r.id, key: r.r2_key, mime: r.mime, width: r.width, height: r.height, bytes: r.bytes });

/** Both R2 objects (full size + card size) of a stored image. */
export const imageObjectKeys = (key: string): string[] => [key, cardKey(key)];

function isUniqueError(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

export async function listServiceOptions(db: Db): Promise<ServiceOption[]> {
  const { results } = await db
    .prepare('SELECT id, title_fr, status FROM services ORDER BY sort_order ASC, id ASC')
    .all<{ id: number; title_fr: string; status: string }>();
  return results.map((s) => ({ id: s.id, title: s.title_fr, published: s.status === 'published' }));
}

export async function listAdminProjects(db: Db): Promise<AdminProjectListItem[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.slug, p.title_fr, p.city, p.project_date, p.status, p.updated_at,
              s.title_fr AS service_title,
              (SELECT COUNT(*) FROM project_images x WHERE x.project_id = p.id) AS image_count,
              i.id AS cover_id, i.r2_key AS cover_key, i.mime AS cover_mime, i.width AS cover_width,
              i.height AS cover_height, i.bytes AS cover_bytes
         FROM projects p
         LEFT JOIN services s ON s.id = p.service_id
         LEFT JOIN project_images i ON i.id = p.cover_image_id
        ORDER BY p.status = 'published' ASC, p.updated_at DESC, p.id DESC`,
    )
    .all<{
      id: number;
      slug: string;
      title_fr: string;
      city: string;
      project_date: string | null;
      status: ProjectStatus;
      updated_at: string;
      service_title: string | null;
      image_count: number;
      cover_id: number | null;
      cover_key: string | null;
      cover_mime: string | null;
      cover_width: number | null;
      cover_height: number | null;
      cover_bytes: number | null;
    }>();
  return results.map((r) => ({
    id: r.id,
    slug: r.slug,
    titleFr: r.title_fr,
    city: r.city,
    projectDate: r.project_date,
    status: r.status,
    serviceTitle: r.service_title,
    imageCount: r.image_count,
    updatedAt: r.updated_at,
    cover:
      r.cover_id && r.cover_key
        ? { id: r.cover_id, key: r.cover_key, mime: r.cover_mime ?? '', width: r.cover_width ?? 0, height: r.cover_height ?? 0, bytes: r.cover_bytes ?? 0 }
        : null,
  }));
}

async function projectRow(db: Db, id: number): Promise<ProjectRow> {
  const row = await db
    .prepare(
      `SELECT id, slug, title_fr, title_ar, title_en, summary_fr, summary_ar, summary_en, city, city_ar, city_en,
              project_date, service_id, client_name, cover_image_id, status, published_at, updated_at
         FROM projects WHERE id = ?1`,
    )
    .bind(id)
    .first<ProjectRow>();
  if (!row) throw new AdminError(404, 'Ce projet n’existe pas ou a été supprimé.');
  return row;
}

async function projectImages(db: Db, projectId: number): Promise<AdminImage[]> {
  const { results } = await db
    .prepare('SELECT id, r2_key, mime, width, height, bytes FROM project_images WHERE project_id = ?1 ORDER BY sort_order ASC, id ASC')
    .bind(projectId)
    .all<ImageRow>();
  return results.map(toImage);
}

export async function getAdminProject(db: Db, id: number): Promise<AdminProject> {
  const row = await projectRow(db, id);
  const { year, month } = fromProjectDate(row.project_date);
  return {
    id: row.id,
    slug: row.slug,
    titleFr: row.title_fr,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    summaryFr: row.summary_fr,
    summaryAr: row.summary_ar,
    summaryEn: row.summary_en,
    city: row.city,
    cityAr: row.city_ar,
    cityEn: row.city_en,
    year,
    month,
    serviceId: row.service_id,
    clientName: row.client_name,
    status: row.status,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    coverImageId: row.cover_image_id,
    images: await projectImages(db, id),
  };
}

async function assertService(db: Db, serviceId: number | null): Promise<void> {
  if (serviceId === null) return;
  const ok = await db.prepare('SELECT 1 AS ok FROM services WHERE id = ?1').bind(serviceId).first<{ ok: number }>();
  if (!ok) throw new AdminError(400, 'Le service choisi n’existe plus.', { serviceId: 'Service introuvable.' });
}

async function slugTaken(db: Db, slug: string, exceptId: number | null): Promise<boolean> {
  const row = await db
    .prepare('SELECT id FROM projects WHERE slug = ?1 AND (?2 IS NULL OR id <> ?2)')
    .bind(slug, exceptId)
    .first<{ id: number }>();
  return !!row;
}

/** First free variant of a slug: "villa-rabat", "villa-rabat-2", ... */
async function freeSlug(db: Db, base: string): Promise<string> {
  const root = base.slice(0, 95).replace(/-+$/, '');
  if (!(await slugTaken(db, root, null))) return root;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${root}-${n}`;
    if (!(await slugTaken(db, candidate, null))) return candidate;
  }
  throw new AdminError(409, 'Impossible de trouver une adresse libre pour ce projet.');
}

const projectValues = (v: ProjectInput) => [
  v.titleFr,
  v.titleAr,
  v.titleEn,
  v.summaryFr,
  v.summaryAr,
  v.summaryEn,
  v.city,
  v.cityAr,
  v.cityEn,
  toProjectDate(v.year, v.month),
  v.serviceId,
  v.clientName,
];

export async function createProject(db: Db, v: ProjectInput): Promise<{ id: number; slug: string }> {
  await assertService(db, v.serviceId);
  let slug: string;
  if (v.slug) {
    if (await slugTaken(db, v.slug, null)) {
      throw new AdminError(409, 'Cette adresse est déjà utilisée par un autre projet.', { slug: 'Adresse déjà utilisée.' });
    }
    slug = v.slug;
  } else {
    slug = await freeSlug(db, suggestSlug(v.titleFr, v.city));
  }
  try {
    const row = await db
      .prepare(
        `INSERT INTO projects (slug, title_fr, title_ar, title_en, summary_fr, summary_ar, summary_en, city, city_ar, city_en,
                               project_date, service_id, client_name, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'draft') RETURNING id`,
      )
      .bind(slug, ...projectValues(v))
      .first<{ id: number }>();
    if (!row) throw new Error('insert returned no row');
    return { id: row.id, slug };
  } catch (err) {
    if (isUniqueError(err)) throw new AdminError(409, 'Cette adresse est déjà utilisée par un autre projet.', { slug: 'Adresse déjà utilisée.' });
    throw err;
  }
}

export async function updateProject(db: Db, id: number, v: ProjectInput): Promise<{ slug: string }> {
  const current = await projectRow(db, id);
  await assertService(db, v.serviceId);
  const slug = v.slug || current.slug;
  if (slug !== current.slug && (await slugTaken(db, slug, id))) {
    throw new AdminError(409, 'Cette adresse est déjà utilisée par un autre projet.', { slug: 'Adresse déjà utilisée.' });
  }
  try {
    await db
      .prepare(
        `UPDATE projects SET slug = ?2, title_fr = ?3, title_ar = ?4, title_en = ?5, summary_fr = ?6, summary_ar = ?7, summary_en = ?8,
                city = ?9, city_ar = ?10, city_en = ?11, project_date = ?12, service_id = ?13, client_name = ?14
          WHERE id = ?1`,
      )
      .bind(id, slug, ...projectValues(v))
      .run();
  } catch (err) {
    if (isUniqueError(err)) throw new AdminError(409, 'Cette adresse est déjà utilisée par un autre projet.', { slug: 'Adresse déjà utilisée.' });
    throw err;
  }
  return { slug };
}

/**
 * Changes the status. `beforePublish` runs after the checks and before the
 * project goes live (used to copy its photos to the public bucket).
 */
export async function setProjectStatus(db: Db, id: number, status: ProjectStatus, beforePublish?: (keys: string[]) => Promise<void>): Promise<void> {
  const row = await projectRow(db, id);
  if (status === 'published') {
    if (!row.cover_image_id) {
      throw new AdminError(400, 'Ajoutez au moins une photo avant de publier ce projet.');
    }
    if (!row.title_fr.trim() || !row.city.trim()) {
      throw new AdminError(400, 'Le titre en français et la ville sont obligatoires pour publier.');
    }
    if (beforePublish) await beforePublish(await projectImageKeys(db, id));
  }
  await db.prepare('UPDATE projects SET status = ?2 WHERE id = ?1').bind(id, status).run();
}

/** Every R2 key (full and card sizes) of a project's photos. */
export async function projectImageKeys(db: Db, id: number): Promise<string[]> {
  return (await projectImages(db, id)).flatMap((img) => imageObjectKeys(img.key));
}

/** Deletes the project and its image rows; returns the R2 keys to remove. */
export async function deleteProject(db: Db, id: number): Promise<string[]> {
  await projectRow(db, id);
  const images = await projectImages(db, id);
  // Clear the cover first so the cascade never has to null a row being deleted.
  await db.batch([
    db.prepare('UPDATE projects SET cover_image_id = NULL WHERE id = ?1').bind(id),
    db.prepare('DELETE FROM projects WHERE id = ?1').bind(id),
  ]);
  return images.flatMap((img) => imageObjectKeys(img.key));
}

/** Random suffix so a re-uploaded photo never reuses a cached URL. */
export function randomSuffix(length = 6): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Descriptive R2 key for a new photo of a project, e.g.
 * projects/climatisation-villa-rabat/climatisation-villa-rabat-03-k3f9qa.webp
 */
export async function nextImageKey(db: Db, projectId: number, ext: 'webp' | 'jpg'): Promise<{ key: string; sortOrder: number; published: boolean }> {
  const row = await projectRow(db, projectId);
  const stats = await db
    .prepare('SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS max_order FROM project_images WHERE project_id = ?1')
    .bind(projectId)
    .first<{ n: number; max_order: number }>();
  const count = stats?.n ?? 0;
  if (count >= UPLOAD.maxImagesPerProject) {
    throw new AdminError(400, `Un projet peut avoir ${UPLOAD.maxImagesPerProject} photos au maximum.`);
  }
  const sortOrder = (stats?.max_order ?? -1) + 1;
  const name = `${row.slug.slice(0, 60).replace(/-+$/, '')}-${String(sortOrder + 1).padStart(2, '0')}-${randomSuffix()}`;
  return { key: `projects/${row.slug}/${name}.${ext}`, sortOrder, published: row.status === 'published' };
}

export interface NewImage {
  key: string;
  mime: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  bytes: number;
  sortOrder: number;
}

/** Records an uploaded photo; the first photo becomes the cover. */
export async function addProjectImage(db: Db, projectId: number, img: NewImage): Promise<{ image: AdminImage; coverImageId: number | null }> {
  const row = await projectRow(db, projectId);
  const alt = [row.title_fr, row.title_ar, row.title_en].map((t, i) => (t ? `${t}, ${[row.city, row.city_ar || row.city, row.city_en || row.city][i]}` : ''));
  const inserted = await db
    .prepare(
      `INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes, alt_fr, alt_ar, alt_en, sort_order)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) RETURNING id`,
    )
    .bind(projectId, img.key, img.mime, img.width, img.height, img.bytes, ...alt.map((a) => a.slice(0, 200)), img.sortOrder)
    .first<{ id: number }>();
  if (!inserted) throw new Error('insert returned no row');
  let coverImageId = row.cover_image_id;
  if (!coverImageId) {
    await db.prepare('UPDATE projects SET cover_image_id = ?2 WHERE id = ?1 AND cover_image_id IS NULL').bind(projectId, inserted.id).run();
    coverImageId = inserted.id;
  }
  return {
    image: { id: inserted.id, key: img.key, mime: img.mime, width: img.width, height: img.height, bytes: img.bytes },
    coverImageId,
  };
}

async function imageOf(db: Db, projectId: number, imageId: number): Promise<ImageRow> {
  const img = await db
    .prepare('SELECT id, r2_key, mime, width, height, bytes FROM project_images WHERE id = ?1 AND project_id = ?2')
    .bind(imageId, projectId)
    .first<ImageRow>();
  if (!img) throw new AdminError(404, 'Cette photo n’existe pas ou a déjà été supprimée.');
  return img;
}

export async function setCoverImage(db: Db, projectId: number, imageId: number): Promise<void> {
  await projectRow(db, projectId);
  await imageOf(db, projectId, imageId);
  await db.prepare('UPDATE projects SET cover_image_id = ?2 WHERE id = ?1').bind(projectId, imageId).run();
}

/** Moves a photo one place earlier (-1) or later (+1) in the gallery. */
export async function moveImage(db: Db, projectId: number, imageId: number, direction: -1 | 1): Promise<void> {
  const images = await projectImages(db, projectId);
  const from = images.findIndex((i) => i.id === imageId);
  if (from < 0) throw new AdminError(404, 'Cette photo n’existe pas ou a déjà été supprimée.');
  const to = from + direction;
  if (to < 0 || to >= images.length) return;
  const order = images.map((i) => i.id);
  [order[from], order[to]] = [order[to] as number, order[from] as number];
  await db.batch(order.map((id, i) => db.prepare('UPDATE project_images SET sort_order = ?2 WHERE id = ?1').bind(id, i)));
}

/** Deletes one photo; returns the R2 keys to remove. */
export async function deleteProjectImage(db: Db, projectId: number, imageId: number): Promise<{ keys: string[]; coverImageId: number | null }> {
  const row = await projectRow(db, projectId);
  const img = await imageOf(db, projectId, imageId);
  const others = (await projectImages(db, projectId)).filter((i) => i.id !== imageId);
  if (row.status === 'published' && others.length === 0) {
    throw new AdminError(400, 'C’est la seule photo d’un projet publié. Ajoutez une autre photo ou dépubliez le projet avant de la supprimer.');
  }
  const newCover = row.cover_image_id === imageId ? (others[0]?.id ?? null) : row.cover_image_id;
  await db.batch([
    db.prepare('UPDATE projects SET cover_image_id = ?2 WHERE id = ?1').bind(projectId, newCover),
    db.prepare('DELETE FROM project_images WHERE id = ?1').bind(imageId),
  ]);
  return { keys: imageObjectKeys(img.r2_key), coverImageId: newCover };
}
