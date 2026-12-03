import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseReviewInput } from '@/lib/reviews/review-input';
import { consume, hashIp } from '@/lib/server/rate-limit';
import { createReview, deleteReview, DuplicateReviewError, listAllReviews, setReviewStatus } from '@/lib/server/reviews';
import { TEST_SECRET_FAIL, TEST_SECRET_PASS, verifyTurnstile } from '@/lib/server/turnstile';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { testDb } from './helpers/d1-sqlite';

const ok = { name: 'Ghita', city: 'Rabat', rating: 5, body: 'Travail propre et rapide, je recommande.', lang: 'fr' };

describe('parseReviewInput', () => {
  it('accepts a valid review and cleans it', () => {
    const r = parseReviewInput({ ...ok, name: '  Ghita  ', city: '', rating: '4', body: 'Très   bien\r\n\r\n\r\nMerci', lang: 'xx' });
    expect(r).toEqual({ ok: true, value: { name: 'Ghita', city: null, rating: 4, body: 'Très bien\n\nMerci', lang: 'fr' } });
  });

  it('checks every field', () => {
    const r = parseReviewInput({ name: 'A', city: 'x'.repeat(61), rating: 6, body: 'court' });
    expect(r).toEqual({ ok: false, errors: { name: 'tooShort', city: 'tooLong', rating: 'invalid', body: 'tooShort' } });
    expect(parseReviewInput({})).toEqual({ ok: false, errors: { name: 'required', rating: 'required', body: 'required' } });
    expect(parseReviewInput({ ...ok, body: 'x'.repeat(801) })).toMatchObject({ ok: false, errors: { body: 'tooLong' } });
    expect(parseReviewInput({ ...ok, rating: 3.5 })).toMatchObject({ ok: false, errors: { rating: 'invalid' } });
  });

  it('refuses links and e-mails but not ordinary punctuation', () => {
    for (const body of ['Super ! voir https://spam.example', 'visitez www.casino.example', 'cheap-pills.com best price', 'écrivez à moi@spam.org svp']) {
      expect(parseReviewInput({ ...ok, body }).ok, body).toBe(false);
    }
    for (const body of ['Très bien.Ma clim marche parfaitement.', 'Installation le 12.05.2024, impeccable.', 'Technicien ponctuel, 10/10 !', 'خدمة ممتازة وسريعة، شكرا جزيلا']) {
      expect(parseReviewInput({ ...ok, body }).ok, body).toBe(true);
    }
  });

  it('keeps markup as plain text (it is escaped when displayed)', () => {
    const r = parseReviewInput({ ...ok, body: '<script>alert(1)</script> très bon service' });
    expect(r.ok && r.value.body).toBe('<script>alert(1)</script> très bon service');
  });
});

