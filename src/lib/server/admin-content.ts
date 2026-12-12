/**
 * Admin data layer: services, FAQ, company information and the overview.
 * Every query is a prepared statement with bound values; table names are
 * never taken from input. Throws AdminError with French messages.
 */
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { slugify } from '@/lib/admin/project-input';
import { companyFromStored } from '@/lib/admin/company-input';
import { LANGS, missingLangs, type FaqInput, type Lang, type ServiceInput, type Tri } from '@/lib/admin/content-input';
import { COMPANY, type CompanyInfo } from '@/lib/company';
import type { ServiceIconName } from '@/content/services';

export type ContentStatus = 'draft' | 'published';

const isUniqueError = (err: unknown) => err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
const triOf = (row: Record<string, unknown>, field: string): Tri =>
  Object.fromEntries(LANGS.map((l) => [l, String(row[`${field}_${l}`] ?? '')])) as Tri;
const triValues = (t: Tri) => LANGS.map((l) => t[l]);

/* ----------------------------------------------------------------- order */

type Sortable = 'services' | 'faqs';
const SORT_SQL: Record<Sortable, { list: string; set: string }> = {
  services: { list: 'SELECT id FROM services ORDER BY sort_order ASC, id ASC', set: 'UPDATE services SET sort_order = ?2 WHERE id = ?1' },
  faqs: { list: 'SELECT id FROM faqs ORDER BY sort_order ASC, id ASC', set: 'UPDATE faqs SET sort_order = ?2 WHERE id = ?1' },
};

/** Moves a row one place up (-1) or down (+1) and renumbers 1..n. */
async function move(db: Db, table: Sortable, id: number, direction: -1 | 1, notFound: string): Promise<void> {
  const { results } = await db.prepare(SORT_SQL[table].list).all<{ id: number }>();
  const order = results.map((r) => r.id);
  const from = order.indexOf(id);
  if (from < 0) throw new AdminError(404, notFound);
  const to = from + direction;
  if (to < 0 || to >= order.length) return;
  [order[from], order[to]] = [order[to]!, order[from]!];
  await db.batch(order.map((rowId, i) => db.prepare(SORT_SQL[table].set).bind(rowId, i + 1)));
}

async function nextOrder(db: Db, table: Sortable): Promise<number> {
  const sql = table === 'services' ? 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM services' : 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM faqs';
  return (await db.prepare(sql).first<{ n: number }>())?.n ?? 1;
}

/* -------------------------------------------------------------- services */

export interface AdminService extends ServiceInput {
  id: number;
  slug: string;
  slugEn: string;
  status: ContentStatus;
  projects: number;
  missing: Lang[];
  updatedAt: string;
}

interface ServiceDbRow {
  id: number;
  slug: string;
  slug_en: string | null;
  icon: string | null;
  status: ContentStatus;
  projects: number;
  updated_at: string;
  [k: string]: unknown;
}

const SERVICE_SELECT = `SELECT s.id, s.slug, s.slug_en, s.icon, s.status, s.updated_at,
  s.title_fr, s.title_ar, s.title_en, s.summary_fr, s.summary_ar, s.summary_en,
  s.body_fr, s.body_ar, s.body_en, s.included_fr, s.included_ar, s.included_en,
  (SELECT COUNT(*) FROM projects p WHERE p.service_id = s.id) AS projects
  FROM services s`;

function toAdminService(r: ServiceDbRow): AdminService {
  const v = { title: triOf(r, 'title'), summary: triOf(r, 'summary'), body: triOf(r, 'body'), included: triOf(r, 'included') };
  return {
    id: r.id,
    slug: r.slug,
    slugEn: r.slug_en ?? r.slug,
    icon: (r.icon ?? 'wrench') as ServiceIconName,
    ...v,
    status: r.status,
    projects: r.projects,
    missing: missingLangs([v.title, v.summary, v.body, v.included]),
    updatedAt: r.updated_at,
  };
}

export async function listAdminServices(db: Db): Promise<AdminService[]> {
  const { results } = await db.prepare(`${SERVICE_SELECT} ORDER BY s.sort_order ASC, s.id ASC`).all<ServiceDbRow>();
  return results.map(toAdminService);
}

