#!/usr/bin/env node
/**
 * Icons of the admin app (PWA), made from the company logo
 * (src/assets/brand/logo-mark.png). Run once after the logo changes:
 *   node scripts/build-pwa-icons.mjs
 * Output (committed): public/pwa/icon-*.png, maskable-*.png, apple-touch-icon.png, badge-96.png
 */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SRC = `${root}/src/assets/brand/logo-mark.png`;
const OUT = `${root}/public/pwa`;
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

/** Logo centred on a white square; `ratio` = logo width / icon size. */
async function tile(size, ratio, file) {
  const logo = await sharp(SRC).resize({ width: Math.round(size * ratio) }).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: WHITE } })
    .composite([{ input: logo, gravity: 'centre' }])
    .flatten({ background: WHITE })
    .png({ compressionLevel: 9 })
    .toFile(`${OUT}/${file}`);
}

// "any" icons: the logo fills most of the square.
await tile(192, 0.86, 'icon-192.png');
await tile(512, 0.86, 'icon-512.png');
// Maskable: Android may cut the icon to a circle; the logo stays inside the
// central safe zone (80 % circle), so it is smaller.
await tile(192, 0.62, 'maskable-192.png');
await tile(512, 0.62, 'maskable-512.png');
// iPhone home screen (iOS adds its own rounded corners).
await tile(180, 0.8, 'apple-touch-icon.png');
// Android status-bar badge: white shape on transparent (only the alpha is used).
const mark = await sharp(SRC).resize({ width: 80 }).ensureAlpha().extractChannel('alpha').toBuffer();
const { width, height } = await sharp(mark).metadata();
await sharp({ create: { width: 96, height: 96, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([
    {
      input: await sharp({ create: { width, height, channels: 3, background: WHITE } }).joinChannel(mark).png().toBuffer(),
      gravity: 'centre',
    },
  ])
  .png({ compressionLevel: 9 })
  .toFile(`${OUT}/badge-96.png`);
console.log('✓ admin app icons written to public/pwa/');
