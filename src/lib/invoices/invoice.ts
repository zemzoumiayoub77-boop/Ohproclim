/**
 * Invoices (factures): validation of the admin form, totals and formatting.
 * Pure module, used by the browser (live totals) and the server (the server
 * always recomputes the totals itself from the lines).
 *
 * Amounts are integers in centimes of dirham, so no rounding drifts.
 * Each line belongs to one of two parts: supplies/equipment ("fournitures")
 * or labour ("main_oeuvre"). Each part has its own subtotal on the invoice.
 * Labour lines carry only a description and an amount (stored as quantity 1,
 * no unit); supplies have quantity × unit price.
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';

export const INVOICE_PARTS = ['fournitures', 'main_oeuvre'] as const;
export type InvoicePart = (typeof INVOICE_PARTS)[number];
export const PART_LABEL: Record<InvoicePart, string> = {
  fournitures: 'Fournitures et matériel',
  main_oeuvre: 'Main-d’œuvre',
};
export type { InvoiceStatus } from '@/lib/invoices/kinds';
import type { InvoiceStatus } from '@/lib/invoices/kinds';
export const INVOICE_STATUSES: readonly InvoiceStatus[] = ['unpaid', 'paid', 'cancelled'];
export const STATUS_LABEL: Record<InvoiceStatus, string> = { unpaid: 'À payer', paid: 'Payée', cancelled: 'Annulée' };

export const INVOICE_LIMITS = {
  lines: 60,
  description: 300,
  unit: 20,
  clientName: 120,
  clientAddress: 300,
  clientPhone: 30,
  clientEmail: 254,
  clientIce: 20,
  subject: 200,
  paymentTerms: 200,
  notes: 1000,
  footer: 1000,
  /** Per line: 9 999 999,99 DH and a quantity of 99 999. */
  unitPriceMax: 999_999_999,
  quantityMax: 99_999,
} as const;
export const INVOICE_JSON_MAX = 64 * 1024;

export interface InvoiceLine {
  part: InvoicePart;
  description: string;
  /** Up to 3 decimals (e.g. 2.5 days, 12.75 m). */
  quantity: number;
  /** e.g. "u", "m", "jour", "h" ('' = none). */
  unit: string;
  /** Centimes of dirham. */
  unitPrice: number;
}

export interface InvoiceInput {
  issueDate: string;
  clientName: string;
  clientAddress: string;
  clientPhone: string;
  clientEmail: string;
  clientIce: string;
  subject: string;
  lines: InvoiceLine[];
  /** Percent, 0–100, up to 2 decimals (e.g. 20, 14, 0). */
  tvaRate: number;
  paymentTerms: string;
  notes: string;
  quoteId: number | null;
  /** Devis only: last day of validity ('' = not printed). */
  validUntil: string;
  /** Invoice only: the devis it was made from. */
  estimateId: number | null;
}

export interface InvoiceTotals {
  parts: Record<InvoicePart, number>;
  ht: number;
  tva: number;
  ttc: number;
}

export type InvoiceErrors = Record<string, string>;
export type InvoiceParse = { ok: true; value: InvoiceInput } | { ok: false; errors: InvoiceErrors };

