#!/usr/bin/env node
/**
 * Creates the Web Push (VAPID) key of the admin notifications, once.
 *
 * Run by `npm run deploy` (GitHub Actions, after the owner approved the
 * deployment). If the Worker already has the secret VAPID_PRIVATE_KEY, it does
 * NOTHING: the key must stay the same, otherwise every phone/computer that
 * enabled notifications would have to enable them again.
 *
 * If the secret is missing, a new P-256 key is generated here (Web Crypto) and
 * sent to Cloudflare with `wrangler secret put` through stdin. The private key
 * is never printed, never written to a file and never stored in the
 * database or the code. The public key is derived from it by the Worker.
 *
 * Usage: node scripts/ensure-vapid.mjs            (needs CLOUDFLARE_API_TOKEN)
 *        node scripts/ensure-vapid.mjs --dry-run  (only says what it would do)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SECRET = 'VAPID_PRIVATE_KEY';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** A new VAPID key, as the JSON JWK the Worker expects (see src/lib/push/webpush.ts). */
export async function newVapidSecret() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { secret: JSON.stringify({ kty: 'EC', crv: 'P-256', d: jwk.d, x: jwk.x, y: jwk.y }), publicKey: b64url(raw) };
}

/** Names of the Worker secrets, from `wrangler secret list --format json`. */
export function secretNames(output) {
  const start = output.indexOf('[');
  if (start < 0) throw new Error('unexpected answer from wrangler secret list');
  return JSON.parse(output.slice(start)).map((s) => s.name);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dry = process.argv.includes('--dry-run');
  const list = execFileSync('npx', ['wrangler', 'secret', 'list', '--format', 'json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (secretNames(list).includes(SECRET)) {
    console.log(`✓ ${SECRET} already set on the Worker: kept unchanged.`);
    process.exit(0);
  }
  if (dry) {
    console.log(`${SECRET} is missing: a new key would be created (dry run, nothing done).`);
    process.exit(0);
  }
  const { secret, publicKey } = await newVapidSecret();
  const r = spawnSync('npx', ['wrangler', 'secret', 'put', SECRET], { cwd: root, input: secret, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  if (r.status !== 0) {
    // wrangler's output never contains the value (it is read from stdin), but
    // only its first line is shown, to be safe.
    console.error(`✗ could not set ${SECRET}: ${(r.stderr || r.stdout || '').split('\n').find((l) => l.trim()) ?? 'unknown error'}`);
    process.exit(1);
  }
  console.log(`✓ ${SECRET} created on the Worker (public key ${publicKey.slice(0, 12)}…). Admin devices can now enable notifications.`);
}
