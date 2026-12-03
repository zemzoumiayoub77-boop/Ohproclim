/**
 * Phase 9: deployment safety check and D1 backup helpers.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkConfig, checkSecrets, parseJsonc } from '../scripts/check-production.mjs';
import { fixSequences, insertCounts, splitSchema } from '../scripts/backup-d1.mjs';

const READY = {
  workers_dev: false,
  preview_urls: false,
  routes: [{ pattern: 'www.ohproclim.com', custom_domain: true }],
  d1_databases: [{ binding: 'DB', database_id: '3f2b6c1e-8a4d-4f0b-9c7e-1d2a3b4c5d6e' }],
  vars: {
    PUBLIC_SITE_URL: 'https://www.ohproclim.com',
    MEDIA_BASE_URL: 'https://media.ohproclim.com',
    ACCESS_TEAM_DOMAIN: 'ohproclim.cloudflareaccess.com',
    ACCESS_AUD: 'a'.repeat(64),
    ADMIN_EMAIL: 'director@example.com',
    TURNSTILE_SITE_KEY: '0x4AAAAAAAexampleRealKey',
  },
};

describe('production check (npm run check:prod, run by npm run deploy)', () => {
  it('reads wrangler.jsonc with its comments', () => {
    const cfg = parseJsonc(readFileSync(join(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8'));
    expect(cfg.vars.PUBLIC_SITE_URL).toBe('https://www.ohproclim.com');
    expect(cfg.workers_dev).toBe(false);
    expect(cfg.preview_urls).toBe(false);
  });

  it('blocks deployment of the current (development) configuration', () => {
    const cfg = parseJsonc(readFileSync(join(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8'));
    const problems = checkConfig(cfg).join('\n');
    expect(problems).toContain('ACCESS_TEAM_DOMAIN');
    expect(problems).toContain('ADMIN_EMAIL');
    expect(problems).toContain('TEST key');
    expect(problems).toContain('database_id');
  });

  it('accepts a complete production configuration', () => {
    expect(checkConfig(READY)).toEqual([]);
  });

  it('catches each dangerous setting', () => {
    const bad = (patch: object, vars: object = {}) => checkConfig({ ...READY, ...patch, vars: { ...READY.vars, ...vars } });
    expect(bad({}, { DEV_ADMIN_EMAIL: 'x@example.com' })[0]).toContain('DEV_ADMIN_EMAIL');
    expect(bad({}, { TURNSTILE_SITE_KEY: '1x00000000000000000000AA' })[0]).toContain('TEST key');
    expect(bad({}, { ACCESS_AUD: '' })[0]).toContain('ACCESS_AUD');
    expect(bad({ workers_dev: true })[0]).toContain('workers_dev');
    expect(bad({ preview_urls: undefined })[0]).toContain('preview_urls');
    expect(bad({ routes: [] })[0]).toContain('custom domain');
    expect(bad({}, { MEDIA_BASE_URL: '/media' })[0]).toContain('MEDIA_BASE_URL');
  });

  it('checks the Worker secrets', () => {
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT'])).toEqual([]);
    expect(checkSecrets(['TURNSTILE_SECRET_KEY'])[0]).toContain('IP_HASH_SALT');
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT', 'DEV_ADMIN_EMAIL'])[0]).toContain('must be deleted');
  });
});

describe('D1 backup file', () => {
  it('creates all tables before inserting rows, and triggers last', () => {
    const [tables, rest] = splitSchema('CREATE TABLE a (x);\nCREATE TABLE b (y);\nCREATE INDEX i ON a (x);\nCREATE TRIGGER t AFTER INSERT ON a BEGIN SELECT 1; END;');
    expect(tables).toBe('CREATE TABLE a (x);\nCREATE TABLE b (y);');
    expect(rest).toMatch(/^CREATE INDEX i/);
    expect(rest).toContain('CREATE TRIGGER');
  });

  it('keeps AUTOINCREMENT counters without duplicating them', () => {
    const out = fixSequences(`INSERT INTO "sqlite_sequence" ("name","seq") VALUES('quote_requests',42);`);
    expect(out).toContain("SET seq = MAX(seq, 42) WHERE name = 'quote_requests'");
    expect(out).toContain('WHERE NOT EXISTS');
    expect(insertCounts(`INSERT INTO "faqs" ("id") VALUES(1);\nINSERT INTO "faqs" ("id") VALUES(2);\n${out}`)).toEqual({ faqs: 2 });
  });
});