export const EMAIL = /^[^\s@<>()",;:]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

/** "1 234,5" / "1234.50" / 1234.5 → number, or null. */
export function parseDecimal(v: unknown, decimals: number): number | null {
  let s: string;
  if (typeof v === 'number') s = String(v);
  else if (typeof v === 'string') s = v.replace(/[\s  ]/g, '').replace(',', '.');
  else return null;
  if (!new RegExp(`^\\d{1,12}(\\.\\d{0,${decimals}})?$`).test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "1500,50" → 150050 centimes, or null. */
export function toCentimes(v: unknown): number | null {
  const n = parseDecimal(v, 2);
  return n === null ? null : Math.round(n * 100);
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100;
}

export function lineTotal(l: Pick<InvoiceLine, 'quantity' | 'unitPrice'>): number {
  return Math.round(l.quantity * l.unitPrice);
}

export function computeTotals(lines: readonly InvoiceLine[], tvaRate: number): InvoiceTotals {
  const parts: Record<InvoicePart, number> = { fournitures: 0, main_oeuvre: 0 };
  for (const l of lines) parts[l.part] += lineTotal(l);
  const ht = parts.fournitures + parts.main_oeuvre;
  const tva = Math.round((ht * tvaRate) / 100);
  return { parts, ht, tva, ttc: ht + tva };
}

export function parseInvoiceInput(raw: unknown): InvoiceParse {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const L = INVOICE_LIMITS;
  const errors: InvoiceErrors = {};
  const text = (key: string, max: number, multi = false) => {
    const v = multi ? cleanText(r[key]) : cleanLine(r[key]);
    if (v.length > max) errors[key] = `${max} caractères maximum.`;
    return v;
  };

  const issueDate = cleanLine(r['issueDate']);
  if (!isValidDate(issueDate)) errors['issueDate'] = 'Date non valide.';
  const clientName = text('clientName', L.clientName);
  if (!clientName) errors['clientName'] = 'Indiquez le nom du client.';
  const clientAddress = text('clientAddress', L.clientAddress, true);
  const clientPhone = text('clientPhone', L.clientPhone);
  const clientEmail = text('clientEmail', L.clientEmail).toLowerCase();
  if (clientEmail && !EMAIL.test(clientEmail)) errors['clientEmail'] = 'Adresse e-mail non valide.';
  const clientIce = text('clientIce', L.clientIce).replace(/\s/g, '');
  if (clientIce && !/^\d{15}$/.test(clientIce)) errors['clientIce'] = 'L’ICE compte 15 chiffres.';
  const subject = text('subject', L.subject);
  const paymentTerms = text('paymentTerms', L.paymentTerms);
  const notes = text('notes', L.notes, true);

  const tva = parseDecimal(r['tvaRate'], 2);
  if (tva === null || tva > 100) errors['tvaRate'] = 'Taux de TVA entre 0 et 100 %.';

  const rawLines = Array.isArray(r['lines']) ? r['lines'] : [];
  const lines: InvoiceLine[] = [];
  if (rawLines.length > L.lines) errors['lines'] = `${L.lines} lignes maximum.`;
  rawLines.slice(0, L.lines).forEach((x, i) => {
    const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    const description = cleanText(o['description']);
    const part = INVOICE_PARTS.includes(o['part'] as InvoicePart) ? (o['part'] as InvoicePart) : null;
    // Labour (main-d'œuvre) has no quantity nor unit: one amount per line.
    const labour = part === 'main_oeuvre';
    const unit = labour ? '' : cleanLine(o['unit']);
    const qtyRaw = labour ? 1 : o['quantity'];
    const priceRaw = o['unitPrice'];
    // A line without description nor price is ignored (the form starts with
    // one blank line per part, quantity 1).
    const blankPrice = priceRaw === '' || priceRaw === undefined || priceRaw === null;
    if (!description && blankPrice) return;
    const quantity = parseDecimal(qtyRaw, 3);
    // Prices are typed in dirhams ("1500,50"), stored in centimes.
    const unitPrice = toCentimes(priceRaw);
    const k = `lines.${i}`;
    if (!part) errors[`${k}.part`] = 'Partie inconnue.';
    if (!description) errors[`${k}.description`] = 'Décrivez la ligne.';
    else if (description.length > L.description) errors[`${k}.description`] = `${L.description} caractères maximum.`;
    if (unit.length > L.unit) errors[`${k}.unit`] = `${L.unit} caractères maximum.`;
    if (quantity === null || quantity <= 0 || quantity > L.quantityMax) errors[`${k}.quantity`] = 'Quantité non valide.';
    if (unitPrice === null || unitPrice > L.unitPriceMax) errors[`${k}.unitPrice`] = labour ? 'Montant non valide.' : 'Prix non valide.';
    if (part && description && quantity !== null && unitPrice !== null) lines.push({ part, description, quantity, unit, unitPrice });
  });
  if (!rawLines.length || (!lines.length && !Object.keys(errors).some((e) => e.startsWith('lines.')))) errors['lines'] = 'Ajoutez au moins une ligne.';

  const id = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x > 0 ? x : null);
  const quoteId = id(r['quoteId']);
  const estimateId = id(r['estimateId']);
  const validUntil = cleanLine(r['validUntil']);
  if (validUntil && !isValidDate(validUntil)) errors['validUntil'] = 'Date non valide.';
  else if (validUntil && isValidDate(issueDate) && validUntil < issueDate) errors['validUntil'] = 'La date de validité doit suivre la date du devis.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { issueDate, clientName, clientAddress, clientPhone, clientEmail, clientIce, subject, lines, tvaRate: tva!, paymentTerms, notes, quoteId, validUntil, estimateId },
  };
}

// ------------------------------------------------------------------ settings

/** An article of the supplies list ("Choisir un article" in the invoice editor). No price. */
export interface CatalogueItem {
  description: string;
  unit: string;
}

export const CATALOGUE_MAX = 300;
/** Stored as text in company_settings (values are limited to 10,000 characters). */
export const CATALOGUE_TEXT_MAX = 9000;

/**
 * Starting list of supplies, editable in Factures › Réglages. Names and units
 * only (prices are always typed on the invoice).
 */
export const DEFAULT_CATALOGUE: CatalogueItem[] = [
  ...[9000, 12000, 18000, 24000].map((b) => ({ description: `Climatiseur split murale puissance ${b}btu`, unit: 'u' })),
  ...[24000, 36000, 48000, 60000].map((b) => ({ description: `Climatiseur gainable puissance ${b}btu`, unit: 'u' })),
  ...[24000, 36000, 48000].map((b) => ({ description: `Climatiseur cassette puissance ${b}btu`, unit: 'u' })),
  ...['1/4 3/8', '1/4 1/2', '5/8 3/8', '3/4 3/8'].map((d) => ({ description: `Cuivre ${d}`, unit: 'm' })),
  { description: 'Gaine rectangulaire', unit: 'm²' },
  { description: 'Gaine flexible isolée', unit: 'm' },
  { description: 'Gaine spiralée', unit: 'm' },
  { description: 'Plénum', unit: 'u' },
  { description: 'Bouche de soufflage', unit: 'u' },
  { description: 'Grille de reprise', unit: 'u' },
  { description: 'Isolant (manchon)', unit: 'm' },
  { description: 'Tube d’évacuation des condensats', unit: 'm' },
  { description: 'Câble électrique', unit: 'm' },
  { description: 'Goulotte', unit: 'm' },
  { description: 'Support mural', unit: 'u' },
  { description: 'Thermostat', unit: 'u' },
  { description: 'Gaz réfrigérant R32', unit: 'kg' },
  { description: 'Gaz réfrigérant R410A', unit: 'kg' },
];

/** "Cuivre 5/8 3/8 | m" lines ⇄ items. */
export function catalogueToText(items: readonly CatalogueItem[]): string {
  return items.map((i) => (i.unit ? `${i.description} | ${i.unit}` : i.description)).join('\n');
}
export function catalogueFromText(text: string): CatalogueItem[] {
  return text
    .split('\n')
    .map((line) => {
      const at = line.lastIndexOf('|');
      return at >= 0 ? { description: cleanLine(line.slice(0, at)), unit: cleanLine(line.slice(at + 1)) } : { description: cleanLine(line), unit: '' };
    })
    .filter((i) => i.description);
}

export interface InvoiceSettings {
  /** Default VAT rate for a new invoice (percent). */
  defaultTva: number;
  /** Text printed at the bottom of every invoice (patente, CNSS…; the RIB is not printed, owner's choice). '' = none. */
  footer: string;
  /** Default payment terms for a new invoice. */
  paymentTerms: string;
  /** Supplies list of the invoice editor. */
  catalogue: CatalogueItem[];
}
export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = { defaultTva: 20, footer: '', paymentTerms: '', catalogue: DEFAULT_CATALOGUE };

/** `catalogue` may be the text of the settings form or a list; absent = the starting list. */
export function parseInvoiceSettings(raw: unknown): { ok: true; value: InvoiceSettings } | { ok: false; errors: InvoiceErrors } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: InvoiceErrors = {};
  const tva = parseDecimal(r['defaultTva'], 2);
  if (tva === null || tva > 100) errors['defaultTva'] = 'Taux de TVA entre 0 et 100 %.';
  const footer = cleanText(r['footer']);
  if (footer.length > INVOICE_LIMITS.footer) errors['footer'] = `${INVOICE_LIMITS.footer} caractères maximum.`;
  const paymentTerms = cleanLine(r['paymentTerms']);
  if (paymentTerms.length > INVOICE_LIMITS.paymentTerms) errors['paymentTerms'] = `${INVOICE_LIMITS.paymentTerms} caractères maximum.`;
  const c = r['catalogue'];
  let catalogue: CatalogueItem[] = DEFAULT_CATALOGUE;
  if (typeof c === 'string') catalogue = catalogueFromText(c);
  else if (Array.isArray(c))
    catalogue = c
      .filter((i): i is Record<string, unknown> => Boolean(i) && typeof i === 'object')
      .map((i) => ({ description: cleanLine(i['description']), unit: cleanLine(i['unit']) }))
      .filter((i) => i.description);
  if (catalogue.length > CATALOGUE_MAX) errors['catalogue'] = `${CATALOGUE_MAX} articles maximum.`;
  else if (catalogueToText(catalogue).length > CATALOGUE_TEXT_MAX) errors['catalogue'] = `Liste trop longue (${CATALOGUE_TEXT_MAX} caractères maximum).`;
  else {
    const long = catalogue.findIndex((i) => i.description.length > INVOICE_LIMITS.description || i.unit.length > INVOICE_LIMITS.unit);
    if (long >= 0) errors['catalogue'] = `Ligne ${long + 1} : désignation de ${INVOICE_LIMITS.description} caractères et unité de ${INVOICE_LIMITS.unit} caractères au maximum.`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { defaultTva: tva!, footer, paymentTerms, catalogue } };
}

