/**
 * Legacy migration: Firestore/GitHub Pages content → D1 + R2.
 *
 *   npm run migrate:legacy                 build .migration/ (SQL + WebP), no database change
 *   npm run migrate:legacy -- --local      ... and apply to the LOCAL D1/R2 emulators
 *   npm run migrate:legacy -- --remote --confirm-remote
 *                                          ... apply to the real Cloudflare D1/R2 (owner approval only)
 *
 * What it does
 *  - 13 legacy photos (legacy/realisations) → 10 projects (photo series merged).
 *  - Generic titles, no client names (DECISIONS D3). Original titles stay only
 *    in the Phase 0 backup (branch audit/phase-0).
 *  - Photos: EXIF orientation applied, ALL metadata (incl. GPS) removed,
 *    WebP q80 at 1600 px + 800 px card size (key convention: src/lib/media.ts).
 *  - Services: the 6 public services (published, with their full texts) + 3
 *    legacy extras as drafts (D4). FAQ: the rewritten questions (published).
 *    Both are seeded once only; afterwards the administrator owns them.
 *  - Reviews: only the verified "Ghita" review. "Ayoub / Bon service" is NOT
 *    migrated until the owner confirms it is a real customer review.
 *
 * Idempotent and non-destructive: statements only insert missing rows or fill
 * empty fields, so re-running never overwrites content edited in the admin.
 *
 * Run with Node ≥ 22.6 type stripping (see package.json script).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { SERVICES, DRAFT_SERVICES } from '../src/content/services.ts';
import { FAQ } from '../src/content/faq.ts';
import { reviewContentHash } from '../src/lib/review-hash.ts';

type L = { fr: string; ar: string; en: string };

interface LegacyProject {
  slug: string;
  legacyRef: string; // Firestore id of the first photo's document
  service: string; // services.slug
  year: string;
  city: L;
  title: L;
  summary: L;
  photos: string[]; // files in legacy/realisations, in display order
}

export const PROJECTS: LegacyProject[] = [
  {
    slug: 'hotel-marrakech-reseau-gaines-vrv',
    legacyRef: 'qq6ajq8j8kdW2ws2ZGVn',
    service: 'climatisation-commerciale',
    year: '2022',
    city: { fr: 'Marrakech', ar: 'مراكش', en: 'Marrakech' },
    title: { fr: 'Réseau de gaines pour un système VRV', ar: 'شبكة قنوات لنظام VRV', en: 'Ductwork for a VRV system' },
    summary: {
      fr: 'Fabrication et pose d’un réseau de gaines de distribution d’air pour le système de climatisation VRV d’un hôtel.',
      ar: 'تصنيع وتركيب شبكة قنوات لتوزيع الهواء لنظام التكييف VRV في فندق.',
      en: 'Fabrication and installation of air-distribution ductwork for a hotel’s VRV air-conditioning system.',
    },
    photos: ['hotel_meridien_marrakech.jpeg'],
  },
  {
    slug: 'bureaux-kenitra-unites-vrf',
    legacyRef: 'Y9jPEn6VGlU9J3rCERLX',
    service: 'climatisation-commerciale',
    year: '2023',
    city: { fr: 'Kénitra', ar: 'القنيطرة', en: 'Kenitra' },
    title: { fr: 'Unités VRF en toiture pour des bureaux', ar: 'وحدات VRF على سطح بناية مكاتب', en: 'Rooftop VRF units for offices' },
    summary: {
      fr: 'Installation des unités extérieures d’un système VRF sur la toiture d’un immeuble de bureaux.',
      ar: 'تركيب الوحدات الخارجية لنظام VRF على سطح بناية مكاتب.',
      en: 'Installation of the outdoor units of a VRF system on the roof of an office building.',
    },
    photos: ['axa_kenitra.jpeg'],
  },
  {
    slug: 'hotel-bouznika-gaines-charpente-bois',
    legacyRef: 'lmYOhhhXnVr68Pgqd19S',
    service: 'installation-climatisation',
    year: '2022',
    city: { fr: 'Bouznika', ar: 'بوزنيقة', en: 'Bouznika' },
    title: { fr: 'Réseau de gaines sous charpente bois', ar: 'شبكة قنوات تحت سقف خشبي', en: 'Ductwork under a timber roof' },
    summary: {
      fr: 'Pose d’un réseau de gaines circulaires apparentes sous une charpente en bois, pour la climatisation gainable d’un hôtel.',
      ar: 'تركيب شبكة قنوات دائرية ظاهرة تحت سقف خشبي، لتكييف فندق بالقنوات.',
      en: 'Exposed circular ductwork installed under a timber roof for a hotel’s ducted air conditioning.',
    },
    photos: ['hotel_the_view_bouznika.jpeg'],
  },
  {
    slug: 'hotel-rabat-climatisation',
    legacyRef: 'xaBF18yTldx19dqh7KpK',
    service: 'climatisation-commerciale',
    year: '2023',
    city: { fr: 'Rabat', ar: 'الرباط', en: 'Rabat' },
    title: { fr: 'Climatisation des espaces communs d’un hôtel', ar: 'تكييف الفضاءات المشتركة لفندق', en: 'Air conditioning for hotel common areas' },
    summary: {
      fr: 'Installation d’unités intérieures, de gaines et de diffuseurs dans les salons et espaces communs d’un hôtel.',
      ar: 'تركيب وحدات داخلية وقنوات وموزعات هواء في صالونات وفضاءات فندق.',
      en: 'Installation of indoor units, ductwork and diffusers in a hotel’s lounges and common areas.',
    },
    photos: ['hotel_marriott_rabat_2.jpeg', 'hotel_marriott_rabat.jpeg', 'hotel_marriott_rabat_3.jpeg'],
  },
  {
    slug: 'site-industriel-rabat-armoire',
    legacyRef: 'gzXX7vpOaaZROTKUdVUm',
    service: 'climatisation-commerciale',
    year: '2021',
    city: { fr: 'Rabat', ar: 'الرباط', en: 'Rabat' },
    title: { fr: 'Armoire de climatisation sur un site industriel', ar: 'خزانة تكييف في موقع صناعي', en: 'Cabinet air-conditioning unit on an industrial site' },
    summary: {
      fr: 'Mise en place et raccordement d’une armoire de climatisation dans un local technique.',
      ar: 'تركيب وتوصيل خزانة تكييف في محل تقني.',
      en: 'Installation and connection of a cabinet air-conditioning unit in a plant room.',
    },
    photos: ['lydec_rabat.jpeg'],
  },
  {
    slug: 'commerce-kenitra-diffusion-air',
    legacyRef: 'YSK6HzS3GeKJE71DfTWz',
    service: 'climatisation-commerciale',
    year: '2023',
    city: { fr: 'Kénitra', ar: 'القنيطرة', en: 'Kenitra' },
    title: { fr: 'Diffusion d’air pour un commerce', ar: 'توزيع الهواء لمحل تجاري', en: 'Air distribution for a shop' },
    summary: {
      fr: 'Réseau de gaines et diffuseurs circulaires apparents pour la climatisation d’un local commercial.',
      ar: 'شبكة قنوات وموزعات هواء دائرية ظاهرة لتكييف محل تجاري.',
      en: 'Exposed ductwork and circular diffusers for the air conditioning of a retail unit.',
    },
    photos: ['magasin_kenitra.jpeg', 'magasin_kenitra_2.jpeg'],
  },
  {
    slug: 'restaurant-marrakech-extraction-cuisine',
    legacyRef: 'algbOND48rzcglScn7Mv',
    service: 'ventilation',
    year: '2022',
    city: { fr: 'Marrakech', ar: 'مراكش', en: 'Marrakech' },
    title: { fr: 'Extraction pour une cuisine de restaurant', ar: 'نظام شفط لمطبخ مطعم', en: 'Restaurant kitchen extraction' },
    summary: {
      fr: 'Réseau de gaines d’extraction au-dessus des équipements de cuisson d’un restaurant, avec climatisation de la cuisine.',
      ar: 'شبكة قنوات شفط فوق تجهيزات الطهي في مطعم، مع تكييف المطبخ.',
      en: 'Extraction ductwork above a restaurant’s cooking equipment, with air conditioning for the kitchen.',
    },
    photos: ['restaurant_marrakech.jpeg'],
  },
  {
    slug: 'restaurant-casablanca-climatisation-gainable',
    legacyRef: 'sEFP0J9aqEQfLSwt6RS2',
    service: 'climatisation-commerciale',
    year: '2023',
    city: { fr: 'Casablanca', ar: 'الدار البيضاء', en: 'Casablanca' },
    title: { fr: 'Climatisation gainable d’un restaurant', ar: 'تكييف مطعم بالقنوات', en: 'Ducted air conditioning for a restaurant' },
    summary: {
      fr: 'Unités gainables et réseau de gaines apparentes pour la salle d’un restaurant.',
      ar: 'وحدات مخفية وشبكة قنوات ظاهرة لقاعة مطعم.',
      en: 'Ducted units and exposed ductwork for a restaurant dining room.',
    },
    photos: ['restaurant_casablanca.jpeg'],
  },
  {
    slug: 'restaurant-casablanca-unite-gainable',
    legacyRef: 'gNIvl6mvEtNXxLp0RhlR',
    service: 'installation-climatisation',
    year: '2022',
    city: { fr: 'Casablanca', ar: 'الدار البيضاء', en: 'Casablanca' },
    title: { fr: 'Unité gainable et gaines flexibles', ar: 'وحدة مخفية وقنوات مرنة', en: 'Ducted unit and flexible ductwork' },
    summary: {
      fr: 'Pose d’une unité gainable au plafond et raccordement des gaines flexibles de distribution pour un restaurant.',
      ar: 'تركيب وحدة مخفية في السقف وربط قنوات التوزيع المرنة لمطعم.',
      en: 'Ceiling-mounted ducted unit with flexible distribution ducts for a restaurant.',
    },
    photos: ['restaurant_casablanca_2.jpeg'],
  },
  {
    slug: 'hotel-marrakech-gaines-toiture',
    legacyRef: 'A4rWCdTs7scU1HiuGvgz',
    service: 'climatisation-commerciale',
    year: '2021',
    city: { fr: 'Marrakech', ar: 'مراكش', en: 'Marrakech' },
    title: { fr: 'Gaines de climatisation en toiture pour un hôtel', ar: 'قنوات تكييف على سطح فندق', en: 'Rooftop air-conditioning ducts for a hotel' },
    summary: {
      fr: 'Réseau de gaines rectangulaires isolées en toiture pour la climatisation centralisée d’un hôtel.',
      ar: 'شبكة قنوات مستطيلة معزولة على السطح للتكييف المركزي لفندق.',
      en: 'Insulated rectangular rooftop ductwork for a hotel’s centralised air conditioning.',
    },
    photos: ['hotel_marrakech.jpeg'],
  },
];

export const LEGACY_REVIEWS = [
  // Ayoub / "Bon service" (VsdfulT3SujrzFkQgRIr) is deliberately excluded: probable test entry.
  {
    legacyRef: '5k55XtLj4RtOWGOLNE6d',
    name: 'Ghita',
    city: 'Rabat',
    rating: 5,
    body: 'Très satisfaite ! Installation clim rapide, équipe pro et soignée. Prix correct. Je recommande à 100%.',
    createdAt: '2026-11-27T22:47:47Z',
  },
];

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, '.migration');
const PHOTOS = join(ROOT, 'legacy', 'realisations');
// Phase 10: the PRIVATE bucket keeps the master copy of every project photo;
// the public MEDIA bucket only holds photos of published projects (all legacy
// projects are published).
const BUCKETS = [
  { name: 'ohproclim-private', cache: 'private, no-store' },
  { name: 'ohproclim-media', cache: 'public, max-age=86400' },
];

const q = (s: string | null) => (s === null ? 'NULL' : `'${s.replaceAll("'", "''")}'`);

interface MediaFile {
  key: string;
  file: string;
}

async function convert(project: LegacyProject, index: number): Promise<{ key: string; width: number; height: number; bytes: number; files: MediaFile[] }> {
  const src = readFileSync(join(PHOTOS, project.photos[index]!));
  const name = String(index + 1).padStart(2, '0');
  const key = `projects/${project.slug}/${name}.webp`;
  const files: MediaFile[] = [];
  let meta = { width: 0, height: 0, bytes: 0 };
  // Full: long side ≤ 1600 px. Card: width ≤ 800 px (cards are 4:3 crops).
  for (const [box, k] of [
    [{ width: 1600, height: 1600 }, key],
    [{ width: 800 }, key.replace(/\.webp$/, '-800.webp')],
  ] as const) {
    // sharp drops all metadata (EXIF/GPS) unless .withMetadata() is called.
    const { data, info } = await sharp(src)
      .rotate()
      .resize({ ...box, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80, effort: 5 })
      .toBuffer({ resolveWithObject: true });
    const file = join(OUT, 'media', k);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    files.push({ key: k, file });
    if (k === key) meta = { width: info.width, height: info.height, bytes: data.length };
  }
  return { key, ...meta, files };
}

export async function buildSeed(): Promise<{ sql: string; media: MediaFile[] }> {
  const sql: string[] = ['-- Generated by scripts/migrate-legacy.ts. Idempotent: never overwrites what the administrator changed.', ''];
  const media: MediaFile[] = [];

  // Services and FAQ are seeded ONCE (marker rows in company_settings): after
  // that the administrator owns them, so edits and deletions are never undone
  // by running this script again. Existing rows only get their EMPTY fields filled.
  const once = (marker: string) => `NOT EXISTS (SELECT 1 FROM company_settings WHERE key = ${q(marker)})`;
  const fill = (col: string) => `${col} = CASE WHEN services.${col} = '' THEN excluded.${col} ELSE services.${col} END`;
  SERVICES.forEach((s, i) => {
    const body = (l: 'fr' | 'ar' | 'en') => s.intro[l].join('\n\n');
    const included = (l: 'fr' | 'ar' | 'en') => s.included[l].join('\n');
    sql.push(
      `INSERT INTO services (slug, slug_en, category, icon, title_fr, title_ar, title_en, summary_fr, summary_ar, summary_en, body_fr, body_ar, body_en, included_fr, included_ar, included_en, sort_order, status) SELECT ${[
        s.dbSlug, s.slug.en, s.key, s.icon, s.title.fr, s.title.ar, s.title.en, s.summary.fr, s.summary.ar, s.summary.en,
        body('fr'), body('ar'), body('en'), included('fr'), included('ar'), included('en'),
      ].map(q).join(', ')}, ${i + 1}, 'published' WHERE ${once('seed_services')} ON CONFLICT(slug) DO UPDATE SET slug_en = COALESCE(services.slug_en, excluded.slug_en), icon = COALESCE(services.icon, excluded.icon), ${[
        'title_ar', 'title_en', 'summary_fr', 'summary_ar', 'summary_en', 'body_fr', 'body_ar', 'body_en', 'included_fr', 'included_ar', 'included_en',
      ].map(fill).join(', ')};`,
    );
  });
  DRAFT_SERVICES.forEach((s, i) => {
    sql.push(
      `INSERT OR IGNORE INTO services (slug, category, title_fr, title_ar, title_en, sort_order, status) SELECT ${[s.dbSlug, 'other', s.title.fr, s.title.ar, s.title.en].map(q).join(', ')}, ${100 + i}, 'draft' WHERE ${once('seed_services')};`,
    );
  });
  sql.push(`INSERT OR IGNORE INTO company_settings (key, value) VALUES ('seed_services', '"done"');`, '');

  FAQ.fr.forEach((f, i) => {
    const ar = FAQ.ar[i];
    const en = FAQ.en[i];
    sql.push(
      `INSERT INTO faqs (question_fr, question_ar, question_en, answer_fr, answer_ar, answer_en, sort_order, status) SELECT ${[
        f.q, ar?.q ?? '', en?.q ?? '', f.a, ar?.a ?? '', en?.a ?? '',
      ].map(q).join(', ')}, ${i + 1}, 'published' WHERE ${once('seed_faqs')};`,
    );
  });
  sql.push(`INSERT OR IGNORE INTO company_settings (key, value) VALUES ('seed_faqs', '"done"');`);
  sql.push('');

  for (const [order, p] of PROJECTS.entries()) {
    sql.push(`-- ${p.slug}`);
    sql.push(
      `INSERT OR IGNORE INTO projects (slug, title_fr, title_ar, title_en, summary_fr, summary_ar, summary_en, city, city_ar, city_en, project_date, service_id, sort_order, status, legacy_ref) VALUES (${[
        p.slug, p.title.fr, p.title.ar, p.title.en, p.summary.fr, p.summary.ar, p.summary.en, p.city.fr, p.city.ar, p.city.en, p.year,
      ].map(q).join(', ')}, (SELECT id FROM services WHERE slug = ${q(p.service)}), ${order + 1}, 'published', ${q(p.legacyRef)});`,
    );
    for (let i = 0; i < p.photos.length; i++) {
      const img = await convert(p, i);
      media.push(...img.files);
      const n = p.photos.length > 1 ? ` (${i + 1}/${p.photos.length})` : '';
      const alt = { fr: `${p.title.fr}, ${p.city.fr}${n}`, ar: `${p.title.ar}، ${p.city.ar}${n}`, en: `${p.title.en}, ${p.city.en}${n}` };
      sql.push(
        `INSERT OR IGNORE INTO project_images (project_id, r2_key, mime, width, height, bytes, alt_fr, alt_ar, alt_en, sort_order) SELECT id, ${q(img.key)}, 'image/webp', ${img.width}, ${img.height}, ${img.bytes}, ${[alt.fr, alt.ar, alt.en].map(q).join(', ')}, ${i} FROM projects WHERE slug = ${q(p.slug)};`,
      );
    }
    sql.push(
      `UPDATE projects SET cover_image_id = (SELECT id FROM project_images WHERE r2_key = ${q(`projects/${p.slug}/01.webp`)}) WHERE slug = ${q(p.slug)} AND cover_image_id IS NULL;`,
      '',
    );
  }

  for (const r of LEGACY_REVIEWS) {
    const hash = await reviewContentHash(r.name, r.body);
    sql.push(
      `INSERT OR IGNORE INTO testimonials (name, city, rating, body, lang, status, source, content_hash, legacy_ref, created_at) VALUES (${q(r.name)}, ${q(r.city)}, ${r.rating}, ${q(r.body)}, 'fr', 'published', 'legacy', ${q(hash)}, ${q(r.legacyRef)}, ${q(r.createdAt)});`,
    );
  }
  return { sql: sql.join('\n') + '\n', media };
}

function wrangler(args: string[]): void {
  execFileSync('npx', ['wrangler', ...args], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const target = args.has('--remote') ? 'remote' : args.has('--local') ? 'local' : null;
  if (target === 'remote' && !args.has('--confirm-remote')) {
    console.error('Refusing to write to the real Cloudflare D1/R2 without --confirm-remote (owner approval required).');
    process.exit(1);
  }

  rmSync(OUT, { recursive: true, force: true });
  const { sql, media } = await buildSeed();
  const seedFile = join(OUT, 'seed.sql');
  writeFileSync(seedFile, sql);
  console.log(`Built ${seedFile} and ${media.length} WebP files in .migration/media`);
  if (!target) return;

  const flag = `--${target}`;
  // Tests: --persist-to <dir> puts the local D1/R2 data in another folder (fresh, throw-away copy).
  const argv = process.argv.slice(2);
  const persist = target === 'local' && argv.includes('--persist-to') ? ['--persist-to', argv[argv.indexOf('--persist-to') + 1]!] : [];
  console.log(`Applying migrations (${target})…`);
  wrangler(['d1', 'migrations', 'apply', 'DB', flag, ...persist]);
  console.log(`Seeding D1 (${target})…`);
  wrangler(['d1', 'execute', 'DB', flag, ...persist, '--file', seedFile, '--yes']);
  for (const bucket of BUCKETS) {
    console.log(`Uploading ${media.length} objects to R2 ${bucket.name} (${target})…`);
    for (const m of media) {
      wrangler(['r2', 'object', 'put', `${bucket.name}/${m.key}`, '--file', m.file, '--content-type', 'image/webp', '--cache-control', bucket.cache, flag, ...persist]);
    }
  }
  console.log('Done.');
}

if (process.argv[1] === import.meta.filename) {
  await main();
}