export async function getAdminService(db: Db, id: number): Promise<AdminService> {
  const row = await db.prepare(`${SERVICE_SELECT} WHERE s.id = ?1`).bind(id).first<ServiceDbRow>();
  if (!row) throw new AdminError(404, 'Ce service n’existe pas ou a été supprimé.');
  return toAdminService(row);
}

/**
 * First free web address for a service ("pompe-a-chaleur", "pompe-a-chaleur-2"…).
 * Addresses are unique across French and Arabic/English pages; `ownSlug` (the
 * service's French address) may be reused for its own Arabic/English pages.
 */
async function freeServiceSlug(db: Db, base: string, ownSlug: string | null = null): Promise<string> {
  const root = (base || 'service').slice(0, 75).replace(/-+$/, '');
  for (let n = 1; n < 100; n++) {
    const candidate = n === 1 ? root : `${root}-${n}`;
    if (candidate.length < 2) continue;
    if (candidate === ownSlug && !(await db.prepare('SELECT 1 AS x FROM services WHERE slug_en = ?1').bind(candidate).first())) return candidate;
    if (!(await db.prepare('SELECT 1 AS x FROM services WHERE slug = ?1 OR slug_en = ?1').bind(candidate).first())) return candidate;
  }
  throw new AdminError(409, 'Impossible de trouver une adresse libre pour ce service.');
}

/** New services start as drafts at the end of the list. Their web addresses are set once, from the names. */
export async function createService(db: Db, v: ServiceInput): Promise<AdminService> {
  const slug = await freeServiceSlug(db, slugify(v.title.fr));
  const slugEn = v.title.en ? await freeServiceSlug(db, slugify(v.title.en), slug) : null;
  try {
    const row = await db
      .prepare(
        `INSERT INTO services (slug, slug_en, category, icon, title_fr, title_ar, title_en, summary_fr, summary_ar, summary_en,
                               body_fr, body_ar, body_en, included_fr, included_ar, included_en, sort_order, status)
         VALUES (?1, ?2, 'other', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 'draft') RETURNING id`,
      )
      .bind(slug, slugEn, v.icon, ...triValues(v.title), ...triValues(v.summary), ...triValues(v.body), ...triValues(v.included), await nextOrder(db, 'services'))
      .first<{ id: number }>();
    if (!row) throw new Error('insert returned no row');
    return getAdminService(db, row.id);
  } catch (err) {
    if (isUniqueError(err)) throw new AdminError(409, 'Un service porte déjà ce nom. Choisissez un autre nom.');
    throw err;
  }
}

/** Updates the texts and icon. The web address never changes (links stay valid). */
export async function updateService(db: Db, id: number, v: ServiceInput): Promise<AdminService> {
  const current = await db.prepare('SELECT slug, slug_en FROM services WHERE id = ?1').bind(id).first<{ slug: string; slug_en: string | null }>();
  if (!current) throw new AdminError(404, 'Ce service n’existe pas ou a été supprimé.');
  // A service created without an English name gets its AR/EN address once the name exists (set once, never changed).
  const slugEn = !current.slug_en && v.title.en ? await freeServiceSlug(db, slugify(v.title.en), current.slug) : null;
  await db
    .prepare(
      `UPDATE services SET icon = ?2, title_fr = ?3, title_ar = ?4, title_en = ?5, summary_fr = ?6, summary_ar = ?7, summary_en = ?8,
              body_fr = ?9, body_ar = ?10, body_en = ?11, included_fr = ?12, included_ar = ?13, included_en = ?14,
              slug_en = COALESCE(slug_en, ?15)
        WHERE id = ?1`,
    )
    .bind(id, v.icon, ...triValues(v.title), ...triValues(v.summary), ...triValues(v.body), ...triValues(v.included), slugEn)
    .run();
  return getAdminService(db, id);
}