/** Settings as stored: `v` (key "invoice"), `catalogueText` (key "invoice_catalogue", null = never saved). */
export function settingsFromStored(v: unknown, catalogueText: string | null = null): InvoiceSettings {
  const base = v && typeof v === 'object' ? { ...(v as Record<string, unknown>) } : {};
  delete base['catalogue'];
  const p = parseInvoiceSettings(catalogueText === null ? base : { ...base, catalogue: catalogueText });
  if (p.ok) return p.value;
  const fallback = parseInvoiceSettings(base);
  return fallback.ok ? fallback.value : { ...DEFAULT_INVOICE_SETTINGS };
}

// ---------------------------------------------------------------- formatting

export function invoiceNumber(year: number, seq: number): string {
  return `F-${year}-${String(seq).padStart(3, '0')}`;
}

/** 123456 → "1 234,56 DH" (French grouping, narrow no-break spaces). */
export function formatMad(centimes: number): string {
  const neg = centimes < 0;
  const c = Math.abs(centimes);
  const int = Math.floor(c / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg ? '−' : ''}${int},${String(c % 100).padStart(2, '0')} DH`;
}

/** 2.5 → "2,5"; 3 → "3". */
export function formatQuantity(q: number): string {
  return String(Math.round(q * 1000) / 1000).replace('.', ',');
}

/** 150050 → "1500,50" (for the form fields). */
export function centimesToInput(c: number): string {
  return `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;
}

