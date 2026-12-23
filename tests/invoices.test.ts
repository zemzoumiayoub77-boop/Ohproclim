import { beforeEach, describe, expect, it } from 'vitest';
import {
  amountInWords,
  computeTotals,
  formatMad,
  invoiceNumber,
  numberToFrenchWords,
  parseInvoiceInput,
  parseInvoiceSettings,
  toCentimes,
  catalogueToText,
  CATALOGUE_TEXT_MAX,
  DEFAULT_CATALOGUE,
  type InvoiceInput,
} from '@/lib/invoices/invoice';
import { parseClientInput, phoneKey } from '@/lib/invoices/client';
import { docNumber } from '@/lib/invoices/kinds';
import { jpegsToPdf, pageCuts, waNumber } from '@/lib/invoices/pdf';
import { updateQuote } from '@/lib/server/quotes';
import { describeAdminAction } from '@/lib/server/admin-log';
import { deleteClient, getClient, listClients, updateClient } from '@/lib/server/clients';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { BACKUP_TABLES } from '@/lib/server/backup';
import {
  createDoc,
  createInvoice,
  deleteDoc,
  deleteInvoice,
  getDoc,
  listDocs,
  markEstimateSent,
  newDocStart,
  setDocStatus,
  updateDoc,
  getInvoice,
  getInvoiceSettings,
  getNumbering,
  setNumbering,
  isLastOfYear,
  listInvoices,
  quoteForInvoice,
  saveInvoiceSettings,
  setInvoiceStatus,
  updateInvoice,
} from '@/lib/server/invoices';
import { RESTORE_TABLES } from '../scripts/restore-db.mjs';
import { testDb } from './helpers/d1-sqlite';

