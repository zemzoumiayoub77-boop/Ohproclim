/**
 * POST /api/quotes  (public): save a quote request (devis).
 * multipart/form-data: `data` = JSON fields, `photo` = optional image already
 * compressed in the browser (WebP/JPEG, long side ≤ 1600 px, ≤ 2 MB).
 *
 * Protections: same-origin request (CSRF), size limit, honeypot, validation,
 * rate limits per hashed IP (3 / 10 min, 10 / day) and site-wide (300 / day),
 * Cloudflare Turnstile, image signature check, duplicate protection.
 * The photo goes to the PRIVATE R2 bucket (never public).
 */
import type { APIRoute } from 'astro';
import { UPLOAD } from '@/lib/admin/project-input';
import { sniffImage } from '@/lib/image-sniff';
import { parseQuoteInput } from '@/lib/quotes/quote-input';
import { checkSameOrigin } from '@/lib/server/access';
import { json } from '@/lib/server/api';
import { getDb, getEnv } from '@/lib/server/env';
import { consume, hashIp } from '@/lib/server/rate-limit';
import { createQuote, findRecentDuplicate, publishedServices, type Attachment } from '@/lib/server/quotes';
import { verifyTurnstile } from '@/lib/server/turnstile';
import { notifyAfterResponse } from '@/lib/server/after-response';
import { quoteEvent } from '@/lib/server/notifications';

export const prerender = false;

const MAX_BODY = UPLOAD.maxFullBytes + 32 * 1024;
const PHOTO_MAX_SIDE = UPLOAD.fullLongSide + 16;

const fail = (status: number, error: string, extra: object = {}) => {
  const res = json({ error, ...extra }, status);
  res.headers.set('cache-control', 'no-store');
  return res;
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!checkSameOrigin(request)) return fail(403, 'origin');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (!declared || declared > MAX_BODY) return fail(413, 'tooLarge');

  let form: FormData;
  let raw: Record<string, unknown>;
  try {
    form = await request.formData();
    const data = form.get('data');
    if (typeof data !== 'string' || data.length > 16 * 1024) throw new Error('no data');
    raw = JSON.parse(data) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') throw new Error('not an object');
  } catch {
    return fail(400, 'invalid');
  }

  if (typeof raw['website'] === 'string' && raw['website'].trim() !== '') {
    console.warn('[quotes] honeypot triggered');
    return json({ ok: true, id: null }, 200);
  }

  const env = getEnv();
  const salt = String((env as { IP_HASH_SALT?: string }).IP_HASH_SALT ?? '');
  const secret = String((env as { TURNSTILE_SECRET_KEY?: string }).TURNSTILE_SECRET_KEY ?? '');
  if (!salt || !secret) {
    console.error('[quotes] IP_HASH_SALT or TURNSTILE_SECRET_KEY is not set');
    return fail(503, 'unavailable');
  }

  try {
    const db = getDb();
    const services = await publishedServices(db);
    const parsed = parseQuoteInput(raw, services.map((s) => s.slug));
    if (!parsed.ok) return fail(400, 'validation', { fields: parsed.errors });
    const v = parsed.value;

    // Optional photo: check before spending a rate-limit slot on a bad file.
    const photo = form.get('photo');
    let photoBytes: Uint8Array | null = null;
    let photoInfo: ReturnType<typeof sniffImage> = null;
    if (photo instanceof File && photo.size > 0) {
      if (photo.size > UPLOAD.maxFullBytes) return fail(413, 'photoTooLarge');
      photoBytes = new Uint8Array(await photo.arrayBuffer());
      photoInfo = sniffImage(photoBytes);
      if (!photoInfo) return fail(415, 'photoType');
      if (Math.max(photoInfo.width, photoInfo.height) > PHOTO_MAX_SIDE) return fail(400, 'photoTooLarge');
    }

    const ip = request.headers.get('cf-connecting-ip');
    const ipHash = await hashIp(ip ?? 'unknown', salt);

    // Same request sent twice (double click, retry): answer with the first one.
    const dup = await findRecentDuplicate(db, v.phone, v.description, ipHash);
    if (dup) return json({ ok: true, id: dup.id, duplicate: true }, 200);

    const okIp = await consume(db, ipHash, [
      { action: 'quote-ip-10m', max: 3, windowSeconds: 600 },
      { action: 'quote-ip-day', max: 10, windowSeconds: 86_400 },
    ]);
    const okSite = await consume(db, 'all', [{ action: 'quote-site-day', max: 300, windowSeconds: 86_400 }]);
    if (!okIp || !okSite) return fail(429, 'rateLimited');

    const site = new URL(String(env.PUBLIC_SITE_URL)).hostname;
    const captcha = await verifyTurnstile({
      secret,
      token: raw['turnstileToken'],
      remoteIp: ip,
      requestUrl: request.url,
      ...(new URL(request.url).hostname === site ? { expectedHostname: site } : {}),
    });
    if (!captcha.ok) {
      console.warn(`[quotes] turnstile rejected (${captcha.reason})`);
      return fail(403, 'captcha');
    }

    let attachment: Attachment | null = null;
    if (photoBytes && photoInfo) {
      const now = new Date();
      const key = `quotes/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${photoInfo.ext}`;
      await env.PRIVATE.put(key, photoBytes, { httpMetadata: { contentType: photoInfo.mime } });
      attachment = { key, mime: photoInfo.mime };
    }

    try {
      const service = services.find((s) => s.slug === v.service) ?? null;
      const { id, duplicate } = await createQuote(db, v, service, attachment, ipHash);
      // Director's notification (centre + push), after the answer: it can never make the request fail.
      if (!duplicate) notifyAfterResponse(locals, quoteEvent(id));
      return json({ ok: true, id }, 201);
    } catch (err) {
      if (attachment) await env.PRIVATE.delete(attachment.key).catch(() => undefined);
      throw err;
    }
  } catch (err) {
    console.error('[quotes] submit failed', err);
    return fail(500, 'server');
  }
};