/** "2026-12-05" → "5 décembre 2026". */
export function formatInvoiceDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const TENS = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

function below100(n: number): string {
  if (n <= 16) return UNITS[n]!;
  if (n < 20) return `dix-${UNITS[n - 10]}`;
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7 || t === 9) {
    const base = t === 7 ? 'soixante' : 'quatre-vingt';
    const rest = n - (t === 7 ? 60 : 80);
    if (t === 7 && rest === 11) return 'soixante et onze';
    return `${base}-${below100(rest)}`;
  }
  if (t === 8) return u === 0 ? 'quatre-vingts' : `quatre-vingt-${UNITS[u]}`;
  if (u === 0) return TENS[t]!;
  if (u === 1) return `${TENS[t]} et un`;
  return `${TENS[t]}-${UNITS[u]}`;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h === 0) return below100(r);
  const head = h === 1 ? 'cent' : `${UNITS[h]} cent${r === 0 ? 's' : ''}`;
  return r === 0 ? head : `${head} ${below100(r)}`;
}

/** Whole number in French words (traditional spelling), up to 999 999 999 999. */
export function numberToFrenchWords(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new Error('entier positif attendu');
  if (n === 0) return 'zéro';
  const parts: string[] = [];
  const billions = Math.floor(n / 1e9);
  const millions = Math.floor((n % 1e9) / 1e6);
  const thousands = Math.floor((n % 1e6) / 1e3);
  const rest = n % 1e3;
  const plain = (x: number) => below1000(x).replace(/cents$/, 'cent').replace(/vingts$/, 'vingt');
  if (billions) parts.push(`${below1000(billions)} milliard${billions > 1 ? 's' : ''}`);
  if (millions) parts.push(`${below1000(millions)} million${millions > 1 ? 's' : ''}`);
  // "mille" is invariable, and "cent"/"vingt" lose their s before it.
  if (thousands) parts.push(thousands === 1 ? 'mille' : `${plain(thousands)} mille`);
  if (rest) parts.push(below1000(rest));
  return parts.join(' ');
}

/** 123456 → "mille deux cent trente-quatre dirhams et cinquante-six centimes". */
export function amountInWords(centimes: number): string {
  const dh = Math.floor(centimes / 100);
  const c = centimes % 100;
  const main = `${numberToFrenchWords(dh)} dirham${dh > 1 ? 's' : ''}`;
  return c ? `${main} et ${numberToFrenchWords(c)} centime${c > 1 ? 's' : ''}` : main;
}