const form = (over: Record<string, unknown> = {}) => ({
  issueDate: '2026-12-05',
  clientName: '  Hôtel   Atlas ',
  clientAddress: 'Av. Mohammed V\nKénitra',
  clientPhone: '06 12 34 56 78',
  clientEmail: 'Contact@Hotel-Atlas.ma',
  clientIce: '001 234 567 000 089',
  subject: 'Climatisation du hall',
  tvaRate: '20',
  paymentTerms: 'À réception',
  notes: '',
  lines: [
    { part: 'fournitures', description: 'Climatiseur split 12 000 BTU', quantity: '2', unit: 'u', unitPrice: '4 500,00' },
    { part: 'fournitures', description: 'Tube cuivre isolé', quantity: '7,5', unit: 'm', unitPrice: '85.5' },
    { part: 'main_oeuvre', description: 'Pose et mise en service', quantity: '1,5', unit: 'jour', unitPrice: '1 200' },
    { part: 'main_oeuvre', description: '', quantity: '1', unit: 'jour', unitPrice: '' },
  ],
  ...over,
});
const valid = (over: Record<string, unknown> = {}): InvoiceInput => {
  const r = parseInvoiceInput(form(over));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

describe('invoice input', () => {
  it('cleans the form and converts prices to centimes', () => {
    const v = valid();
    expect(v.clientName).toBe('Hôtel Atlas');
    expect(v.clientEmail).toBe('contact@hotel-atlas.ma');
    expect(v.clientIce).toBe('001234567000089');
    expect(v.lines).toHaveLength(3); // the blank labour line is ignored
    expect(v.lines[0]).toEqual({ part: 'fournitures', description: 'Climatiseur split 12 000 BTU', quantity: 2, unit: 'u', unitPrice: 450000 });
    expect(v.lines[1]!.unitPrice).toBe(8550);
    // Labour: amount only, any quantity or unit sent is ignored.
    expect(v.lines[2]).toEqual({ part: 'main_oeuvre', description: 'Pose et mise en service', quantity: 1, unit: '', unitPrice: 120000 });
  });

  it('reports each wrong field', () => {
    const r = parseInvoiceInput(
      form({
        issueDate: '2026-02-30',
        clientName: ' ',
        clientEmail: 'pas-un-email',
        clientIce: '123',
        tvaRate: '120',
        lines: [{ part: 'autre', description: 'x', quantity: '0', unit: 'u', unitPrice: 'abc' }],
      }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['clientEmail', 'clientIce', 'clientName', 'issueDate', 'lines.0.part', 'lines.0.quantity', 'lines.0.unitPrice', 'tvaRate'].sort());
  });

  it('needs at least one line', () => {
    const r = parseInvoiceInput(form({ lines: [{ part: 'fournitures', description: '', quantity: '1', unit: 'u', unitPrice: '' }] }));
    expect(r.ok === false && r.errors['lines']).toBeTruthy();
    expect(parseInvoiceInput(form({ lines: 'x' })).ok).toBe(false);
  });

  it('refuses too many lines and over-long text', () => {
    const many = Array.from({ length: 61 }, () => ({ part: 'fournitures', description: 'a', quantity: '1', unit: '', unitPrice: '1' }));
    expect(parseInvoiceInput(form({ lines: many })).ok).toBe(false);
    expect(parseInvoiceInput(form({ subject: 'x'.repeat(201) })).ok).toBe(false);
  });

  it('settings: VAT 0–100, footer kept with its line breaks', () => {
    expect(parseInvoiceSettings({ defaultTva: '0', footer: 'Patente 123\nCNSS 000', paymentTerms: '', catalogue: '' })).toEqual({ ok: true, value: { defaultTva: 0, footer: 'Patente 123\nCNSS 000', paymentTerms: '', catalogue: [] } });
    expect(parseInvoiceSettings({ defaultTva: '-1' }).ok).toBe(false);
  });

  it('supplies list: "désignation | unité" lines, the starting list when never saved', () => {
    const p = parseInvoiceSettings({ defaultTva: '20', catalogue: 'Cuivre 5/8 3/8 | m\n\n  Gaine rectangulaire | m²  \nThermostat' });
    expect(p.ok && p.value.catalogue).toEqual([
      { description: 'Cuivre 5/8 3/8', unit: 'm' },
      { description: 'Gaine rectangulaire', unit: 'm²' },
      { description: 'Thermostat', unit: '' },
    ]);
    expect(catalogueToText(DEFAULT_CATALOGUE).length).toBeLessThan(CATALOGUE_TEXT_MAX);
    expect(DEFAULT_CATALOGUE.map((c) => c.description)).toEqual(
      expect.arrayContaining(['Climatiseur gainable puissance 36000btu', 'Climatiseur split murale puissance 12000btu', 'Cuivre 5/8 3/8', 'Gaine rectangulaire']),
    );
    expect(parseInvoiceSettings({ defaultTva: '20', catalogue: 'x'.repeat(400) }).ok).toBe(false);
  });
});

describe('totals and formatting', () => {
  it('computes each part, HT, VAT and TTC in centimes', () => {
    const t = computeTotals(valid().lines, 20);
    expect(t.parts.fournitures).toBe(2 * 450000 + 64125); // 7.5 × 85.50 = 641.25
    expect(t.parts.main_oeuvre).toBe(120000);
    expect(t.ht).toBe(1084125);
    expect(t.tva).toBe(216825);
    expect(t.ttc).toBe(1300950);
  });
  it('formats dirhams', () => {
    expect(formatMad(1300950)).toBe('13 009,50 DH');
    expect(formatMad(5)).toBe('0,05 DH');
    expect(toCentimes('1 234,5')).toBe(123450);
    expect(toCentimes('1,234')).toBeNull();
  });
  it('numbers invoices per year', () => {
    expect(invoiceNumber(2026, 7)).toBe('F-2026-007');
    expect(invoiceNumber(2026, 1234)).toBe('F-2026-1234');
  });
  it('writes amounts in French words', () => {
    const cases: [number, string][] = [
      [0, 'zéro'],
      [1, 'un'],
      [17, 'dix-sept'],
      [21, 'vingt et un'],
      [71, 'soixante et onze'],
      [80, 'quatre-vingts'],
      [81, 'quatre-vingt-un'],
      [91, 'quatre-vingt-onze'],
      [99, 'quatre-vingt-dix-neuf'],
      [100, 'cent'],
      [200, 'deux cents'],
      [201, 'deux cent un'],
      [1000, 'mille'],
      [2000, 'deux mille'],
      [80000, 'quatre-vingt mille'],
      [200000, 'deux cent mille'],
      [1_000_000, 'un million'],
      [2_500_000, 'deux millions cinq cent mille'],
      [13009, 'treize mille neuf'],
    ];
    for (const [n, w] of cases) expect(numberToFrenchWords(n)).toBe(w);
    expect(amountInWords(1300950)).toBe('treize mille neuf dirhams et cinquante centimes');
    expect(amountInWords(100)).toBe('un dirham');
  });
});

describe('invoices in the database', () => {
  let db: Db;
  beforeEach(() => {
    db = testDb().d1;
  });

  it('numbers without gaps, per year of the invoice date, and stores the totals', async () => {
    const a = await createInvoice(db, valid());
    const b = await createInvoice(db, valid());
    const c = await createInvoice(db, valid({ issueDate: '2027-01-02' }));
    expect([a.number, b.number, c.number]).toEqual(['F-2026-001', 'F-2026-002', 'F-2027-001']);
    expect(a.number).toBe(invoiceNumber(a.year, a.seq));
    expect(a.totalTtc).toBe(1300950);
    expect((await listInvoices(db)).map((i) => i.number)).toEqual(['F-2027-001', 'F-2026-002', 'F-2026-001']);
  });

  it('first number chosen in Réglages: 20 → F-2026-020, then 021; only that year; devis unchanged', async () => {
    expect(await getNumbering(db, 2026)).toEqual({ year: 2026, last: 0, next: 1 });
    expect(await setNumbering(db, 2026, '20')).toEqual({ year: 2026, last: 0, next: 20 });
    const a = await createInvoice(db, valid());
    const b = await createInvoice(db, valid());
    expect([a.number, b.number]).toEqual(['F-2026-020', 'F-2026-021']);
    expect(a.number).toBe(docNumber('invoice', 2026, 20));
    expect(await getNumbering(db, 2026)).toEqual({ year: 2026, last: 21, next: 22 });
    // Another year starts again at 001; devis keep their own numbering.
    expect((await createInvoice(db, valid({ issueDate: '2027-01-02' }))).number).toBe('F-2027-001');
    expect((await createDoc(db, 'estimate', valid())).number).toBe('D-2026-001');
    // Deleting the last one gives its number back.
    await deleteInvoice(db, b.id);
    expect((await createInvoice(db, valid())).number).toBe('F-2026-021');
  });

  it('the next number can only go up, and must be a whole number', async () => {
    await setNumbering(db, 2026, 20);
    await createInvoice(db, valid());
    await expect(setNumbering(db, 2026, 20)).rejects.toMatchObject({ status: 400, fields: { next: expect.stringContaining('F-2026-020 existe déjà') } });
    await expect(setNumbering(db, 2026, 'abc')).rejects.toMatchObject({ status: 400 });
    await expect(setNumbering(db, 2026, 0)).rejects.toMatchObject({ status: 400 });
    await expect(setNumbering(db, 2026, 100000)).rejects.toMatchObject({ status: 400 });
    expect((await setNumbering(db, 2026, 50)).next).toBe(50);
    expect((await createInvoice(db, valid())).number).toBe('F-2026-050');
    expect(describeAdminAction('PUT', '/api/admin/invoices/numbering')).toBe('Numéro de la prochaine facture modifié');
  });

  it('updates an invoice (same number), refuses a date in another year', async () => {
    const a = await createInvoice(db, valid());
    const u = await updateInvoice(db, a.id, valid({ tvaRate: '0', issueDate: '2026-12-31' }));
    expect(u.number).toBe('F-2026-001');
    expect(u.totalTtc).toBe(u.totalHt);
    await expect(updateInvoice(db, a.id, valid({ issueDate: '2027-01-01' }))).rejects.toBeInstanceOf(AdminError);
    await expect(updateInvoice(db, 999, valid())).rejects.toMatchObject({ status: 404 });
  });

  it('status, and only the last invoice of a year can be deleted', async () => {
    const a = await createInvoice(db, valid());
    const b = await createInvoice(db, valid());
    expect((await setInvoiceStatus(db, a.id, 'paid')).status).toBe('paid');
    await expect(setInvoiceStatus(db, a.id, 'lost')).rejects.toMatchObject({ status: 400 });
    expect(await isLastOfYear(db, a)).toBe(false);
    await expect(deleteInvoice(db, a.id)).rejects.toMatchObject({ status: 409 });
    await deleteInvoice(db, b.id);
    expect(await getInvoice(db, b.id)).toBeNull();
    // The freed number is used again: still no gap.
    expect((await createInvoice(db, valid())).number).toBe('F-2026-002');
  });

  it('settings are stored with the company settings', async () => {
    expect(await getInvoiceSettings(db)).toEqual({ defaultTva: 20, footer: '', paymentTerms: '', catalogue: DEFAULT_CATALOGUE });
    const p = parseInvoiceSettings({ defaultTva: '14', footer: 'Patente : 000', paymentTerms: 'À 30 jours', catalogue: 'Cuivre 5/8 3/8 | m' });
    if (!p.ok) throw new Error();
    const saved = { defaultTva: 14, footer: 'Patente : 000', paymentTerms: 'À 30 jours', catalogue: [{ description: 'Cuivre 5/8 3/8', unit: 'm' }] };
    expect(await saveInvoiceSettings(db, p.value)).toEqual(saved);
    expect(await getInvoiceSettings(db)).toEqual(saved);
    // A long list is stored under its own key (company settings hold 10,000 characters each).
    const long = parseInvoiceSettings({ defaultTva: '20', catalogue: Array.from({ length: 150 }, (_, i) => `Article numéro ${i} assez long pour remplir | u`).join('\n') });
    if (!long.ok) throw new Error(JSON.stringify(long.errors));
    expect((await saveInvoiceSettings(db, long.value)).catalogue).toHaveLength(150);
  });

  it('starts an invoice from a quote request', async () => {
    await db.prepare("INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (5, 'Samira B.', '+212612345678', 'Rabat', 'Installation', 'Deux splits')").run();
    expect(await quoteForInvoice(db, 5)).toEqual({ id: 5, clientName: 'Samira B.', clientPhone: '+212612345678', clientAddress: 'Rabat', subject: 'Installation' });
    expect(await quoteForInvoice(db, 6)).toBeNull();
  });

  it('adds the client of each invoice once (same phone or name) and can delete the card only', async () => {
    const a = await createInvoice(db, valid());
    const b = await createInvoice(db, valid({ clientName: 'HÔTEL ATLAS ', clientPhone: '' }));
    const c = await createInvoice(db, valid({ clientName: 'Karim', clientPhone: '06 61 00 00 00', clientEmail: '', clientIce: '' }));
    expect(a.clientId).not.toBeNull();
    expect(b.clientId).toBe(a.clientId);
    let clients = await listClients(db);
    expect(clients.map((x) => [x.name, x.invoiceCount])).toEqual([['Hôtel Atlas', 2], ['Karim', 1]]);
    expect(clients[0]!.invoicedTtc).toBe(2 * 1300950);
    // Same phone written differently → same client; an empty field is completed, a typed one kept.
    await updateClient(db, c.clientId!, { name: 'Karim Alaoui', phone: '06 61 00 00 00', address: '', email: '', ice: '', notes: 'Villa' });
    const d = await createInvoice(db, valid({ clientName: 'K. Alaoui', clientPhone: '+212 661 000000', clientAddress: 'Tanger', clientEmail: '', clientIce: '' }));
    expect(d.clientId).toBe(c.clientId);
    const karim = await getClient(db, c.clientId!);
    expect([karim!.name, karim!.address, karim!.notes, karim!.invoiceCount]).toEqual(['Karim Alaoui', 'Tanger', 'Villa', 2]);
    // Deleting the card keeps the invoices.
    await deleteClient(db, c.clientId!);
    expect((await getInvoice(db, d.id))!.clientName).toBe('K. Alaoui');
    expect((await getInvoice(db, d.id))!.clientId).toBeNull();
    clients = await listClients(db);
    expect(clients).toHaveLength(1);
    await expect(deleteClient(db, 999)).rejects.toMatchObject({ status: 404 });
    expect(parseClientInput({ name: ' ', email: 'x', ice: '12' })).toEqual({ ok: false, errors: { name: 'Indiquez le nom du client.', email: 'Adresse e-mail non valide.', ice: 'L’ICE compte 15 chiffres.' } });
    expect(phoneKey('+212 6 61-00 00 00')).toBe(phoneKey('0661000000'));
  });

  it('an invoice made from a quote request closes the request', async () => {
    await db.prepare("INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (7, 'Samira B.', '+212612345678', 'Rabat', 'Installation', 'Deux splits')").run();
    await createInvoice(db, valid({ quoteId: 7 }));
    expect((await db.prepare('SELECT status FROM quote_requests WHERE id = 7').first<{ status: string }>())!.status).toBe('done');
  });

  it('is in the backups, the restore list and the admin log', () => {
    expect(BACKUP_TABLES).toContain('clients');
    expect(RESTORE_TABLES).toContain('clients');
    expect(describeAdminAction('DELETE', '/api/admin/clients/4')).toMatch(/^Client supprimé/);
    expect(BACKUP_TABLES).toContain('invoices');
    expect(RESTORE_TABLES).toContain('invoices');
    expect(describeAdminAction('POST', '/api/admin/invoices')).toBe('Facture créée');
    expect(describeAdminAction('DELETE', '/api/admin/invoices/3')).toMatch(/^Facture supprimée/);
  });
});

describe('devis (estimates)', () => {
  let db: Db;
  beforeEach(() => {
    db = testDb().d1;
  });

  it('has its own numbers D-<year>-NNN, a validity date and its statuses', async () => {
    const a = await createDoc(db, 'estimate', valid({ validUntil: '2027-01-10' }));
    const b = await createDoc(db, 'estimate', valid());
    expect([a.number, b.number]).toEqual(['D-2026-001', 'D-2026-002']);
    expect(a.number).toBe(docNumber('estimate', a.year, a.seq));
    expect(a.validUntil).toBe('2027-01-10');
    expect(a.status).toBe('pending');
    expect((await createInvoice(db, valid())).number).toBe('F-2026-001'); // invoices keep their own series
    expect((await setDocStatus(db, 'estimate', a.id, 'refused')).status).toBe('refused');
    await expect(setDocStatus(db, 'estimate', a.id, 'paid')).rejects.toMatchObject({ status: 400 });
    const u = await updateDoc(db, 'estimate', a.id, valid({ validUntil: '2027-02-01', tvaRate: '0' }));
    expect([u.number, u.validUntil, u.totalTtc]).toEqual(['D-2026-001', '2027-02-01', u.totalHt]);
    expect((await listDocs(db, 'estimate')).map((d) => d.number)).toEqual(['D-2026-002', 'D-2026-001']);
    // Any devis can be deleted (not only the last one).
    await deleteDoc(db, 'estimate', a.id);
    expect(await getDoc(db, 'estimate', a.id)).toBeNull();
    expect(parseInvoiceInput(form({ issueDate: '2026-12-05', validUntil: '2026-12-01' }))).toMatchObject({ ok: false, errors: { validUntil: expect.stringMatching(/suivre/) } });
  });

  it('request → devis → facture: statuses and links follow', async () => {
    await db.prepare("INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (8, 'Ayoub', '0638928839', 'Tanger', 'Maintenance', 'Entretien de 3 splits')").run();
    const start = await newDocStart(db, 'estimate', new URLSearchParams('devis=8'));
    expect([start.draft.clientName, start.draft.clientAddress, start.draft.quoteId, start.draft.validUntil > start.draft.issueDate]).toEqual(['Ayoub', 'Tanger', 8, true]);
    const e = await createDoc(db, 'estimate', valid({ quoteId: 8 }));
    const status = async () => (await db.prepare('SELECT status FROM quote_requests WHERE id = 8').first<{ status: string }>())!.status;
    expect(await status()).toBe('contacted');
    const fromDevis = await newDocStart(db, 'invoice', new URLSearchParams(`devis-doc=${e.id}`));
    expect([fromDevis.draft.estimateId, fromDevis.draft.quoteId, fromDevis.draft.lines.length]).toEqual([e.id, 8, 3]);
    const inv = await createInvoice(db, valid({ estimateId: e.id }));
    expect([inv.estimateId, inv.quoteId]).toEqual([e.id, 8]);
    const after = (await getDoc(db, 'estimate', e.id))!;
    expect([after.status, after.invoiceId]).toEqual(['accepted', inv.id]);
    expect(await status()).toBe('done');
    expect(inv.clientId).toBe(after.clientId); // same client card
  });

  it('is in the backups, the restore list and the admin log', () => {
    expect(BACKUP_TABLES).toContain('estimates');
    expect(RESTORE_TABLES).toContain('estimates');
    expect(describeAdminAction('POST', '/api/admin/estimates')).toBe('Devis créé');
  });
});

describe('PDF for WhatsApp', () => {
  it('writes a valid PDF with one A4 page per image', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = jpegsToPdf([{ jpeg, width: 10, height: 14 }, { jpeg, width: 10, height: 14 }], 'Devis D-2026-001');
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.match(/\/Type \/Page /g)).toHaveLength(2);
    // The xref offsets point at the objects.
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const first = Number(/0000000000 65535 f \n(\d{10})/.exec(text)![1]);
    expect(text.slice(first, first + 7)).toBe('1 0 obj');
  });

  it('cuts pages between two rows', () => {
    expect(pageCuts(500, 1000, [])).toEqual([0]);
    expect(pageCuts(2500, 1000, [400, 950, 1020, 1820, 1900, 2100], 900)).toEqual([0, 950, 1820]);
  });

  it('turns a Moroccan number into a wa.me number', () => {
    expect(waNumber('06 38 92 88 39')).toBe('212638928839');
    expect(waNumber('+212 6 38 92 88 39')).toBe('212638928839');
    expect(waNumber('00212638928839')).toBe('212638928839');
    expect(waNumber('')).toBe('');
  });
});

