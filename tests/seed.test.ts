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
