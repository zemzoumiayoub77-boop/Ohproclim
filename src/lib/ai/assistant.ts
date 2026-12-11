/**
 * Admin AI assistant: prompts and strict reading of the model's answers.
 * Pure module (no Cloudflare APIs), unit-tested.
 *
 * The assistant only prepares DRAFTS that appear in the admin forms; the
 * director reads them and saves himself. It must never invent facts: an
 * invoice draft contains only what the director wrote (no made-up prices,
 * names or phone numbers), translations keep the meaning, and the text
 * clean-up only rewrites what is there. Everything the model returns is
 * validated here before reaching the browser.
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';
import { INVOICE_LIMITS, parseDecimal } from '@/lib/invoices/invoice';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export const AI_LIMITS = {
  /** Characters the director can send in one request. */
  input: 2000,
  /** Fields in one translation request, characters per field. */
  fields: 12,
  fieldChars: 4000,
  /** Total characters in one translation request. */
  translateChars: 6000,
} as const;

export type AiTask = 'invoice' | 'translate' | 'improve';

const RULES =
  'Tu travailles pour O&H PRO CLIM, entreprise marocaine de climatisation, ventilation et pompes à chaleur. ' +
  'Tu prépares des brouillons que l’administrateur relira. N’invente JAMAIS d’information : pas de prix, de nom, de téléphone, de ville, de marque, de date ni de chiffre qui ne figure pas dans le texte fourni.';

// ----------------------------------------------------------------- invoice

export function invoicePrompt(text: string): ChatMessage[] {
  return [
    {
      role: 'system',
      content:
        RULES +
        '\nTâche : transformer la description d’une facture (en français, darija ou arabe) en JSON, sans aucun texte autour. Format exact :\n' +
        '{"clientName":"","clientPhone":"","clientAddress":"","subject":"","lines":[{"part":"fournitures","description":"","quantity":1,"unit":"u","unitPrice":0}]}\n' +
        'Règles :\n' +
        '- "part" vaut "fournitures" pour le matériel et les produits (climatiseurs, tubes, gaz, supports…) et "main_oeuvre" pour le travail (pose, installation, mise en service, entretien, déplacement, réparation…).\n' +
        '- Pour "main_oeuvre" : quantity = 1, unit = "", unitPrice = le montant total de ce travail.\n' +
        '- Pour "fournitures" : quantity et unitPrice (prix pour UNE unité, en dirhams, hors taxe sauf indication). Si seul un total est donné pour plusieurs unités, divise-le.\n' +
        '- Un prix inconnu = 0 (ne devine jamais). Un champ inconnu = "".\n' +
        '- Descriptions courtes et professionnelles, en français.\n' +
        '- Les nombres sont des nombres JSON (point décimal), sans espace ni devise.',
    },
    { role: 'user', content: text },
  ];
}

export interface AiInvoiceLine {
  part: 'fournitures' | 'main_oeuvre';
  description: string;
  quantity: string;
  unit: string;
  /** Dirhams as typed in the form ("4500,00"), '' when unknown. */
  unitPrice: string;
}
export interface AiInvoiceDraft {
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  subject: string;
  lines: AiInvoiceLine[];
}

