/**
 * Validation of the public review form (shared by the browser and the API).
 * Pure: no runtime imports. Errors are codes, translated by the caller.
 * Limits mirror the CHECK constraints of the `testimonials` table.
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';

export const REVIEW_LIMITS = {
  nameMin: 2,
  nameMax: 60,
  cityMax: 60,
  bodyMin: 10,
  bodyMax: 800,
} as const;

export type ReviewLang = 'fr' | 'ar' | 'en';

export interface ReviewInput {
  name: string;
  city: string | null;
  rating: number;
  body: string;
  lang: ReviewLang;
}

export type ReviewErrorCode = 'required' | 'tooShort' | 'tooLong' | 'invalid' | 'links';
export type ReviewFieldErrors = Partial<Record<'name' | 'city' | 'rating' | 'body', ReviewErrorCode>>;

export type ReviewParse = { ok: true; value: ReviewInput } | { ok: false; errors: ReviewFieldErrors };

/** Web addresses and e-mails: the most common spam payload. */
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|ru|info|xyz|top|shop|site|online)\b|@[a-z0-9-]+\.[a-z]{2,})/i;

export function parseReviewInput(raw: unknown): ReviewParse {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: ReviewFieldErrors = {};

  const name = cleanLine(r['name']);
  const city = cleanLine(r['city']);
  const body = cleanText(r['body']);
  const ratingRaw = r['rating'];
  const rating = typeof ratingRaw === 'number' ? ratingRaw : typeof ratingRaw === 'string' && /^[1-5]$/.test(ratingRaw.trim()) ? Number(ratingRaw) : NaN;
  const langRaw = r['lang'];
  const lang: ReviewLang = langRaw === 'ar' || langRaw === 'en' ? langRaw : 'fr';

  if (!name) errors.name = 'required';
  else if (name.length < REVIEW_LIMITS.nameMin) errors.name = 'tooShort';
  else if (name.length > REVIEW_LIMITS.nameMax) errors.name = 'tooLong';
  else if (LINK.test(name)) errors.name = 'links';

  if (city.length > REVIEW_LIMITS.cityMax) errors.city = 'tooLong';
  else if (city && LINK.test(city)) errors.city = 'links';

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = ratingRaw === undefined || ratingRaw === '' || ratingRaw === null ? 'required' : 'invalid';

  if (!body) errors.body = 'required';
  else if (body.length < REVIEW_LIMITS.bodyMin) errors.body = 'tooShort';
  else if (body.length > REVIEW_LIMITS.bodyMax) errors.body = 'tooLong';
  else if (LINK.test(body)) errors.body = 'links';

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { name, city: city || null, rating, body, lang } };
}
