import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkSameOrigin, verifyAdmin, type AccessConfig } from '@/lib/server/access';

const TEAM = 'ohproclim.cloudflareaccess.com';
const AUD = 'aud-tag-123';
const CONFIG: AccessConfig = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_EMAIL: 'Owner@Example.com' };

let keys: ReturnType<typeof createLocalJWKSet>;
let privateKey: CryptoKey;
let otherKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

const sign = (claims: Record<string, unknown>, opts: { key?: CryptoKey; iss?: string; aud?: string; exp?: string } = {}) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? `https://${TEAM}`)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '1h')
    .sign(opts.key ?? privateKey);

const req = (token?: string, url = 'https://www.ohproclim.com/api/admin/projects') =>
  new Request(url, { headers: token ? { 'cf-access-jwt-assertion': token } : {} });

describe('verifyAdmin', () => {
  it('accepts a valid token for the admin email (case-insensitive)', async () => {
    const r = await verifyAdmin(req(await sign({ email: 'owner@example.com' })), CONFIG, keys);
    expect(r).toEqual({ ok: true, admin: { email: 'owner@example.com', dev: false } });
  });

  it('also reads the CF_Authorization cookie', async () => {
    const token = await sign({ email: 'owner@example.com' });
    const r = await verifyAdmin(new Request('https://www.ohproclim.com/admin', { headers: { cookie: `a=b; CF_Authorization=${token}` } }), CONFIG, keys);
    expect(r.ok).toBe(true);
  });

  it('rejects a missing, forged, expired or misaddressed token', async () => {
    expect(await verifyAdmin(req(), CONFIG, keys)).toEqual({ ok: false, reason: 'missing-token' });
    expect(await verifyAdmin(req('not-a-jwt'), CONFIG, keys)).toMatchObject({ ok: false, reason: 'invalid-token' });
    expect(await verifyAdmin(req(await sign({ email: 'owner@example.com' }, { key: otherKey })), CONFIG, keys)).toMatchObject({ ok: false });
    expect(await verifyAdmin(req(await sign({ email: 'owner@example.com' }, { exp: '-10m' })), CONFIG, keys)).toMatchObject({ ok: false });
    expect(await verifyAdmin(req(await sign({ email: 'owner@example.com' }, { aud: 'other-app' })), CONFIG, keys)).toMatchObject({ ok: false });
    expect(await verifyAdmin(req(await sign({ email: 'owner@example.com' }, { iss: 'https://evil.cloudflareaccess.com' })), CONFIG, keys)).toMatchObject({ ok: false });
  });

  it('rejects a valid token for another email', async () => {
    expect(await verifyAdmin(req(await sign({ email: 'someone@example.com' })), CONFIG, keys)).toEqual({ ok: false, reason: 'not-authorised' });
    expect(await verifyAdmin(req(await sign({ sub: 'service-token' })), CONFIG, keys)).toEqual({ ok: false, reason: 'not-authorised' });
    // Several administrators (comma-separated): each one is accepted, nobody else.
    const two = { ...CONFIG, ADMIN_EMAIL: 'owner@example.com, Tester@Example.org' };
    expect(await verifyAdmin(req(await sign({ email: 'tester@example.org' })), two, keys)).toMatchObject({ ok: true });
    expect(await verifyAdmin(req(await sign({ email: 'owner@example.com' })), two, keys)).toMatchObject({ ok: true });
    expect(await verifyAdmin(req(await sign({ email: 'someone@example.com' })), two, keys)).toEqual({ ok: false, reason: 'not-authorised' });
  });

  it('fails closed when Access is not fully configured', async () => {
    const token = await sign({ email: 'owner@example.com' });
    expect(await verifyAdmin(req(token), { ...CONFIG, ACCESS_AUD: '' }, keys)).toMatchObject({ ok: false, reason: 'access-not-configured' });
    expect(await verifyAdmin(req(token), { ...CONFIG, ADMIN_EMAIL: '' }, keys)).toMatchObject({ ok: false, reason: 'access-not-configured' });
    expect(await verifyAdmin(req(token), {}, keys)).toMatchObject({ ok: false, reason: 'access-not-configured' });
  });

  it('allows the development email only on localhost and only without Access', async () => {
    const dev: AccessConfig = { DEV_ADMIN_EMAIL: 'dev@example.com' };
    expect(await verifyAdmin(req(undefined, 'http://localhost:8787/admin'), dev)).toEqual({ ok: true, admin: { email: 'dev@example.com', dev: true } });
    expect(await verifyAdmin(req(undefined, 'https://www.ohproclim.com/admin'), dev)).toMatchObject({ ok: false });
    expect(await verifyAdmin(req(undefined, 'https://ohproclim.example.workers.dev/admin'), dev)).toMatchObject({ ok: false });
    expect(await verifyAdmin(req(undefined, 'http://localhost:8787/admin'), { ...dev, ACCESS_AUD: AUD })).toMatchObject({ ok: false });
    expect(await verifyAdmin(req(undefined, 'http://localhost:8787/admin'), { ...CONFIG, ...dev }, keys)).toMatchObject({ ok: false, reason: 'missing-token' });
  });
});

describe('checkSameOrigin (CSRF)', () => {
  const url = 'https://www.ohproclim.com/api/admin/projects';
  const r = (method: string, headers: Record<string, string>) => new Request(url, { method, headers });
  it('accepts same-origin JSON and uploads', () => {
    expect(checkSameOrigin(r('POST', { origin: 'https://www.ohproclim.com', 'content-type': 'application/json' }))).toBe(true);
    expect(checkSameOrigin(r('POST', { origin: 'https://www.ohproclim.com', 'content-type': 'multipart/form-data; boundary=x', 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(checkSameOrigin(r('DELETE', { origin: 'https://www.ohproclim.com' }))).toBe(true);
  });
  it('rejects cross-site, missing origin and plain form posts', () => {
    expect(checkSameOrigin(r('POST', { origin: 'https://evil.example', 'content-type': 'application/json' }))).toBe(false);
    expect(checkSameOrigin(r('POST', { 'content-type': 'application/json' }))).toBe(false);
    expect(checkSameOrigin(r('POST', { origin: 'https://www.ohproclim.com', 'content-type': 'application/x-www-form-urlencoded' }))).toBe(false);
    expect(checkSameOrigin(r('POST', { origin: 'https://www.ohproclim.com', 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }))).toBe(false);
  });
});