export async function setServiceStatus(db: Db, id: number, status: unknown): Promise<AdminService> {
  if (status !== 'draft' && status !== 'published') throw new AdminError(400, 'Statut invalide.');
  const s = await getAdminService(db, id);
  if (status === 'published' && (!s.title.fr || !s.summary.fr || !s.body.fr)) {
    throw new AdminError(400, 'Complétez le nom, le résumé et la présentation en français avant de publier ce service.');
  }
  await db.prepare('UPDATE services SET status = ?2 WHERE id = ?1').bind(id, status).run();
  return { ...s, status };
}

export const moveService = (db: Db, id: number, direction: -1 | 1) => move(db, 'services', id, direction, 'Ce service n’existe pas ou a été supprimé.');

/** Projects and quote requests keep existing; they simply lose the link to this service. */
export async function deleteService(db: Db, id: number): Promise<void> {
  await getAdminService(db, id);
  await db.prepare('DELETE FROM services WHERE id = ?1').bind(id).run();
}

/* ------------------------------------------------------------------- FAQ */

export interface AdminFaq extends FaqInput {
  id: number;
  status: ContentStatus;
  missing: Lang[];
}

const FAQ_SELECT = 'SELECT id, status, question_fr, question_ar, question_en, answer_fr, answer_ar, answer_en FROM faqs';
type FaqDbRow = { id: number; status: ContentStatus; [k: string]: unknown };

function toAdminFaq(r: FaqDbRow): AdminFaq {
  const question = triOf(r, 'question');
  const answer = triOf(r, 'answer');
  return { id: r.id, status: r.status, question, answer, missing: missingLangs([question, answer]) };
}

export async function listAdminFaqs(db: Db): Promise<AdminFaq[]> {
  const { results } = await db.prepare(`${FAQ_SELECT} ORDER BY sort_order ASC, id ASC`).all<FaqDbRow>();
  return results.map(toAdminFaq);
}

async function getAdminFaq(db: Db, id: number): Promise<AdminFaq> {
  const row = await db.prepare(`${FAQ_SELECT} WHERE id = ?1`).bind(id).first<FaqDbRow>();
  if (!row) throw new AdminError(404, 'Cette question n’existe pas ou a été supprimée.');
  return toAdminFaq(row);
}

/** New questions are published immediately, at the end of the list (they are short and easy to check). */
export async function createFaq(db: Db, v: FaqInput, status: ContentStatus = 'published'): Promise<AdminFaq> {
  const row = await db
    .prepare(
      `INSERT INTO faqs (question_fr, question_ar, question_en, answer_fr, answer_ar, answer_en, sort_order, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) RETURNING id`,
    )
    .bind(...triValues(v.question), ...triValues(v.answer), await nextOrder(db, 'faqs'), status)
    .first<{ id: number }>();
  if (!row) throw new Error('insert returned no row');
  return getAdminFaq(db, row.id);
}

export async function updateFaq(db: Db, id: number, v: FaqInput): Promise<AdminFaq> {
  await getAdminFaq(db, id);
  await db
    .prepare('UPDATE faqs SET question_fr = ?2, question_ar = ?3, question_en = ?4, answer_fr = ?5, answer_ar = ?6, answer_en = ?7 WHERE id = ?1')
    .bind(id, ...triValues(v.question), ...triValues(v.answer))
    .run();
  return getAdminFaq(db, id);
}

export async function setFaqStatus(db: Db, id: number, status: unknown): Promise<AdminFaq> {
  if (status !== 'draft' && status !== 'published') throw new AdminError(400, 'Statut invalide.');
  await getAdminFaq(db, id);
  await db.prepare('UPDATE faqs SET status = ?2 WHERE id = ?1').bind(id, status).run();
  return getAdminFaq(db, id);
}

export const moveFaq = (db: Db, id: number, direction: -1 | 1) => move(db, 'faqs', id, direction, 'Cette question n’existe pas ou a été supprimée.');

export async function deleteFaq(db: Db, id: number): Promise<void> {
  await getAdminFaq(db, id);
  await db.prepare('DELETE FROM faqs WHERE id = ?1').bind(id).run();
}

/* --------------------------------------------------------------- company */