/** First JSON object of a model answer (models sometimes add ``` fences or words). */
export function extractJson(raw: string): unknown {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

const str = (v: unknown, max: number, multi = false) => {
  const s = multi ? cleanText(v) : cleanLine(v);
  return s.slice(0, max);
};
/** 4500 → "4500,00"; 85.5 → "85,50"; nonsense, 0 or negative → ''. */
function money(v: unknown): string {
  const n = typeof v === 'number' ? v : parseDecimal(typeof v === 'string' ? v : '', 2);
  if (n === null || !Number.isFinite(n) || n <= 0 || n * 100 > INVOICE_LIMITS.unitPriceMax) return '';
  return (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');
}
function qty(v: unknown): string {
  const n = typeof v === 'number' ? v : parseDecimal(typeof v === 'string' ? v : '', 3);
  if (n === null || !Number.isFinite(n) || n <= 0 || n > INVOICE_LIMITS.quantityMax) return '1';
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

/**
 * Model answer → invoice draft, or null if unusable. A number the director
 * did not write is dropped (a price that is not in the text is never kept).
 */
export function readInvoiceDraft(raw: string, sourceText: string): AiInvoiceDraft | null {
  const o = extractJson(raw);
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const L = INVOICE_LIMITS;
  // Digits the director wrote (1 500 / 1.500 / 1500,50 → 1500 / 1500.5).
  const written = new Set(
    [...sourceText.replace(/(\d)[\s  .](?=\d{3}\b)/g, '$1').matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.'))),
  );
  const fromText = (value: string) => {
    if (!value) return '';
    const n = Number(value.replace(',', '.'));
    // Kept if written, or a unit price obtained by dividing a written total (checked by the caller with quantity).
    return written.has(n) ? value : '';
  };
  const lines: AiInvoiceLine[] = [];
  for (const x of Array.isArray(r['lines']) ? r['lines'].slice(0, L.lines) : []) {
    if (!x || typeof x !== 'object') continue;
    const l = x as Record<string, unknown>;
    const part = l['part'] === 'main_oeuvre' ? 'main_oeuvre' : 'fournitures';
    const description = str(l['description'], L.description, true);
    if (!description) continue;
    const quantity = part === 'main_oeuvre' ? '1' : qty(l['quantity']);
    let unitPrice = money(l['unitPrice']);
    if (unitPrice && !fromText(unitPrice)) {
      // Allowed: unit price × quantity equals a written total.
      const total = Math.round(Number(unitPrice.replace(',', '.')) * Number(quantity.replace(',', '.')) * 100) / 100;
      if (!written.has(total)) unitPrice = '';
    }
    lines.push({ part, description, quantity, unit: part === 'main_oeuvre' ? '' : str(l['unit'], L.unit), unitPrice });
  }
  const phone = str(r['clientPhone'], L.clientPhone);
  const digits = (s: string) => s.replace(/\D/g, '');
  return {
    clientName: str(r['clientName'], L.clientName),
    // A phone number must appear in the director's text.
    clientPhone: phone && digits(sourceText).includes(digits(phone).replace(/^212/, '').replace(/^0/, '')) ? phone : '',
    clientAddress: str(r['clientAddress'], L.clientAddress, true),
    subject: str(r['subject'], L.subject),
    lines,
  };
}

// --------------------------------------------------------------- translate

const LANG_NAME = { ar: 'arabe standard moderne (pas de darija), écriture arabe', en: 'anglais britannique' } as const;

export function translatePrompt(fields: Record<string, string>, lang: 'ar' | 'en'): ChatMessage[] {
  return [
    {
      role: 'system',
      content:
        RULES +
        `\nTâche : traduire du français vers l’${LANG_NAME[lang]} les textes du site web. Garde le sens exact, le ton professionnel, les retours à la ligne, les listes et les noms propres (O&H PRO CLIM, noms de villes, marques). N’ajoute rien. ` +
        'Réponds uniquement en JSON avec exactement les mêmes clés : {"clé":"traduction"}.',
    },
    { role: 'user', content: JSON.stringify(fields) },
  ];
}

export function parseTranslateInput(raw: unknown): { ok: true; fields: Record<string, string>; lang: 'ar' | 'en' } | { ok: false; error: string } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const lang = r['lang'];
  if (lang !== 'ar' && lang !== 'en') return { ok: false, error: 'Langue inconnue.' };
  const f = r['fields'] && typeof r['fields'] === 'object' ? (r['fields'] as Record<string, unknown>) : {};
  const fields: Record<string, string> = {};
  let total = 0;
  for (const [k, v] of Object.entries(f).slice(0, AI_LIMITS.fields)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(k)) continue;
    const t = cleanText(v);
    if (!t) continue;
    if (t.length > AI_LIMITS.fieldChars) return { ok: false, error: 'Texte trop long pour l’assistant.' };
    total += t.length;
    fields[k] = t;
  }
  if (!Object.keys(fields).length) return { ok: false, error: 'Écrivez d’abord le texte en français.' };
  if (total > AI_LIMITS.translateChars) return { ok: false, error: 'Texte trop long pour l’assistant : traduisez en deux fois.' };
  return { ok: true, fields, lang };
}

const ARABIC = /[؀-ۿ]/;

/** Translations for the requested keys only, checked for the right script. */
export function readTranslation(raw: string, fields: Record<string, string>, lang: 'ar' | 'en'): Record<string, string> | null {
  const o = extractJson(raw);
  if (!o || typeof o !== 'object') return null;
  const out: Record<string, string> = {};
  for (const k of Object.keys(fields)) {
    const v = cleanText((o as Record<string, unknown>)[k]).slice(0, AI_LIMITS.fieldChars);
    if (!v) continue;
    if (lang === 'ar' && !ARABIC.test(v)) continue;
    if (lang === 'en' && ARABIC.test(v)) continue;
    out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

// ----------------------------------------------------------------- improve

export function improvePrompt(text: string): ChatMessage[] {
  return [
    {
      role: 'system',
      content:
        RULES +
        '\nTâche : réécrire en bon français, clair et professionnel, le texte de l’administrateur pour le site web (il peut être écrit en darija, en arabe, en abrégé ou avec des fautes). ' +
        'Garde exactement les mêmes informations, sans rien ajouter (pas de promesse, de garantie, de chiffre ou de détail nouveau). Garde les retours à la ligne et les listes. ' +
        'Réponds uniquement avec le texte réécrit, sans guillemets ni commentaire.',
    },
    { role: 'user', content: text },
  ];
}

export function readImproved(raw: string): string | null {
  const t = cleanText(raw.replace(/^```[a-z]*\n?|```$/g, '').replace(/^["«]\s*|\s*["»]$/g, '')).slice(0, AI_LIMITS.fieldChars);
  return t || null;
}

/** Text of a Workers AI answer (classic `response` or OpenAI-style `choices`). */
export function answerText(out: unknown): string {
  if (!out || typeof out !== 'object') return typeof out === 'string' ? out : '';
  const o = out as Record<string, unknown>;
  if (typeof o['response'] === 'string') return o['response'];
  if (o['response'] && typeof o['response'] === 'object') return JSON.stringify(o['response']);
  const c = (o['choices'] as { message?: { content?: unknown } }[] | undefined)?.[0]?.message?.content;
  if (typeof c === 'string') return c;
  if (typeof o['output_text'] === 'string') return o['output_text'];
  return '';
}
