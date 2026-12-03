/**
 * Legacy migration seed: applies on top of the real migrations, is idempotent,
 * and contains no client names (DECISIONS D3).
 */
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildSeed, PROJECTS } from '../scripts/migrate-legacy.ts';
import { SERVICES } from '@/content/services';

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');
let sql = '';
let mediaKeys: string[] = [];

beforeAll(async () => {
  const seed = await buildSeed();
  sql = seed.sql;
  mediaKeys = seed.media.map((m) => m.key);
});

function db(): DatabaseSync {
  const d = new DatabaseSync(':memory:');
  d.exec('PRAGMA foreign_keys = ON;');
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) d.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
  return d;
}
const count = (d: DatabaseSync, q: string) => (d.prepare(q).get() as { n: number }).n;

describe('legacy seed', () => {
  it('applies cleanly and twice without duplicates', () => {
    const d = db();
    d.exec(sql);
    d.exec(sql);
    expect(count(d, 'SELECT COUNT(*) n FROM services')).toBe(9);
    expect(count(d, "SELECT COUNT(*) n FROM services WHERE status='published'")).toBe(SERVICES.length);
    expect(count(d, 'SELECT COUNT(*) n FROM projects')).toBe(PROJECTS.length);
    expect(count(d, 'SELECT COUNT(*) n FROM projects WHERE cover_image_id IS NULL OR service_id IS NULL')).toBe(0);
    expect(count(d, 'SELECT COUNT(*) n FROM project_images')).toBe(13);
    expect(count(d, 'SELECT COUNT(*) n FROM testimonials')).toBe(1);
  });

  it('uses every legacy photo exactly once, with card variants', () => {
    const photos = PROJECTS.flatMap((p) => p.photos);
    expect(photos.length).toBe(13);
    expect(new Set(photos).size).toBe(13);
    expect(mediaKeys.length).toBe(26);
    for (const k of mediaKeys) expect(k).toMatch(/^projects\/[a-z0-9-]+\/\d{2}(-800)?\.webp$/);
  });

  it('never publishes the names of unauthorised clients', () => {
    const forbidden = /marriott|m[ée]ridien|\baxa\b|lydec|the view/i;
    expect(sql).not.toMatch(forbidden);
    expect(mediaKeys.join('\n')).not.toMatch(forbidden);
  });

  it('does not migrate the unconfirmed test review', () => {
    expect(sql).not.toContain('Bon service');
  });
});

describe('services and FAQ seed (Phase 8)', () => {
  it('seeds the full service texts and the FAQ', () => {
    const d = db();
    d.exec(sql);
    const row = d.prepare("SELECT slug_en, body_fr, included_ar FROM services WHERE slug = 'reparation-climatisation'").get() as Record<string, string>;
    expect(row['slug_en']).toBe('air-conditioning-repair');
    expect(row['body_fr']).toContain('\n\n');
    expect(row['included_ar']!.split('\n')).toHaveLength(5);
    expect(count(d, "SELECT COUNT(*) n FROM faqs WHERE status = 'published' AND question_ar <> '' AND answer_en <> ''")).toBe(6);
  });

  it('never undoes what the administrator changed', () => {
    const d = db();
    d.exec(sql);
    d.exec("UPDATE services SET title_fr = 'Dépannage', body_ar = '' WHERE slug = 'reparation-climatisation'");
    d.exec("DELETE FROM services WHERE slug = 'ventilation'");
    d.exec("UPDATE faqs SET question_fr = 'Question modifiée ?' WHERE sort_order = 1");
    d.exec('DELETE FROM faqs WHERE sort_order = 2');
    d.exec(sql);
    expect((d.prepare("SELECT title_fr FROM services WHERE slug = 'reparation-climatisation'").get() as { title_fr: string }).title_fr).toBe('Dépannage');
    expect(count(d, "SELECT COUNT(*) n FROM services WHERE slug = 'ventilation'")).toBe(0);
    expect(count(d, "SELECT COUNT(*) n FROM services WHERE slug = 'reparation-climatisation' AND body_ar = ''")).toBe(1);
    expect(count(d, 'SELECT COUNT(*) n FROM faqs')).toBe(5);
    expect(count(d, "SELECT COUNT(*) n FROM faqs WHERE question_fr = 'Question modifiée ?'")).toBe(1);
  });

  it('fills the new fields of a database seeded before Phase 8', () => {
    const d = db();
    d.exec("INSERT INTO services (slug, category, title_fr, summary_fr, sort_order, status) VALUES ('installation-climatisation', 'installation', 'Installation', 'Résumé', 1, 'published')");
    d.exec(sql);
    const row = d.prepare("SELECT title_fr, slug_en, body_en FROM services WHERE slug = 'installation-climatisation'").get() as Record<string, string>;
    expect(row['title_fr']).toBe('Installation');
    expect(row['slug_en']).toBe('air-conditioning-installation');
    expect(row['body_en']).toMatch(/^We look at your space/);
  });

  it('uses the same Arabic and English address for each service (one slug_en column)', () => {
    for (const s of SERVICES) expect(s.slug.ar).toBe(s.slug.en);
  });
});