describe('verifyTurnstile', () => {
  const base = { remoteIp: '1.2.3.4', requestUrl: 'https://www.ohproclim.com/api/reviews', token: 'a'.repeat(40) };
  const reply = (body: object, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('accepts a token Cloudflare validates for our host name', async () => {
    const f = reply({ success: true, hostname: 'www.ohproclim.com' });
    expect(await verifyTurnstile({ ...base, secret: 'real-secret', fetcher: f, expectedHostname: 'www.ohproclim.com' })).toEqual({ ok: true });
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const sent = init.body as FormData;
    expect(sent.get('secret')).toBe('real-secret');
    expect(sent.get('remoteip')).toBe('1.2.3.4');
  });

  it('rejects failures, other host names, network errors and missing tokens', async () => {
    expect((await verifyTurnstile({ ...base, secret: 's', fetcher: reply({ success: false, 'error-codes': ['timeout-or-duplicate'] }) })).ok).toBe(false);
    expect((await verifyTurnstile({ ...base, secret: 's', fetcher: reply({ success: true, hostname: 'evil.example' }), expectedHostname: 'www.ohproclim.com' })).ok).toBe(false);
    expect((await verifyTurnstile({ ...base, secret: 's', fetcher: reply({}, 500) })).ok).toBe(false);
    expect((await verifyTurnstile({ ...base, secret: 's', fetcher: vi.fn(async () => { throw new Error('down'); }) as unknown as typeof fetch })).ok).toBe(false);
    expect((await verifyTurnstile({ ...base, token: '', secret: 's', fetcher: reply({ success: true }) })).ok).toBe(false);
    expect((await verifyTurnstile({ ...base, secret: '', fetcher: reply({ success: true }) })).ok).toBe(false);
  });

  it('emulates the documented test keys offline, on localhost only', async () => {
    const never = vi.fn() as unknown as typeof fetch;
    const local = { ...base, requestUrl: 'http://localhost:8787/api/reviews', fetcher: never };
    expect(await verifyTurnstile({ ...local, secret: TEST_SECRET_PASS })).toEqual({ ok: true });
    expect((await verifyTurnstile({ ...local, secret: TEST_SECRET_FAIL })).ok).toBe(false);
    expect(never).not.toHaveBeenCalled();
    // on the real host name the test key goes to Cloudflare like any key
    const online = reply({ success: false });
    expect((await verifyTurnstile({ ...base, secret: TEST_SECRET_PASS, fetcher: online })).ok).toBe(false);
    expect(online).toHaveBeenCalled();
  });
});

describe('rate limiting', () => {
  let db: Db;
  beforeEach(() => ({ d1: db } = testDb()));
  const limits = [
    { action: 'a10m', max: 2, windowSeconds: 600 },
    { action: 'aday', max: 3, windowSeconds: 86_400 },
  ];

  it('allows up to the limit per window and per subject', async () => {
    const t = 1_800_000_000;
    expect(await consume(db, 'ip1', limits, t)).toBe(true);
    expect(await consume(db, 'ip1', limits, t + 1)).toBe(true);
    expect(await consume(db, 'ip1', limits, t + 2)).toBe(false); // 3rd in 10 min
    expect(await consume(db, 'ip2', limits, t + 3)).toBe(true); // other visitor
    expect(await consume(db, 'ip1', limits, t + 700)).toBe(false); // new 10-min window, but daily limit (3) reached
  });

  it('hashes IPs with a salt and never stores them in clear', async () => {
    const h = await hashIp('203.0.113.9', 'salt');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toBe(await hashIp('203.0.113.9', 'other-salt'));
    expect(h).not.toContain('203');
  });
});

describe('reviews storage and moderation', () => {
  let db: Db;
  beforeEach(() => ({ d1: db } = testDb()));
  const input = () => {
    const r = parseReviewInput(ok);
    if (!r.ok) throw new Error('invalid');
    return r.value;
  };

  it('publishes immediately and blocks duplicates (case and spaces ignored)', async () => {
    const { id } = await createReview(db, input(), 'hash');
    expect((await listAllReviews(db))[0]).toMatchObject({ id, status: 'published', source: 'web', name: 'Ghita', rating: 5 });
    const again = parseReviewInput({ ...ok, name: 'GHITA ', body: 'travail propre et  rapide, je recommande.' });
    await expect(createReview(db, again.ok ? again.value : input(), 'other')).rejects.toBeInstanceOf(DuplicateReviewError);
  });

  it('hides, shows and deletes', async () => {
    const { id } = await createReview(db, input(), null);
    await setReviewStatus(db, id, 'hidden');
    expect((await listAllReviews(db))[0]?.status).toBe('hidden');
    await setReviewStatus(db, id, 'published');
    await deleteReview(db, id);
    expect(await listAllReviews(db)).toEqual([]);
    await expect(deleteReview(db, id)).rejects.toBeInstanceOf(AdminError);
  });
});

describe('safe rendering', () => {
  it('never renders text as raw HTML anywhere in the site', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) {
          walk(p);
          continue;
        }
        if (!/\.(astro|tsx?|jsx?)$/.test(f)) continue;
        // Only exception: structured data, serialized by jsonLd() which escapes < > & (tests/seo.test.ts).
        const code = readFileSync(p, 'utf8').replaceAll('<script is:inline type="application/ld+json" set:html={jsonLd(d)} />', '');
        if (/set:html|dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML/.test(code)) offenders.push(p);
      }
    };
    walk(join(import.meta.dirname, '..', 'src'));
    expect(offenders).toEqual([]);
  });
});
