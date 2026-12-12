/**
 * Phase 11: sitemap, robots.txt, old-site redirects, structured data,
 * build-time images.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMPANY } from '@/lib/company';
import { breadcrumbLd, businessLd, canonicalHostRedirect, faqLd, jsonLd, legacyRedirect, robotsTxt, serviceLd, sitemapXml, websiteLd } from '@/lib/seo';
import { sitemapEntries, SITEMAP_ROUTES } from '@/lib/server/sitemap';
import { routeAlternates } from '@/i18n/config';
import { testDb } from './helpers/d1-sqlite';
import images from '@/assets/images.json';

const SITE = 'https://www.ohproclim.com';

describe('sitemap', () => {
  it('lists each page in every language with its hreflang alternates', () => {
    const xml = sitemapXml(SITE, [{ alternates: routeAlternates('projects'), lastmod: '2026-11-30T10:00:00Z' }]);
    expect(xml.match(/<url>/g)).toHaveLength(3);
    for (const loc of ['/fr/realisations/', '/ar/projects/', '/en/projects/']) expect(xml).toContain(`<loc>${SITE}${loc}</loc>`);
    expect(xml).toContain(`<xhtml:link rel="alternate" hreflang="ar-MA" href="${SITE}/ar/projects/"/>`);
    expect(xml).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/fr/realisations/"/>`);
    expect(xml).toContain('<lastmod>2026-11-30</lastmod>');
  });

  it('only lists published services and projects, with localized service slugs', async () => {
    const { d1, raw } = testDb();
    raw.exec(`INSERT INTO services (slug, slug_en, category, title_fr, status) VALUES
      ('installation-climatisation', 'air-conditioning-installation', 'installation', 'Installation', 'published'),
      ('brouillon', NULL, 'installation', 'Brouillon', 'draft')`);
    raw.exec(`INSERT INTO projects (slug, title_fr, city, status) VALUES ('villa-rabat', 'Villa', 'Rabat', 'published'), ('secret', 'Secret', 'Rabat', 'draft')`);
    const entries = await sitemapEntries(d1);
    expect(entries).toHaveLength(SITEMAP_ROUTES.length + 2);
    const xml = sitemapXml(SITE, entries);
    expect(xml).toContain(`${SITE}/fr/services/installation-climatisation/`);
    expect(xml).toContain(`${SITE}/en/services/air-conditioning-installation/`);
    expect(xml).toContain(`${SITE}/ar/services/air-conditioning-installation/`);
    expect(xml).toContain(`${SITE}/ar/projects/villa-rabat/`);
    expect(xml).not.toContain('brouillon');
    expect(xml).not.toContain('secret');
    expect(xml).not.toContain('/admin');
    expect(xml.match(/<url>/g)).toHaveLength((SITEMAP_ROUTES.length + 2) * 3);
  });

  it('escapes XML special characters', () => {
    const xml = sitemapXml(SITE, [{ alternates: { fr: '/fr/a&b/', ar: '/ar/a/', en: '/en/a/' } }]);
    expect(xml).toContain('/fr/a&amp;b/');
    expect(xml).not.toContain('<lastmod>');
  });
});

describe('robots.txt', () => {
  it('lets the real domain be crawled, except the admin and APIs', () => {
    const txt = robotsTxt('www.ohproclim.com', SITE);
    expect(txt).toContain('Disallow: /admin\n');
    expect(txt).toContain('Disallow: /api/\n');
    expect(txt).toContain(`Sitemap: ${SITE}/sitemap.xml`);
    expect(txt).not.toMatch(/Disallow: \/\n/);
  });

  it('blocks everything on any other address (local, preview)', () => {
    expect(robotsTxt('localhost:8787', SITE)).toBe('User-agent: *\nDisallow: /\n');
    expect(robotsTxt('ohproclim.com', SITE)).toBe('User-agent: *\nDisallow: /\n');
    expect(robotsTxt('www.ohproclim.com', '')).toBe('User-agent: *\nDisallow: /\n');
  });
});

describe('redirects', () => {
  it('sends old-site addresses to the matching new page', () => {
    expect(legacyRedirect('/index.html')).toBe('/fr/');
    expect(legacyRedirect('/realisations/hotel_marrakech.jpeg')).toBe('/fr/realisations/');
    expect(legacyRedirect('/types/gainable.jpg')).toBe('/fr/services/');
    expect(legacyRedirect('/logo.jpeg')).toBe('/icon-512.png');
    for (const p of ['/', '/fr/', '/admin/', '/realisations/', '/fr/realisations/x.jpeg/']) expect(legacyRedirect(p), p).toBeNull();
  });

  it('sends ohproclim.com to www.ohproclim.com, keeping the path', () => {
    expect(canonicalHostRedirect(new URL('https://ohproclim.com/fr/contact/?service=x'), SITE)).toBe(`${SITE}/fr/contact/?service=x`);
    expect(canonicalHostRedirect(new URL('http://ohproclim.com/'), SITE)).toBe(`${SITE}/`);
    expect(canonicalHostRedirect(new URL(`${SITE}/fr/`), SITE)).toBeNull();
    expect(canonicalHostRedirect(new URL('http://localhost:8787/fr/'), SITE)).toBeNull();
    expect(canonicalHostRedirect(new URL('https://media.ohproclim.com/x'), SITE)).toBeNull();
    expect(canonicalHostRedirect(new URL('https://ohproclim.com/'), '')).toBeNull();
    // the retired test address leads to the real site
    expect(canonicalHostRedirect(new URL('https://v2.ohproclim.com/ar/contact/?x=1'), SITE)).toBe(`${SITE}/ar/contact/?x=1`);
    expect(canonicalHostRedirect(new URL('https://v2.ohproclim.com/admin'), SITE)).toBe(`${SITE}/admin`);
    expect(canonicalHostRedirect(new URL('https://v3.ohproclim.com/'), SITE)).toBeNull();
  });
});

describe('structured data', () => {
  const base = { origin: SITE, locale: 'fr' as const, description: 'Desc', url: '/fr/', image: images.og.src };

  it('describes the company with verified details only', () => {
    const ld = businessLd({ ...base, company: COMPANY });
    expect(ld['@type']).toBe('HVACBusiness');
    expect(ld.telephone).toBe(COMPANY.phones[0]);
    expect(ld.email).toBe(COMPANY.email);
    expect(ld.areaServed).toEqual({ '@type': 'Country', name: 'Maroc' });
    expect(ld.image).toBe(SITE + images.og.src);
    // D7: the address is not confirmed yet -> not published. The ICE was
    // given by the owner (2026-12-12) -> published.
    expect(ld).not.toHaveProperty('address');
    expect(ld.identifier).toEqual({ '@type': 'PropertyValue', propertyID: 'ICE', value: '003934820000080' });
    expect(businessLd({ ...base, company: { ...COMPANY, ice: '' } })).not.toHaveProperty('identifier');
    // D1 / no invented data: no founding date, rating, opening hours or price range.
    for (const k of ['foundingDate', 'aggregateRating', 'review', 'openingHours', 'openingHoursSpecification', 'priceRange']) expect(ld).not.toHaveProperty(k);
  });

  it('adds the address and ICE once the director has entered them', () => {
    const ld = businessLd({ ...base, company: { ...COMPANY, address: ' 12 rue Exemple, Rabat ', ice: '001234567000089' } });
    expect(ld.address).toEqual({ '@type': 'PostalAddress', streetAddress: '12 rue Exemple, Rabat', addressCountry: 'MA' });
    expect(ld.identifier).toEqual({ '@type': 'PropertyValue', propertyID: 'ICE', value: '001234567000089' });
  });

  it('only links to real social profiles', () => {
    const ld = businessLd({ ...base, company: { ...COMPANY, social: { instagram: '', facebook: 'javascript:alert(1)' } } });
    expect(ld).not.toHaveProperty('sameAs');
  });

  it('builds website, breadcrumb, service and FAQ data linked to the company', () => {
    expect(websiteLd({ origin: SITE, locale: 'ar', name: 'O&H PRO CLIM' })).toMatchObject({ url: `${SITE}/ar/`, inLanguage: 'ar-MA', publisher: { '@id': `${SITE}/#business` } });
    expect(breadcrumbLd(SITE, [{ name: 'Accueil', url: '/fr/' }, { name: 'Services', url: '/fr/services/' }]).itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${SITE}/fr/` },
      { '@type': 'ListItem', position: 2, name: 'Services', item: `${SITE}/fr/services/` },
    ]);
    expect(serviceLd({ origin: SITE, locale: 'en', name: 'Ventilation', description: 'D', url: '/en/services/ventilation/' })).toMatchObject({
      provider: { '@id': `${SITE}/#business` },
      areaServed: { name: 'Morocco' },
    });
    expect(faqLd([{ q: 'Q ?', a: 'R.' }]).mainEntity).toEqual([{ '@type': 'Question', name: 'Q ?', acceptedAnswer: { '@type': 'Answer', text: 'R.' } }]);
  });

  it('cannot break out of its <script> tag', () => {
    const out = jsonLd({ name: '</script><script>alert(1)</script> <!-- & ' });
    expect(out).not.toMatch(/[<>&]/);
    expect(JSON.parse(out)).toEqual({ name: '</script><script>alert(1)</script> <!-- & ' });
  });
});

describe('build-time images', () => {
  const ROOT = join(import.meta.dirname, '..');

  it('the committed manifest matches the image settings (npm run check:images)', async () => {
    const { execFileSync } = await import('node:child_process');
    expect(() => execFileSync('node', ['scripts/build-images.mjs', '--check'], { cwd: ROOT, stdio: 'pipe' })).not.toThrow();
  });

  it('no page uses astro:assets (it cannot optimise images on pages rendered on request)', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(astro|tsx?)$/.test(e.name) && readFileSync(p, 'utf8').includes("from 'astro:assets'")) offenders.push(p);
      }
    };
    walk(join(ROOT, 'src'));
    expect(offenders).toEqual([]);
  });

  it('the sharing image is 1200 × 630', () => {
    expect(images.og).toMatchObject({ width: 1200, height: 630, type: 'image/jpeg' });
  });
});
