/**
 * Test files for the upload tests, made from the migrated project photos
 * (.migration/media, built by `npm run migrate:legacy`).
 *   node e2e/make-inputs.mjs <out-dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const out = process.argv[2] ?? '.e2e/inputs';
const media = (k) => join('.migration/media/projects', k);
mkdirSync(out, { recursive: true });
// Phone-like photo: 4032×3024 stored landscape, EXIF orientation 6 (shown portrait), camera model and GPS.
await sharp(media('bureaux-kenitra-unites-vrf/01.webp'))
  .rotate(-90)
  .resize(4032, 3024, { fit: 'fill' })
  .jpeg({ quality: 92 })
  .withMetadata({ orientation: 6 })
  .withExifMerge({ IFD0: { Make: 'Apple', Model: 'iPhone 15' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '34/1 15/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '6/1 35/1 0/1' } })
  .toFile(join(out, 'IMG_4512.jpg'));
await sharp(media('hotel-bouznika-gaines-charpente-bois/01.webp')).resize(2000, 1500).png().toFile(join(out, 'chantier-bouznika.png'));
await sharp(media('hotel-rabat-climatisation/01.webp')).webp({ quality: 90 }).toFile(join(out, 'salle.webp'));
await sharp(media('hotel-rabat-climatisation/01.webp')).resize(300, 225).jpeg().toFile(join(out, 'petite.jpg'));
writeFileSync(join(out, 'notes.txt'), 'hello');
console.log(`Test files written to ${out}`);
