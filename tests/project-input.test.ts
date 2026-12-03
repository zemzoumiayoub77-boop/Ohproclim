import { describe, expect, it } from 'vitest';
import { cleanText, fromProjectDate, parseProjectInput, slugify, suggestSlug, toProjectDate } from '@/lib/admin/project-input';

const NOW = new Date('2026-12-03T10:00:00Z');
const base = { titleFr: 'Installation VRF', city: 'Rabat' };

describe('parseProjectInput', () => {
  it('accepts a minimal project and cleans whitespace', () => {
    const r = parseProjectInput({ titleFr: '  Installation   VRF ', city: ' Rabat\u0007 ', year: '2025', month: '3', serviceId: 2 }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ titleFr: 'Installation VRF', city: 'Rabat', year: 2025, month: 3, serviceId: 2, clientName: null, slug: '' });
  });

  it('requires the French title and the city', () => {
    const r = parseProjectInput({ titleFr: 'ab', city: '' }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['city', 'titleFr']);
  });

  it('enforces the database length limits', () => {
    const r = parseProjectInput({ ...base, titleAr: 'ب'.repeat(141), summaryEn: 'x'.repeat(1001), clientName: 'c'.repeat(121) }, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['clientName', 'summaryEn', 'titleAr']);
  });

  it('rejects bad years, months, services and slugs', () => {
    for (const bad of [{ year: 1989 }, { year: 2028 }, { year: '20x5' }, { year: 2024, month: 13 }, { month: 5 }, { serviceId: -1 }, { serviceId: 'abc' }, { slug: 'Avec Espace' }, { slug: '-x' }]) {
      expect(parseProjectInput({ ...base, ...bad }, NOW).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('ignores unknown fields such as a client-supplied status or role', () => {
    const r = parseProjectInput({ ...base, status: 'published', role: 'admin', id: 99 }, NOW);
    expect(r.ok && Object.keys(r.value)).not.toContain('status');
  });

  it('keeps paragraphs but removes excess blank lines', () => {
    expect(cleanText('Ligne 1\r\n\r\n\r\n\r\n  Ligne   2  ')).toBe('Ligne 1\n\nLigne 2');
  });
});

describe('slugs and dates', () => {
  it('makes URL-friendly slugs', () => {
    expect(slugify('Hôtel à Rabat — Œuvre n°2')).toBe('hotel-a-rabat-oeuvre-n-2');
    expect(suggestSlug('Climatisation d’une villa', 'Casablanca')).toBe('climatisation-d-une-villa-casablanca');
    expect(suggestSlug('Villa Rabat', 'Rabat')).toBe('villa-rabat');
    expect(suggestSlug('تكييف', 'الرباط')).toBe('projet');
  });

  it('round-trips project dates', () => {
    expect(toProjectDate(2025, 3)).toBe('2025-03');
    expect(toProjectDate(2024, null)).toBe('2024');
    expect(toProjectDate(null, null)).toBeNull();
    expect(fromProjectDate('2025-03')).toEqual({ year: 2025, month: 3 });
    expect(fromProjectDate('2021')).toEqual({ year: 2021, month: null });
    expect(fromProjectDate(null)).toEqual({ year: null, month: null });
  });
});
