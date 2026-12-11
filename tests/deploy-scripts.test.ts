/** v3: deploy helpers (VAPID key creation, safe production migrations). */
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { newVapidSecret, secretNames } from '../scripts/ensure-vapid.mjs';
import { appliedFromJson, backupKey, localMigrations, pending } from '../scripts/migrate-remote.mjs';
import { checkConfig, checkSecrets } from '../scripts/check-production.mjs';
import { parseVapidSecret } from '@/lib/push/webpush';

describe('ensure-vapid', () => {
  it('creates a key the Worker accepts, with the matching public key', async () => {
    const { secret, publicKey } = await newVapidSecret();
    const parsed = parseVapidSecret(secret);
    expect(parsed?.publicKey).toBe(publicKey);
    expect(Object.keys(JSON.parse(secret)).sort()).toEqual(['crv', 'd', 'kty', 'x', 'y']);
  });

  it('reads the secret names from wrangler', () => {
    expect(secretNames('⛅️ wrangler\n[{"name":"ADMIN_EMAIL","type":"secret_text"},{"name":"VAPID_PRIVATE_KEY","type":"secret_text"}]')).toEqual(['ADMIN_EMAIL', 'VAPID_PRIVATE_KEY']);
    expect(() => secretNames('error')).toThrow();
  });
});

describe('migrate-remote', () => {
  it('finds the migrations production does not have yet', () => {
    const local = localMigrations(fileURLToPath(new URL('../migrations', import.meta.url)));
    expect(local[0]).toBe('0001_initial_schema.sql');
    expect(local).toContain('0005_admin_notifications.sql');
    const applied = appliedFromJson('[{"results":[{"name":"0001_a.sql"},{"name":"0002_b.sql"}],"success":true}]');
    expect(applied).toEqual(['0001_a.sql', '0002_b.sql']);
    expect(pending(['0001_a.sql', '0002_b.sql', '0003_c.sql'], applied)).toEqual(['0003_c.sql']);
    expect(pending(['0001_a.sql'], ['0001_a.sql'])).toEqual([]);
  });

  it('names the backup in the private backups folder', () => {
    expect(backupKey(new Date('2026-12-06T10:42:13Z'))).toBe('backups/d1/pre-migration-2026-12-06-10-42.sql');
  });
});

describe('production checks for push', () => {
  const base = {
    d1_databases: [{ binding: 'DB', database_id: 'acac142c-e69e-490f-9748-30ca88bd816e' }],
    vars: { ACCESS_TEAM_DOMAIN: 'x.cloudflareaccess.com', ACCESS_AUD: 'a'.repeat(64), TURNSTILE_SITE_KEY: '0x4AAAAAAAreal', PUBLIC_SITE_URL: 'https://www.ohproclim.com', MEDIA_BASE_URL: 'https://media.ohproclim.com' },
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: 'www.ohproclim.com/*' }],
    ai: { binding: 'AI' },
  };
  it('refuses a VAPID private key or the test push origin in the config', () => {
    expect(checkConfig(base)).toEqual([]);
    expect(checkConfig({ ...base, vars: { ...base.vars, VAPID_PRIVATE_KEY: '{}' } }).join()).toMatch(/VAPID_PRIVATE_KEY/);
    expect(checkConfig({ ...base, vars: { ...base.vars, PUSH_TEST_ORIGIN: 'http://localhost:9' } }).join()).toMatch(/PUSH_TEST_ORIGIN/);
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT', 'ADMIN_EMAIL', 'PUSH_TEST_ORIGIN']).join()).toMatch(/PUSH_TEST_ORIGIN/);
  });
  it('requires the AI binding and refuses the fake AI in production', () => {
    expect(checkConfig({ ...base, vars: { ...base.vars, AI_FAKE: '1' } }).join()).toMatch(/AI_FAKE/);
    const { ai: _ai, ...noAi } = base;
    expect(checkConfig(noAi).join()).toMatch(/Workers AI binding/);
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT', 'ADMIN_EMAIL', 'AI_FAKE']).join()).toMatch(/AI_FAKE/);
    expect(checkSecrets(['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT', 'ADMIN_EMAIL'])).toEqual([]);
  });
});