export async function getCompanySettings(db: Db): Promise<{ company: CompanyInfo; updatedAt: string | null }> {
  const row = await db.prepare("SELECT value, updated_at FROM company_settings WHERE key = 'company'").first<{ value: string; updated_at: string }>();
  if (!row) return { company: COMPANY, updatedAt: null };
  try {
    return { company: companyFromStored(JSON.parse(row.value)), updatedAt: row.updated_at };
  } catch {
    return { company: COMPANY, updatedAt: row.updated_at };
  }
}

/** `value` must come from parseCompanyInput. */
export async function saveCompanySettings(db: Db, value: CompanyInfo): Promise<{ company: CompanyInfo; updatedAt: string | null }> {
  await db
    .prepare(
      `INSERT INTO company_settings (key, value) VALUES ('company', ?1)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    )
    .bind(JSON.stringify(value))
    .run();
  return getCompanySettings(db);
}

/* -------------------------------------------------------------- overview */

export interface Overview {
  quotes: { new: number; contacted: number; last30: number };
  recentQuotes: { id: number; fullName: string; city: string; serviceLabel: string; status: string; createdAt: string }[];
  reviews: { published: number; hidden: number; last30: number };
  projects: { published: number; draft: number };
  services: { published: number; draft: number };
  faqs: { published: number; draft: number };
  todo: { companyMissing: string[]; untranslatedServices: number; untranslatedFaqs: number };
}

export async function getOverview(db: Db): Promise<Overview> {
  const [q, r, p, s, f, recent, services, faqs, company] = await Promise.all([
    db
      .prepare(`SELECT SUM(status = 'new') AS n, SUM(status = 'contacted') AS c, SUM(created_at >= strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days')) AS m FROM quote_requests`)
      .first<{ n: number | null; c: number | null; m: number | null }>(),
    db
      .prepare(`SELECT SUM(status = 'published') AS p, SUM(status = 'hidden') AS h, SUM(created_at >= strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 days')) AS m FROM testimonials`)
      .first<{ p: number | null; h: number | null; m: number | null }>(),
    db.prepare("SELECT SUM(status = 'published') AS p, SUM(status = 'draft') AS d FROM projects").first<{ p: number | null; d: number | null }>(),
    db.prepare("SELECT SUM(status = 'published') AS p, SUM(status = 'draft') AS d FROM services").first<{ p: number | null; d: number | null }>(),
    db.prepare("SELECT SUM(status = 'published') AS p, SUM(status = 'draft') AS d FROM faqs").first<{ p: number | null; d: number | null }>(),
    db
      .prepare("SELECT id, full_name, city, service_label, status, created_at FROM quote_requests WHERE status IN ('new','contacted') ORDER BY created_at DESC, id DESC LIMIT 5")
      .all<{ id: number; full_name: string; city: string; service_label: string; status: string; created_at: string }>(),
    listAdminServices(db),
    listAdminFaqs(db),
    getCompanySettings(db),
  ]);
  const c = company.company;
  const companyMissing = [
    !c.address && 'adresse',
    !c.hours.fr && 'horaires',
    !c.ice && 'ICE',
    !c.rc && 'RC',
    !c.taxId && 'IF',
  ].filter((x): x is string => !!x);
  return {
    quotes: { new: q?.n ?? 0, contacted: q?.c ?? 0, last30: q?.m ?? 0 },
    recentQuotes: recent.results.map((x) => ({ id: x.id, fullName: x.full_name, city: x.city, serviceLabel: x.service_label, status: x.status, createdAt: x.created_at })),
    reviews: { published: r?.p ?? 0, hidden: r?.h ?? 0, last30: r?.m ?? 0 },
    projects: { published: p?.p ?? 0, draft: p?.d ?? 0 },
    services: { published: s?.p ?? 0, draft: s?.d ?? 0 },
    faqs: { published: f?.p ?? 0, draft: f?.d ?? 0 },
    todo: {
      companyMissing,
      untranslatedServices: services.filter((x) => x.status === 'published' && x.missing.length).length,
      untranslatedFaqs: faqs.filter((x) => x.status === 'published' && x.missing.length).length,
    },
  };
}
