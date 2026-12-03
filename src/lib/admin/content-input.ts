/**
 * Validation of the Services and FAQ admin forms (browser and API). Pure.
 * French is required; Arabic and English are optional (the site shows the
 * French text until they are filled). Messages are ready to display.
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';
import { SERVICE_ICONS, type ServiceIconName } from '@/content/services';

export type Lang = 'fr' | 'ar' | 'en';
export const LANGS: readonly Lang[] = ['fr', 'ar', 'en'];
export type Tri = Record<Lang, string>;

export const SERVICE_LIMITS = { titleMin: 3, title: 120, summaryMin: 10, summary: 400, bodyMin: 20, body: 8000, included: 3000, includedItem: 200, includedItems: 15 } as const;
/** Request size limits of the admin APIs (3 languages; Arabic: 2 bytes per character). */
export const SERVICE_JSON_MAX = 128 * 1024;
export const FAQ_JSON_MAX = 64 * 1024;

export const FAQ_LIMITS = { questionMin: 5, question: 300, answerMin: 10, answer: 3000 } as const;

export interface ServiceInput {
  icon: ServiceIconName;
  title: Tri;
  summary: Tri;
  /** Introduction: paragraphs separated by an empty line. */
  body: Tri;
  /** "What is included": one item per line. */
  included: Tri;
}

export interface FaqInput {
  question: Tri;
  answer: Tri;
}

/** Field errors, keyed like "title.fr" or "icon". */
export type ContentErrors = Record<string, string>;
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: ContentErrors };

function tri(r: Record<string, unknown>, field: string, clean: (v: unknown) => string): Tri {
  const o = r[field] && typeof r[field] === 'object' ? (r[field] as Record<string, unknown>) : {};
  return { fr: clean(o['fr']), ar: clean(o['ar']), en: clean(o['en']) };
}

const LANG_NAME: Record<Lang, string> = { fr: 'français', ar: 'arabe', en: 'anglais' };

function checkTri(errors: ContentErrors, field: string, v: Tri, label: string, min: number, max: number) {
  if (!v.fr) errors[`${field}.fr`] = `${label} en français est obligatoire.`;
  else if (v.fr.length < min) errors[`${field}.fr`] = `${min} caractères minimum.`;
  for (const l of LANGS) if (v[l].length > max) errors[`${field}.${l}`] = `${max} caractères maximum (${LANG_NAME[l]}).`;
}

/** Normalises the list: one item per line, no bullets, no empty lines. */
export function cleanList(v: unknown): string {
  return cleanText(v)
    .split('\n')
    .map((l) => l.replace(/^[-•*·–]\s*/, '').trim())
    .filter(Boolean)
    .join('\n');
}

export function parseServiceInput(raw: unknown): Parsed<ServiceInput> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: ContentErrors = {};
  const icon = cleanLine(r['icon']);
  const v: ServiceInput = {
    icon: (SERVICE_ICONS as readonly string[]).includes(icon) ? (icon as ServiceIconName) : 'wrench',
    title: tri(r, 'title', cleanLine),
    summary: tri(r, 'summary', cleanText),
    body: tri(r, 'body', cleanText),
    included: tri(r, 'included', cleanList),
  };
  if (icon && !(SERVICE_ICONS as readonly string[]).includes(icon)) errors['icon'] = 'Icône inconnue.';
  const L = SERVICE_LIMITS;
  checkTri(errors, 'title', v.title, 'Le nom du service', L.titleMin, L.title);
  checkTri(errors, 'summary', v.summary, 'Le résumé', L.summaryMin, L.summary);
  checkTri(errors, 'body', v.body, 'La présentation', L.bodyMin, L.body);
  for (const l of LANGS) {
    const items = v.included[l] ? v.included[l].split('\n') : [];
    if (v.included[l].length > L.included) errors[`included.${l}`] = `${L.included} caractères maximum.`;
    else if (items.length > L.includedItems) errors[`included.${l}`] = `${L.includedItems} lignes maximum.`;
    else if (items.some((i) => i.length > L.includedItem)) errors[`included.${l}`] = `Chaque ligne : ${L.includedItem} caractères maximum.`;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: v };
}

export function parseFaqInput(raw: unknown): Parsed<FaqInput> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: ContentErrors = {};
  const v: FaqInput = { question: tri(r, 'question', cleanLine), answer: tri(r, 'answer', cleanText) };
  checkTri(errors, 'question', v.question, 'La question', FAQ_LIMITS.questionMin, FAQ_LIMITS.question);
  checkTri(errors, 'answer', v.answer, 'La réponse', FAQ_LIMITS.answerMin, FAQ_LIMITS.answer);
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: v };
}

/** Languages still missing a translation (used for the "à traduire" badges). */
export function missingLangs(fields: Tri[]): Lang[] {
  return (['ar', 'en'] as const).filter((l) => fields.some((f) => f.fr && !f[l]));
}