describe('website request → client, devis sent on WhatsApp', () => {
  let db: Db;
  beforeEach(() => {
    db = testDb().d1;
  });
  const status = async (id: number) => (await db.prepare('SELECT status FROM quote_requests WHERE id = ?1').bind(id).first<{ status: string }>())!.status;
  const clients = async () => (await db.prepare('SELECT name, phone, address FROM clients ORDER BY id').all<{ name: string; phone: string; address: string }>()).results;

  it('the visitor becomes a client when the request is contacted or done (once)', async () => {
    await db.prepare("INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (5, 'Karim Bennani', '0661223344', 'Meknès', 'Maintenance', 'Entretien de deux splits')").run();
    await updateQuote(db, 5, { status: 'archived' });
    expect(await clients()).toEqual([]);
    await updateQuote(db, 5, { status: 'contacted' });
    await updateQuote(db, 5, { status: 'done' });
    expect(await clients()).toEqual([{ name: 'Karim Bennani', phone: '0661223344', address: 'Meknès' }]);
    // Same phone written differently: same client card.
    await createInvoice(db, valid({ clientName: 'KARIM BENNANI', clientPhone: '+212 661 22 33 44', quoteId: 5 }));
    expect(await clients()).toHaveLength(1);
  });

  it('sending the devis on WhatsApp closes its request', async () => {
    await db.prepare("INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (6, 'Riad Zitoun', '0638928839', 'Fès', 'Installation', 'Trois splits pour les chambres')").run();
    const e = await createDoc(db, 'estimate', valid({ clientName: 'Riad Zitoun', clientPhone: '0638928839', quoteId: 6 }));
    expect(await status(6)).toBe('contacted');
    expect((await clients()).map((c) => c.name)).toEqual(['Riad Zitoun']);
    expect(await markEstimateSent(db, e.id)).toEqual({ requestDone: true });
    expect(await status(6)).toBe('done');
    expect(await markEstimateSent(db, e.id)).toEqual({ requestDone: false }); // already done
    await updateQuote(db, 6, { status: 'archived' });
    await markEstimateSent(db, e.id);
    expect(await status(6)).toBe('archived'); // an archived request is left alone
    const alone = await createDoc(db, 'estimate', valid());
    expect(await markEstimateSent(db, alone.id)).toEqual({ requestDone: false });
    await expect(markEstimateSent(db, 999)).rejects.toMatchObject({ status: 404 });
    expect(describeAdminAction('POST', `/api/admin/estimates/${e.id}/sent`)).toMatch(/WhatsApp/);
  });
});
