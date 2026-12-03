import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { normalizePhone, parseQuoteInput, quoteWhatsappMessage, QUOTE_LIMITS } from '@/lib/quotes/quote-input';
import { createQuote, deleteQuote, listQuotes, publishedServices, quoteAttachment, updateQuote } from '@/lib/server/quotes';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { testDb } from './helpers/d1-sqlite';

const SERVICES = ['installation-climatisation', 'maintenance-climatisation'];
const ok = {
  fullName: 'Karim Benali',
  phone: '06 12 34 56 78',
  city: 'Casablanca',
  service: 'installation-climatisation',
  description: 'Installation de deux splits dans un appartement de 90 m².',
  lang: 'ar',
};

describe('normalizePhone', () => {
  it('accepts the usual Moroccan formats', () => {
    for (const raw of ['0612345678', '06 12 34 56 78', '06-12-34-56-78', '06.12.34.56.78', '+212 6 12 34 56 78', '+212612345678', '00212612345678', '212612345678', '+212 (0)6 12 34 56 78']) {
      expect(normalizePhone(raw), raw).toBe('+212612345678');
    }
    expect(normalizePhone('0522 12 34 56')).toBe('+212522123456'); // landline
    expect(normalizePhone('07 01 02 03 04')).toBe('+212701020304');
  });

  it('accepts foreign numbers written with + or 00', () => {
    expect(normalizePhone('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('0033612345678')).toBe('+33612345678');
    expect(normalizePhone('+1 (415) 555-0100')).toBe('+14155550100');
  });

  it('refuses what is not a phone number', () => {
    for (const raw of ['', 'abc', '0612', '06123456789', '0812345678', '+212 8 12 34 56 78', '612345678', '+123', '+1234567890123456', '06 12 34 56 78 ext', 'tel:0612345678']) {
      expect(normalizePhone(raw), raw).toBeNull();
    }
  });
});

describe('parseQuoteInput', () => {
  it('accepts a valid request and cleans it', () => {
    const r = parseQuoteInput({ ...ok, fullName: '  Karim   Benali ', description: 'Deux splits\r\n\r\n\r\nmerci beaucoup' }, SERVICES);
    expect(r).toEqual({
      ok: true,
      value: { fullName: 'Karim Benali', phone: '+212612345678', city: 'Casablanca', service: 'installation-climatisation', description: 'Deux splits\n\nmerci beaucoup', lang: 'ar' },
    });
    expect(parseQuoteInput({ ...ok, service: 'other', lang: 'xx' }, SERVICES)).toMatchObject({ ok: true, value: { service: 'other', lang: 'fr' } });
  });

  it('checks every field', () => {
    expect(parseQuoteInput({}, SERVICES)).toEqual({
      ok: false,
      errors: { fullName: 'required', phone: 'required', city: 'required', service: 'required', description: 'required' },
    });
    expect(parseQuoteInput({ fullName: 'K', phone: '123', city: 'x'.repeat(81), service: 'plomberie', description: 'court' }, SERVICES)).toEqual({
      ok: false,
      errors: { fullName: 'tooShort', phone: 'invalid', city: 'tooLong', service: 'invalid', description: 'tooShort' },
    });
    expect(parseQuoteInput({ ...ok, fullName: 'x'.repeat(QUOTE_LIMITS.nameMax + 1) }, SERVICES)).toMatchObject({ errors: { fullName: 'tooLong' } });
    expect(parseQuoteInput({ ...ok, description: 'x'.repeat(QUOTE_LIMITS.descriptionMax + 1) }, SERVICES)).toMatchObject({ errors: { description: 'tooLong' } });
    expect(parseQuoteInput({ ...ok, fullName: 42 }, SERVICES)).toMatchObject({ errors: { fullName: 'required' } });
  });

  it('only accepts services that are offered', () => {
    expect(parseQuoteInput(ok, []).ok).toBe(false);
    expect(parseQuoteInput({ ...ok, service: 'other' }, []).ok).toBe(true);
  });
});

describe('quoteWhatsappMessage', () => {
  const t = { intro: 'Bonjour, je viens d’envoyer une demande de devis', ref: 'n°', name: 'Nom', city: 'Ville', service: 'Service', project: 'Projet' };
  const q = { id: 12, fullName: 'Karim', city: 'Rabat', serviceLabel: 'Installation', description: 'Deux splits.' };

  it('summarises the request', () => {
    expect(quoteWhatsappMessage(q, t)).toBe('Bonjour, je viens d’envoyer une demande de devis (n° 12)\nNom : Karim\nVille : Rabat\nService : Installation\nProjet : Deux splits.');
    expect(quoteWhatsappMessage({ ...q, id: null }, t).split('\n')[0]).toBe(t.intro);
  });

  it('shortens long descriptions to keep the link usable', () => {
    const msg = quoteWhatsappMessage({ ...q, description: 'a'.repeat(3000) }, t);
    expect(msg.endsWith('a…')).toBe(true);
    expect(msg.length).toBeLessThan(800);
  });
});

describe('quote storage', () => {
  let db: Db;
  let raw: ReturnType<typeof testDb>['raw'];
  beforeEach(() => {
    ({ d1: db, raw } = testDb());
    raw.prepare("INSERT INTO services (slug, category, title_fr, status) VALUES ('installation-climatisation','installation','Installation de climatisation','published')").run();
    raw.prepare("INSERT INTO services (slug, category, title_fr) VALUES ('maintenance-climatisation','maintenance','Maintenance')").run(); // draft
  });
  const input = (over: Partial<typeof ok> = {}) => {
    const r = parseQuoteInput({ ...ok, ...over }, SERVICES);
    if (!r.ok) throw new Error('invalid');
    return r.value;
  };

  it('lists only published services', async () => {
    expect(await publishedServices(db)).toEqual([{ id: 1, slug: 'installation-climatisation', title: 'Installation de climatisation' }]);
  });

  it('saves a request with its service, photo and hashed IP', async () => {
    const [svc] = await publishedServices(db);
    const r = await createQuote(db, input(), svc!, { key: 'quotes/2026/12/abc.webp', mime: 'image/webp' }, 'hash-a');
    expect(r).toEqual({ id: 1, duplicate: false });
    const [q] = await listQuotes(db);
    expect(q).toMatchObject({ id: 1, fullName: 'Karim Benali', phone: '+212612345678', serviceLabel: 'Installation de climatisation', hasPhoto: true, status: 'new', adminNote: '', lang: 'ar' });
    expect(await quoteAttachment(db, 1)).toBe('quotes/2026/12/abc.webp');
    expect(raw.prepare('SELECT service_id, ip_hash FROM quote_requests').get()).toEqual({ service_id: 1, ip_hash: 'hash-a' });
  });

  it('labels "other" requests and does not store the same request twice', async () => {
    const a = await createQuote(db, input({ service: 'other' }), null, null, 'hash-a');
    expect((await listQuotes(db))[0]!.serviceLabel).toBe('Autre / je ne sais pas');
    expect(await createQuote(db, input({ service: 'other' }), null, null, 'hash-a')).toEqual({ id: a.id, duplicate: true });
    // Another connection, or another description, is a new request.
    expect((await createQuote(db, input({ service: 'other' }), null, null, 'hash-b')).duplicate).toBe(false);
    expect((await createQuote(db, input({ service: 'other', description: 'Une autre demande bien différente.' }), null, null, 'hash-a')).duplicate).toBe(false);
    // Older than 24 h: not a duplicate any more.
    raw.prepare("UPDATE quote_requests SET created_at = strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 days')").run();
    expect((await createQuote(db, input({ service: 'other' }), null, null, 'hash-a')).duplicate).toBe(false);
    expect(await listQuotes(db)).toHaveLength(4);
  });

  it('updates status and note, validates them, and deletes', async () => {
    await createQuote(db, input(), null, { key: 'quotes/2026/12/x.jpg', mime: 'image/jpeg' }, null);
    expect(await updateQuote(db, 1, { status: 'contacted', adminNote: '  Visite mardi ' })).toMatchObject({ status: 'contacted', adminNote: 'Visite mardi' });
    await expect(updateQuote(db, 1, { status: 'won' })).rejects.toBeInstanceOf(AdminError);
    await expect(updateQuote(db, 1, { adminNote: 'x'.repeat(2001) })).rejects.toBeInstanceOf(AdminError);
    await expect(updateQuote(db, 1, { adminNote: 5 })).rejects.toBeInstanceOf(AdminError);
    await expect(updateQuote(db, 99, { status: 'done' })).rejects.toMatchObject({ status: 404 });
    expect(await deleteQuote(db, 1)).toBe('quotes/2026/12/x.jpg');
    expect(await listQuotes(db)).toEqual([]);
  });
});

describe('quote API wiring', () => {
  const api = readFileSync('src/pages/api/quotes.ts', 'utf8');
  it('stores photos only in the private bucket and checks Turnstile before writing', () => {
    expect(api).toContain('PRIVATE.put');
    expect(api).not.toMatch(/\bMEDIA\b/);
    expect(api.indexOf('await verifyTurnstile(')).toBeLessThan(api.indexOf('PRIVATE.put'));
    expect(api.indexOf('await consume(')).toBeLessThan(api.indexOf('await verifyTurnstile('));
    expect(api.indexOf('await consume(')).toBeGreaterThan(0);
  });
});
