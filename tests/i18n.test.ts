/** Routing, language detection and content parity across FR / AR / EN. */
import { describe, expect, it } from 'vitest';
import { LOCALES, ROUTES, path, routeAlternates } from '@/i18n/config';
import { negotiateLocale } from '@/lib/negotiate';
import { SERVICES, SYSTEMS } from '@/content/services';
import { FAQ } from '@/content/faq';
import { getCopy } from '@/content/pages';

describe('path()', () => {
  it('builds prefixed, localized URLs with a trailing slash', () => {
    expect(path('fr', 'home')).toBe('/fr/');
    expect(path('fr', 'projects')).toBe('/fr/realisations/');
    expect(path('ar', 'projects', 'x')).toBe('/ar/projects/x/');
    expect(path('en', 'privacy')).toBe('/en/privacy/');
  });

  it('gives every route a segment in every language', () => {
    for (const r of Object.values(ROUTES)) for (const l of LOCALES) expect(typeof r[l]).toBe('string');
  });

  it('maps a service page to the same service in each language', () => {
    const s = SERVICES[0]!;
    expect(routeAlternates('services', (l) => [s.slug[l]])).toEqual({
      fr: '/fr/services/installation-climatisation/',
      ar: '/ar/services/air-conditioning-installation/',
      en: '/en/services/air-conditioning-installation/',
    });
  });
});

describe('negotiateLocale()', () => {
  it.each([
    [null, 'fr'],
    ['', 'fr'],
    ['ar-MA,ar;q=0.9,fr;q=0.8', 'ar'],
    ['en-US,en;q=0.9', 'en'],
    ['de-DE,de;q=0.9,en;q=0.5', 'en'],
    ['es-ES', 'fr'],
    ['fr;q=0.2, ar;q=0.8', 'ar'],
    ['ar;q=0, en', 'en'],
  ])('%s → %s', (header, expected) => {
    expect(negotiateLocale(header)).toBe(expected);
  });
});

describe('content parity', () => {
  it('services: unique, URL-safe slugs and full translations', () => {
    for (const l of LOCALES) {
      const slugs = SERVICES.map((s) => s.slug[l]);
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9-]+$/);
    }
    for (const s of SERVICES) {
      for (const l of LOCALES) {
        expect(s.title[l].length).toBeGreaterThan(0);
        expect(s.intro[l].length).toBe(s.intro.fr.length);
        expect(s.included[l].length).toBe(s.included.fr.length);
        if (s.extra) expect(s.extra.items[l].length).toBe(s.extra.items.fr.length);
      }
    }
    for (const sys of Object.values(SYSTEMS)) for (const l of LOCALES) expect(sys.text[l].length).toBeGreaterThan(0);
  });

  it('FAQ has the same questions in every language', () => {
    for (const l of LOCALES) expect(FAQ[l].length).toBe(FAQ.fr.length);
  });

  it('page copy has the same shape in every language', () => {
    const shape = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
    for (const l of LOCALES) expect(shape(getCopy(l))).toEqual(shape(getCopy('fr')));
  });
});
