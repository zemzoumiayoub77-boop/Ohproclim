#!/usr/bin/env node
/**
 * Adds one AI-generated illustrative image to the site (v4).
 *
 *   node scripts/import-illustration.mjs <key> <image file>
 *   node scripts/import-illustration.mjs --list        keys, files and what is missing
 *
 * <key> is one of the entries of src/content/illustrations.json (hero,
 * entreprise, service-installation-climatisation, …). The picture (JPEG, PNG,
 * WebP or AVIF) is cropped from its centre to the ratio the page uses
 * (16:9 for the hero, 4:3 for the others), reduced to 2400 / 1600 px wide at
 * most (never enlarged), stripped of its metadata, and saved as high-quality
 * WebP in src/assets/illustrations/ under the expected name. Then run
 * `node scripts/build-images.mjs` (or any build) to make the page sizes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = `${ROOT}src/assets/illustrations/`;
const { images } = JSON.parse(readFileSync(`${ROOT}src/content/illustrations.json`, 'utf8'));

/** Target ratio and widest size for a key. */
export function target(key) {
  return key === 'hero' ? { ratio: 16 / 9, maxWidth: 2400 } : { ratio: 4 / 3, maxWidth: 1600 };
}

/** Centre crop box giving `ratio` from a w × h picture. */
export function cropBox(w, h, ratio) {
  if (w / h > ratio) {
    const width = Math.round(h * ratio);
    return { left: Math.round((w - width) / 2), top: 0, width, height: h };
  }
  const height = Math.round(w / ratio);
  return { left: 0, top: Math.round((h - height) / 2), width: w, height };
}

async function main() {
  const [key, file] = process.argv.slice(2);
  if (!key || key === '--list') {
    for (const [k, c] of Object.entries(images)) console.log(`${existsSync(DIR + c.file) ? '✓' : '✗ missing'}  ${k.padEnd(38)} ${c.file}`);
    return;
  }
  const cfg = images[key];
  if (!cfg) throw new Error(`Unknown key "${key}". Keys: ${Object.keys(images).join(', ')}`);
  const input = sharp(file).rotate();
  const meta = await input.metadata();
  const { ratio, maxWidth } = target(key);
  const box = cropBox(meta.width, meta.height, ratio);
  if (box.width < cfg.minWidth) console.warn(`! ${file} gives only ${box.width} px wide after cropping (wanted ${cfg.minWidth}+): it will look soft on large screens.`);
  await input
    .extract(box)
    .resize({ width: Math.min(maxWidth, box.width), withoutEnlargement: true })
    .webp({ quality: 90, effort: 6 })
    .toFile(DIR + cfg.file);
  console.log(`✓ ${key}: ${DIR.replace(ROOT, '')}${cfg.file} (${Math.min(maxWidth, box.width)} px wide, from ${meta.width}×${meta.height})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
