/**
 * Languages: French (default), Arabic (RTL), English.
 * URLs are always prefixed: /fr, /ar, /en.
 */
export const LOCALES = ['fr', 'ar', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'fr';

export const LOCALE_META: Record<Locale, { label: string; short: string; dir: 'ltr' | 'rtl'; hreflang: string; ogLocale: string }> = {
  fr: { label: 'Français', short: 'FR', dir: 'ltr', hreflang: 'fr-MA', ogLocale: 'fr_MA' },
  ar: { label: 'العربية', short: 'ع', dir: 'rtl', hreflang: 'ar-MA', ogLocale: 'ar_MA' },
  en: { label: 'English', short: 'EN', dir: 'ltr', hreflang: 'en', ogLocale: 'en_US' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Route keys → localized path segments. The language switcher uses the key
 * to link to the *same* page in another language.
 */
export const ROUTES = {
  home: { fr: '', ar: '', en: '' },
  about: { fr: 'a-propos', ar: 'about', en: 'about' },
  services: { fr: 'services', ar: 'services', en: 'services' },
  projects: { fr: 'realisations', ar: 'projects', en: 'projects' },
  reviews: { fr: 'avis', ar: 'reviews', en: 'reviews' },
  faq: { fr: 'faq', ar: 'faq', en: 'faq' },
  contact: { fr: 'contact', ar: 'contact', en: 'contact' },
  privacy: { fr: 'confidentialite', ar: 'privacy', en: 'privacy' },
} as const satisfies Record<string, Record<Locale, string>>;

export type RouteKey = keyof typeof ROUTES;

/** Build a localized URL path, e.g. path('fr','projects') → '/fr/realisations/'. */
export function path(locale: Locale, route: RouteKey, ...rest: string[]): string {
  const segments = [locale, ROUTES[route][locale], ...rest].filter(Boolean);
  return `/${segments.join('/')}/`;
}

/** The URL of the *same* page in each language (language switcher, hreflang). */
export type Alternates = Record<Locale, string>;

/** Alternates for a route; `rest` gives the extra segments per locale (e.g. a localized slug). */
export function routeAlternates(route: RouteKey, rest?: (locale: Locale) => string[]): Alternates {
  return Object.fromEntries(LOCALES.map((l) => [l, path(l, route, ...(rest ? rest(l) : []))])) as Alternates;
}
