/**
 * Search engines (Phase 11): sitemap, robots.txt, old-site redirects and
 * structured data (JSON-LD).
 *
 * Structured data is built ONLY from the company details the director has
 * entered (Admin → Entreprise). Empty fields (address, legal IDs) are left
 * out, and nothing is added that the site does not state (no founding date,
 * no rating, no opening hours in machine format, no list of cities served).
 */
import type { CompanyInfo } from '@/lib/company';
import { DEFAULT_LOCALE, LOCALES, LOCALE_META, type Alternates, type Locale } from '@/i18n/config';

/* ----------------------------------------------------------------- sitemap */

export interface SitemapEntry {
  /** The same page in each language (root-relative paths). */
  alternates: Alternates;
  /** Last change, ISO date or timestamp (from D1 `updated_at`). */
  lastmod?: string | null;
}

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** One <url> per language, each listing every language version (hreflang), as Google recommends. */
export function sitemapXml(origin: string, entries: SitemapEntry[]): string {
  const abs = (p: string) => xmlEscape(new URL(p, origin).href);
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'];
  for (const e of entries) {
    const links = [
      ...LOCALES.map((l) => `    <xhtml:link rel="alternate" hreflang="${LOCALE_META[l].hreflang}" href="${abs(e.alternates[l])}"/>`),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(e.alternates[DEFAULT_LOCALE])}"/>`,
    ];
    const lastmod = e.lastmod && /^\d{4}-\d{2}-\d{2}/.test(e.lastmod) ? `    <lastmod>${e.lastmod.slice(0, 10)}</lastmod>` : null;
    for (const l of LOCALES) {
      out.push('  <url>', `    <loc>${abs(e.alternates[l])}</loc>`, ...(lastmod ? [lastmod] : []), ...links, '  </url>');
    }
  }
  out.push('</urlset>', '');
  return out.join('\n');
}

/* ------------------------------------------------------------------ robots */

/**
 * On the real domain: everything public may be crawled except the admin and
 * the APIs. On any other host (local test, a preview address): nothing, so a
 * copy of the site is never indexed.
 */
export function robotsTxt(host: string, siteUrl: string): string {
  const canonical = URL.parse(siteUrl);
  if (!canonical || host !== canonical.host) return 'User-agent: *\nDisallow: /\n';
  return ['User-agent: *', 'Disallow: /admin', 'Disallow: /api/', '', `Sitemap: ${new URL('/sitemap.xml', canonical).href}`, ''].join('\n');
}

/* --------------------------------------------------------- old-site links */

/**
 * Addresses of the old one-page site (GitHub Pages) that may still be linked
 * or indexed. Permanent redirects keep their search ranking.
 * The old /admin/ page is now the new (protected) administration: no redirect.
 */
export function legacyRedirect(pathname: string): string | null {
  if (pathname === '/index.html') return '/fr/';
  if (/^\/realisations\/[^/]+\.(jpe?g|png|webp)$/i.test(pathname)) return '/fr/realisations/';
  if (/^\/types\/[^/]+\.(jpe?g|png|webp)$/i.test(pathname)) return '/fr/services/';
  if (pathname === '/logo.jpeg') return '/icon-512.png';
  return null;
}

/**
 * ohproclim.com → https://www.ohproclim.com (same path), decision D6.
 * Also v2.ohproclim.com, the test address used before the switch (retired
 * 2026-12-04 at the owner's request): it now leads to the real site.
 */
export function canonicalHostRedirect(url: URL, siteUrl: string): string | null {
  const canonical = URL.parse(siteUrl);
  if (!canonical || !canonical.host.startsWith('www.')) return null;
  const bare = canonical.host.replace(/^www\./, '');
  if (url.host === bare || url.host === `v2.${bare}`) {
    return new URL(url.pathname + url.search, canonical).href;
  }
  return null;
}

/* ---------------------------------------------------------- structured data */

type Json = Record<string, unknown>;

/** Safe inside <script type="application/ld+json">: no "</script>" or HTML comment can be formed. */
export function jsonLd(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

const COUNTRY: Record<Locale, string> = { fr: 'Maroc', ar: 'المغرب', en: 'Morocco' };

export const businessId = (origin: string) => new URL('/#business', origin).href;
export const websiteId = (origin: string) => new URL('/#website', origin).href;

/** The company (schema.org HVACBusiness, a kind of LocalBusiness). */
export function businessLd(o: { origin: string; locale: Locale; company: CompanyInfo; description: string; url: string; image: string }): Json {
  const c = o.company;
  const abs = (p: string) => new URL(p, o.origin).href;
  const sameAs = [c.social.instagram, c.social.facebook].filter((u) => /^https:\/\//.test(u));
  const ld: Json = {
    '@context': 'https://schema.org',
    '@type': 'HVACBusiness',
    '@id': businessId(o.origin),
    name: c.name,
    url: abs(o.url),
    description: o.description,
    logo: abs('/icon-512.png'),
    image: abs(o.image),
    areaServed: { '@type': 'Country', name: COUNTRY[o.locale] },
    knowsLanguage: ['fr', 'ar', 'en'],
  };
  if (c.phones[0]) ld.telephone = c.phones[0];
  if (c.email) ld.email = c.email;
  if (sameAs.length) ld.sameAs = sameAs;
  if (c.address.trim()) ld.address = { '@type': 'PostalAddress', streetAddress: c.address.trim(), addressCountry: 'MA' };
  if (c.ice.trim()) ld.identifier = { '@type': 'PropertyValue', propertyID: 'ICE', value: c.ice.trim() };
  if (c.phones.length) {
    ld.contactPoint = c.phones.map((telephone) => ({ '@type': 'ContactPoint', telephone, contactType: 'customer service', availableLanguage: ['French', 'Arabic', 'English'] }));
  }
  return ld;
}

export function websiteLd(o: { origin: string; locale: Locale; name: string }): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': websiteId(o.origin),
    url: new URL(`/${o.locale}/`, o.origin).href,
    name: o.name,
    inLanguage: LOCALE_META[o.locale].hreflang,
    publisher: { '@id': businessId(o.origin) },
  };
}

export function breadcrumbLd(origin: string, items: { name: string; url: string }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: new URL(it.url, origin).href })),
  };
}

export function serviceLd(o: { origin: string; locale: Locale; name: string; description: string; url: string }): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: o.name,
    description: o.description,
    url: new URL(o.url, o.origin).href,
    serviceType: o.name,
    provider: { '@id': businessId(o.origin) },
    areaServed: { '@type': 'Country', name: COUNTRY[o.locale] },
  };
}

export function faqLd(items: { q: string; a: string }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}
