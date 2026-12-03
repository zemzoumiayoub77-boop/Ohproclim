/**
 * POST /api/admin/projects/:id/images   multipart: full, card
 *
 * The admin's browser has already resized the photo (long side 1600 px, and
 * an 800 px wide card copy), converted it to WebP (JPEG on browsers without WebP encoding) and
 * removed its metadata (GPS position, camera...). The server trusts none of
 * that: it checks sizes, reads the real format and dimensions from the bytes,
 * then stores both files in the PRIVATE bucket (and in the public one only if
 * the project is already published) and records the photo in D1.
 * R2 credentials never leave the Worker (binding, no secret keys).
 */
import type { APIRoute } from 'astro';
import { UPLOAD } from '@/lib/admin/project-input';
import { sniffImage, type SniffedImage } from '@/lib/image-sniff';
import { cardKey } from '@/lib/media';
import { removeImages, storeImage } from '@/lib/server/media-store';
import { AdminError, addProjectImage, nextImageKey } from '@/lib/server/admin-projects';
import { handle, idParam, json } from '@/lib/server/api';
import { getBuckets, getDb } from '@/lib/server/env';

export const prerender = false;

const MAX_BODY = UPLOAD.maxFullBytes + UPLOAD.maxCardBytes + 64 * 1024;
// Small tolerance above the target sizes (rounding, rotated photos).
const FULL_MAX_SIDE = UPLOAD.fullLongSide + 16;
const CARD_MAX_WIDTH = UPLOAD.cardWidth + 16;

async function readImage(form: FormData, field: string, maxBytes: number): Promise<{ bytes: Uint8Array; info: SniffedImage }> {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) throw new AdminError(400, 'Photo manquante.');
  if (file.size > maxBytes) throw new AdminError(413, 'Photo trop lourde après compression.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = sniffImage(bytes);
  if (!info) throw new AdminError(415, 'Format non accepté. Utilisez une photo JPEG, PNG ou WebP.');
  return { bytes, info };
}

export const POST: APIRoute = (ctx) =>
  handle('upload image', async () => {
    const id = idParam(ctx, 'id');
    const declared = Number(ctx.request.headers.get('content-length') ?? '0');
    if (!declared || declared > MAX_BODY) throw new AdminError(413, 'Photo trop lourde après compression.');

    let form: FormData;
    try {
      form = await ctx.request.formData();
    } catch {
      throw new AdminError(400, 'Envoi invalide.');
    }
    const full = await readImage(form, 'full', UPLOAD.maxFullBytes);
    const card = await readImage(form, 'card', UPLOAD.maxCardBytes);

    const f = full.info;
    const c = card.info;
    const fullLong = Math.max(f.width, f.height);
    const cardLong = Math.max(c.width, c.height);
    if (f.mime !== c.mime) throw new AdminError(400, 'Envoi invalide (formats différents).');
    if (fullLong > FULL_MAX_SIDE || c.width > CARD_MAX_WIDTH) throw new AdminError(400, 'Photo non redimensionnée.');
    if (fullLong < UPLOAD.minLongSide) {
      throw new AdminError(400, `Photo trop petite (${f.width} × ${f.height} px). Choisissez une photo d’au moins ${UPLOAD.minLongSide} px.`);
    }
    if (cardLong > fullLong || Math.abs(f.width / f.height - c.width / c.height) > 0.03 * (f.width / f.height)) {
      throw new AdminError(400, 'Envoi invalide (proportions différentes).');
    }

    const db = getDb();
    const buckets = getBuckets();
    const { key, sortOrder, published } = await nextImageKey(db, id, f.ext);
    await storeImage(buckets, [{ key, bytes: full.bytes, mime: f.mime }, { key: cardKey(key), bytes: card.bytes, mime: f.mime }], published);

    try {
      const result = await addProjectImage(db, id, { key, sortOrder, mime: f.mime, width: f.width, height: f.height, bytes: full.bytes.byteLength });
      return json(result, 201);
    } catch (err) {
      await removeImages(buckets, [key, cardKey(key)]).catch(() => undefined);
      throw err;
    }
  });
