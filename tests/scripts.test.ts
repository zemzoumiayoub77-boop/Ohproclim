/**
 * Phase 9: deployment safety check and D1 backup helpers.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkBuckets, checkConfig, checkSecrets, parseJsonc } from '../scripts/check-production.mjs';
import { fixSequences, insertCounts, splitSchema } from '../scripts/backup-d1.mjs';
import { devVarValues, scanDir, scanText } from '../scripts/check-client-bundle.mjs';

const READY = {
  workers_dev: false,
  preview_urls: false,
  routes: [{ pattern: 'www.ohproclim.com', custom_domain: true }],
  d1_databases: [{ binding: 'DB', database_id: '3f2b6c1e-8a4d-4f0b-9c7e-1d2a3b4c5d6e' }],
  ai: { binding: 'AI' },
  vars: {
    PUBLIC_SITE_URL: 'https://www.ohproclim.com',
    MEDIA_BASE_URL: 'https://media.ohproclim.com',
    ACCESS_TEAM_DOMAIN: 'ohproclim.cloudflareaccess.com',
    ACCESS_AUD: 'a'.repeat(64),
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

  it('the committed configuration has none of the never-allowed settings', () => {
    // It is filled in step by step during deployment (docs/DEPLOYMENT.md), so
    // only the settings that must NEVER be committed are asserted here.
    const cfg = parseJsonc(readFileSync(join(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8'));
    const problems = checkConfig(cfg).join('\n');
    for (const never of ['DEV_ADMIN_EMAIL', 'vars.ADMIN_EMAIL', 'TEST key', 'workers_dev', 'preview_urls', 'PUBLIC_SITE_URL']) expect(problems).not.toContain(never);
  });

  it('accepts a complete production configuration', () => {
    expect(checkConfig(READY)).toEqual([]);
  });

  it('catches each dangerous setting', () => {
    const bad = (patch: object, vars: object = {}) => checkConfig({ ...READY, ...patch, vars: { ...READY.vars, ...vars } });
    expect(bad({}, { DEV_ADMIN_EMAIL: 'x@example.com' })[0]).toContain('DEV_ADMIN_EMAIL');
    expect(bad({}, { TURNSTILE_SITE_KEY: '1x00000000000000000000AA' })[0]).toContain('TEST key');
    expect(bad({}, { ACCESS_AUD: '' })[0]).toContain('ACCESS_AUD');
    expect(bad({}, { ADMIN_EMAIL: 'director@example.com' })[0]).toContain('secret put ADMIN_EMAIL');
    expect(bad({ workers_dev: true })[0]).toContain('workers_dev');
    expect(bad({ preview_urls: undefined })[0]).toContain('preview_urls');
    expect(bad({ routes: [] })[0]).toContain('custom domain');
    expect(bad({}, { MEDIA_BASE_URL: '/media' })[0]).toContain('MEDIA_BASE_URL');
  });

  it('checks the Worker secrets', () => {
    const ALL = ['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT', 'ADMIN_EMAIL'];
    expect(checkSecrets(ALL)).toEqual([]);
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'ADMIN_EMAIL'])[0]).toContain('IP_HASH_SALT');
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT'])[0]).toContain('ADMIN_EMAIL');
    expect(checkSecrets([...ALL, 'DEV_ADMIN_EMAIL'])[0]).toContain('must be deleted');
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

describe('no secrets in browser files (check-client-bundle)', () => {
  const dir = () => {
    const d = mkdtempSync(join(tmpdir(), 'bundle-'));
    mkdirSync(join(d, '_astro'));
    writeFileSync(join(d, '_astro', 'ok.js'), 'const siteKey="1x00000000000000000000AA";fetch("/api/quotes")');
    return d;
  };

  it('a clean bundle passes (the public Turnstile site key is allowed)', () => {
    expect(scanDir(dir())).toEqual([]);
  });

  it('catches secrets, their names, server code and the private bucket', () => {
    const d = dir();
    writeFileSync(join(d, '_astro', 'bad.js'), 'x="1x0000000000000000000000000000000AA";y=env.IP_HASH_SALT;fetch("https://a.r2.cloudflarestorage.com");db.prepare("SELECT 1");b="ohproclim-private"');
    const found = scanDir(d).join('\n');
    for (const label of ['Turnstile secret key', 'IP_HASH_SALT', 'R2 / S3 credentials', 'database query', 'private bucket']) expect(found).toContain(label);
  });

  it('catches the values of local secrets, but not the media path', () => {
    const vars = devVarValues('TURNSTILE_SECRET_KEY=abc123secret456\nIP_HASH_SALT="pepper-pepper-pepper"\nMEDIA_BASE_URL=/media\n# comment');
    expect(vars.map((v) => v.name)).toEqual(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT']);
    expect(scanText('<p>pepper-pepper-pepper</p>', 'page /fr/', vars)).toEqual(['page /fr/: value of IP_HASH_SALT from .dev.vars']);
  });
});

describe('R2 public exposure (check:prod --secrets)', () => {
  const off = "Public access via the r2.dev URL is disabled.";
  const none = 'There are no custom domains connected to this bucket.';
  const media = "Listing custom domains connected to bucket 'ohproclim-media'...\ndomain:            media.ohproclim.com\nenabled:           Yes";
  it('accepts: private bucket without any public address, media only on media.ohproclim.com', () => {
    expect(checkBuckets({ privateDevUrl: off, privateDomains: none, mediaDevUrl: off, mediaDomains: media })).toEqual([]);
  });
  it('refuses a public private bucket and a misconfigured media bucket', () => {
    const p = checkBuckets({
      privateDevUrl: "Public access is enabled at 'https://pub-abc.r2.dev'.",
      privateDomains: 'domain: files.ohproclim.com',
      mediaDevUrl: "Public access is enabled at 'https://pub-def.r2.dev'.",
      mediaDomains: none,
    }).join('\n');
    expect(p).toContain('ohproclim-private has a public r2.dev URL');
    expect(p).toContain('files.ohproclim.com');
    expect(p).toContain('r2.dev URL on');
    expect(p).toContain('not connected to media.ohproclim.com');
  });
});
