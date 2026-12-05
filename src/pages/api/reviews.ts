/**
 * POST /api/reviews  (public): publish a customer review immediately.
 *
 * Protections, in order:
 *  1. same-origin JSON request (CSRF), body ≤ 8 KB
 *  2. honeypot field (`website`): filled = robot → fake success, nothing stored
 *  3. input validation (lengths, rating 1-5, no links)
 *  4. rate limits per hashed IP (2 / 10 min, 5 / day) and site-wide (200 / day)
 *  5. Cloudflare Turnstile verification
 *  6. duplicate protection (same name + text → rejected, UNIQUE content_hash)
 * Responses carry error codes; the page shows them in the visitor's language.
 */
import type { APIRoute } from 'astro';
import { parseReviewInput } from '@/lib/reviews/review-input';
import { checkSameOrigin } from '@/lib/server/access';
import { json } from '@/lib/server/api';
import { getDb, getEnv } from '@/lib/server/env';
import { consume, hashIp } from '@/lib/server/rate-limit';
import { createReview, DuplicateReviewError } from '@/lib/server/reviews';
import { notifyAfterResponse } from '@/lib/server/after-response';
import { reviewEvent } from '@/lib/server/notifications';
import { verifyTurnstile } from '@/lib/server/turnstile';

export const prerender = false;

const MAX_BODY = 8 * 1024;
export const REVIEW_LIMITS_PER_IP = [
  { action: 'review-ip-10m', max: 2, windowSeconds: 600 },
  { action: 'review-ip-day', max: 5, windowSeconds: 86_400 },
];
export const REVIEW_LIMIT_SITE = [{ action: 'review-site-day', max: 200, windowSeconds: 86_400 }];

const fail = (status: number, error: string, extra: object = {}) => {
  const res = json({ error, ...extra }, status);
  res.headers.set('cache-control', 'no-store');
  return res;
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!checkSameOrigin(request)) return fail(403, 'origin');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY) return fail(413, 'tooLarge');

  let raw: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return fail(413, 'tooLarge');
    raw = JSON.parse(text) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') throw new Error('not an object');
  } catch {
    return fail(400, 'invalid');
  }

  // Honeypot: invisible to people, often filled in by robots.
  if (typeof raw['website'] === 'string' && raw['website'].trim() !== '') {
    console.warn('[reviews] honeypot triggered');
    return json({ ok: true, id: null }, 200);
  }

  const parsed = parseReviewInput(raw);
  if (!parsed.ok) return fail(400, 'validation', { fields: parsed.errors });

  const env = getEnv();
  const salt = String((env as { IP_HASH_SALT?: string }).IP_HASH_SALT ?? '');
  const secret = String((env as { TURNSTILE_SECRET_KEY?: string }).TURNSTILE_SECRET_KEY ?? '');
  if (!salt || !secret) {
    console.error('[reviews] IP_HASH_SALT or TURNSTILE_SECRET_KEY is not set');
    return fail(503, 'unavailable');
  }

  try {
    const db = getDb();
    const ip = request.headers.get('cf-connecting-ip');
    const ipHash = await hashIp(ip ?? 'unknown', salt);
    const okIp = await consume(db, ipHash, REVIEW_LIMITS_PER_IP);
    const okSite = await consume(db, 'all', REVIEW_LIMIT_SITE);
    if (!okIp || !okSite) return fail(429, 'rateLimited');

    // The token must have been issued on our own site's host name.
    const site = new URL(String(env.PUBLIC_SITE_URL)).hostname;
    const captcha = await verifyTurnstile({
      secret,
      token: raw['turnstileToken'],
      remoteIp: ip,
      requestUrl: request.url,
      ...(new URL(request.url).hostname === site ? { expectedHostname: site } : {}),
    });
    if (!captcha.ok) {
      console.warn(`[reviews] turnstile rejected (${captcha.reason})`);
      return fail(403, 'captcha');
    }

    const { id } = await createReview(db, parsed.value, ipHash);
    // Director's notification (centre + push), after the answer.
    notifyAfterResponse(locals, reviewEvent(id));
    return json({ ok: true, id }, 201);
  } catch (err) {
    if (err instanceof DuplicateReviewError) return fail(409, 'duplicate');
    console.error('[reviews] submit failed', err);
    return fail(500, 'server');
  }
};
