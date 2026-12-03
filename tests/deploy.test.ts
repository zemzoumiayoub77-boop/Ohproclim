/**
 * Phase 14: deployment helpers (read-only checks of the live site and of the
 * old Firebase site).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compare, docs, plain } from '../scripts/check-legacy-changes.mjs';
import { isProtected, isTestSiteKey } from '../scripts/check-live.mjs';

describe('live check', () => {
  it('counts an admin address as protected only if it is not served', () => {
    expect(isProtected(302, 'https://ohproclim.cloudflareaccess.com/cdn-cgi/access/login/www.ohproclim.com?redirect_url=%2Fadmin')).toBe(true);
    expect(isProtected(401)).toBe(true);
    expect(isProtected(403)).toBe(true);
    expect(isProtected(200)).toBe(false);
    expect(isProtected(302, 'https://www.ohproclim.com/admin/')).toBe(false);
    expect(isProtected(302, 'https://evil.example/cloudflareaccess.com/')).toBe(false);
    expect(isProtected(404)).toBe(false);
  });

  it('recognises the Turnstile test keys', () => {
    expect(isTestSiteKey('1x00000000000000000000AA')).toBe(true);
    expect(isTestSiteKey('2x00000000000000000000AB')).toBe(false);
    expect(isTestSiteKey('3x00000000000000000000FF')).toBe(false);
    expect(isTestSiteKey('0x4AAAAAAABkMYinukE8nzY')).toBe(false);
  });
});

describe('old site changes', () => {
  const raw = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'backups/2026-12-03/firestore/avis_visible_raw.json'), 'utf8'));

  it('reads the Phase 0 export', () => {
    const d = docs(raw);
    expect(d.size).toBe(2);
    const first = [...d.values()][0]!;
    expect(typeof first.fields['nom']).toBe('string');
    expect(typeof first.fields['note']).toBe('number');
    expect(plain({ arrayValue: { values: [{ stringValue: 'a' }, { integerValue: '2' }] } })).toEqual(['a', 2]);
  });

  it('lists new, modified and removed documents', () => {
    const before = docs(raw);
    const now = new Map(before);
    const [id1, id2] = [...before.keys()];
    now.set(id1!, { ...before.get(id1!)!, updateTime: '2026-12-20T10:00:00Z' });
    now.delete(id2!);
    now.set('NEW', { updateTime: '2026-12-21T10:00:00Z', fields: { nom: 'Sara' } });
    const r = compare(before, now);
    expect(r.added.map((d) => d.id)).toEqual(['NEW']);
    expect(r.changed.map((d) => d.id)).toEqual([id1]);
    expect(r.gone.map((d) => d.id)).toEqual([id2]);
    expect(compare(before, before)).toEqual({ added: [], changed: [], gone: [] });
  });
});
