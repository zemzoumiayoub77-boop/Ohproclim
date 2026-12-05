#!/usr/bin/env node
/**
 * Build-time images (Phase 11).
 *
 * Since every page is rendered on request (Phase 8), Astro's <Image> can no
 * longer optimise photos at build time: it served the original files through
 * /_image (a 1600 px JPEG for the hero, a 182 KB PNG for a 64 px logo).
 *
 * This script resizes the site's own photos once, with sharp, into
 * public/_img/ (WebP, several widths, file names carry a content hash so they
 * can be cached for a year), plus the default social-sharing image
 * (1200 × 630 JPEG). It writes src/assets/images.json, which
 * src/components/ui/StaticImage.astro reads.
 *
 * Runs automatically before `npm run build` and `npm run dev`.
 * Generated files are not committed (public/_img/ is in .gitignore); the
 * manifest is, and the names only depend on the source file and settings,
 * so a rebuild gives the same names.
 *
 *   node scripts/build-images.mjs          generate missing files
 *   node scripts/build-images.mjs --check  fail if the manifest is out of date
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT_DIR = `${ROOT}public/_img/`;
const MANIFEST = `${ROOT}src/assets/images.json`;
/** Bump when the processing code changes, so every file gets a new name. */
const VERSION = 1;

/** The site's images. Widths are the rendered widths the layouts need (1x and 2x). */
export const IMAGES = {
  hero: { src: 'src/assets/photos/rooftop-vrf-units.jpeg', widths: [640, 960, 1280, 1600], quality: 70 },
  presentation: { src: 'src/assets/photos/kitchen-extraction-ducting.jpeg', widths: [480, 720, 960, 1280], quality: 74 },
  about: { src: 'src/assets/photos/ducting-wood-ceiling.jpeg', widths: [480, 720, 960, 1280], quality: 74 },
  cta: { src: 'src/assets/photos/hotel-lounge-interior.jpeg', widths: [640, 1024, 1440], quality: 55 },
  // 600 × 340 source: multiples of 30 px keep the exact 30:17 ratio. Shown about 68 px wide.
  logo: { src: 'src/assets/brand/logo-mark.png', widths: [90, 150, 210], quality: 90 },
  // v4: the services no longer use photos of real jobs (those stay in
  // Réalisations). Illustrative images are added below from
  // src/content/illustrations.json, when their file exists.
};

/**
 * v4 illustrative images (AI-generated, never presented as real jobs):
 * `illus-<key>` for each entry of src/content/illustrations.json whose file
 * is in src/assets/illustrations/. A missing file is skipped (the page falls
 * back, see docs/VISUAL_REDESIGN.md); `npm run check:prod` refuses to deploy
 * while one is missing.
 */
export const ILLUSTRATION_DIR = 'src/assets/illustrations/';
export const ILLUSTRATION_WIDTHS = { hero: [768, 1152, 1600, 1920, 2400], default: [400, 600, 800, 1200] };
const ILLUS = JSON.parse(await readFile(`${ROOT}src/content/illustrations.json`, 'utf8')).images;
for (const [key, cfg] of Object.entries(ILLUS)) {
  if (!existsSync(ROOT + ILLUSTRATION_DIR + cfg.file)) continue;
  IMAGES[`illus-${key}`] = { src: ILLUSTRATION_DIR + cfg.file, widths: ILLUSTRATION_WIDTHS[key] ?? ILLUSTRATION_WIDTHS.default, quality: key === 'hero' ? 68 : 72, upTo: true };
}
export const MISSING_ILLUSTRATIONS = Object.entries(ILLUS).filter(([, c]) => !existsSync(ROOT + ILLUSTRATION_DIR + c.file)).map(([k, c]) => `${k}: ${ILLUSTRATION_DIR}${c.file}`);

/** Default image shown when a page is shared (Facebook, WhatsApp, LinkedIn…). */
export const OG = { src: 'src/assets/photos/rooftop-vrf-units.jpeg', logo: 'src/assets/brand/logo-mark.png', width: 1200, height: 630, quality: 80 };

const hash = (...parts) => {
  const h = createHash('sha256');
  for (const p of parts) h.update(typeof p === 'string' ? p : p);
  return h.digest('hex').slice(0, 10);
};

async function plan() {
  const manifest = { images: {}, og: null };
  const jobs = [];
  for (const [name, cfg] of Object.entries(IMAGES)) {
    const input = await readFile(ROOT + cfg.src);
    const meta = await sharp(input).metadata();
    // Illustrations: keep the widths the file can give (never upscaled).
    const widths = cfg.widths.filter((w) => w <= meta.width);
    // An illustration narrower than its largest width also gets its own full width.
    if (cfg.upTo && meta.width < Math.max(...cfg.widths) && widths.at(-1) !== meta.width) widths.push(meta.width);
    if (cfg.upTo && widths.length === 0) throw new Error(`${cfg.src} is ${meta.width} px wide, smaller than ${cfg.widths[0]} px`);
    if (!cfg.upTo && widths.length !== cfg.widths.length) throw new Error(`${cfg.src} is ${meta.width} px wide, smaller than ${Math.max(...cfg.widths)} px`);
    const srcset = widths.map((w) => {
      const file = `${name}-${w}-${hash(input, JSON.stringify({ w, q: cfg.quality, VERSION }))}.webp`;
      jobs.push({ file, run: () => sharp(input).resize({ width: w }).webp({ quality: cfg.quality, effort: 6 }).toBuffer() });
      return { width: w, src: `/_img/${file}` };
    });
    manifest.images[name] = {
      width: meta.width,
      height: meta.height,
      src: srcset.at(-1).src,
      srcset: srcset.map((s) => `${s.src} ${s.width}w`).join(', '),
    };
  }
  const photo = await readFile(ROOT + OG.src);
  const logo = await readFile(ROOT + OG.logo);
  const ogFile = `og-default-${hash(photo, logo, JSON.stringify({ ...OG, VERSION }))}.jpg`;
  jobs.push({ file: ogFile, run: () => socialImage(photo, logo) });
  manifest.og = { src: `/_img/${ogFile}`, width: OG.width, height: OG.height, type: 'image/jpeg' };
  return { manifest, jobs };
}

/** Photo cropped to 1200 × 630, darkened on the left, with the O&H symbol on a white tile. No text (no invented claims, works in every language). */
async function socialImage(photo, logo) {
  const { width: W, height: H } = OG;
  const shade = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0">` +
      `<stop offset="0" stop-color="#0b1a2e" stop-opacity="0.78"/><stop offset="0.55" stop-color="#0b1a2e" stop-opacity="0.35"/><stop offset="1" stop-color="#0b1a2e" stop-opacity="0.05"/>` +
      `</linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>` +
      `<rect x="64" y="${H - 64 - 150}" width="260" height="150" rx="28" fill="#ffffff"/></svg>`,
  );
  const mark = await sharp(logo).resize({ width: 200, height: 110, fit: 'inside' }).png().toBuffer();
  const m = await sharp(mark).metadata();
  return sharp(photo)
    .resize({ width: W, height: H, fit: 'cover', position: 'centre' })
    .composite([
      { input: shade, top: 0, left: 0 },
      { input: mark, top: H - 64 - 75 - Math.round(m.height / 2), left: 64 + 130 - Math.round(m.width / 2) },
    ])
    .jpeg({ quality: OG.quality, mozjpeg: true })
    .toBuffer();
}

async function main() {
  const check = process.argv.includes('--check');
  const { manifest, jobs } = await plan();
  const text = JSON.stringify(manifest, null, 2) + '\n';
  const current = existsSync(MANIFEST) ? await readFile(MANIFEST, 'utf8') : '';
  if (check) {
    if (current !== text) {
      console.error('src/assets/images.json is out of date: run `node scripts/build-images.mjs` and commit it.');
      process.exit(1);
    }
    console.log('images.json is up to date.');
    return;
  }
  await mkdir(OUT_DIR, { recursive: true });
  const wanted = new Set(jobs.map((j) => j.file));
  let made = 0;
  for (const job of jobs) {
    if (existsSync(OUT_DIR + job.file)) continue;
    await writeFile(OUT_DIR + job.file, await job.run());
    made++;
  }
  // Remove files from older settings so they are not deployed.
  for (const f of await readdir(OUT_DIR)) if (!wanted.has(f)) await rm(OUT_DIR + f);
  if (current !== text) await writeFile(MANIFEST, text);
  console.log(`images: ${made} generated, ${jobs.length - made} up to date (public/_img/).`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
