/**
 * Web Push for Cloudflare Workers, with nothing but the Web Crypto API
 * (the Node "web-push" package needs Node's crypto module and does not run
 * in Workers).
 *
 *  - Message encryption: RFC 8291 (Message Encryption for Web Push), content
 *    coding "aes128gcm" (RFC 8188), one record.
 *  - Sender identification: RFC 8292 (VAPID), ES256 JSON Web Token.
 *
 * The VAPID private key is a Worker secret (VAPID_PRIVATE_KEY, a P-256 JWK
 * with d, x and y). It never reaches the browser: the browser only gets the
 * public key (applicationServerKey). See docs/PWA_ARCHITECTURE.md.
 *
 * Verified against the test vector of RFC 8291 Appendix A (tests/webpush.test.ts).
 */

const enc = new TextEncoder();
/** Byte arrays backed by a plain ArrayBuffer (what Web Crypto accepts). */
type Bytes = Uint8Array<ArrayBuffer>;

export function b64urlEncode(bytes: Uint8Array | ArrayBuffer): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]!);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(s: string): Bytes {
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(s)) throw new Error('not base64url');
  const t = s.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

function jwkToPoint(jwk: { x?: string; y?: string }): Bytes {
  const x = b64urlDecode(jwk.x ?? '');
  const y = b64urlDecode(jwk.y ?? '');
  if (x.length !== 32 || y.length !== 32) throw new Error('invalid P-256 JWK');
  return concat(new Uint8Array([4]), x, y);
}

export interface PushKeys {
  /** Browser's P-256 public key, base64url (subscription.keys.p256dh). */
  p256dh: string;
  /** Browser's 16-byte authentication secret, base64url (subscription.keys.auth). */
  auth: string;
}

/** Checks the shape of the keys a browser sends with its subscription. */
export function validKeys(keys: PushKeys): boolean {
  try {
    const p = b64urlDecode(keys.p256dh);
    const a = b64urlDecode(keys.auth);
    return p.length === 65 && p[0] === 4 && a.length === 16;
  } catch {
    return false;
  }
}

/** Only for tests: fixed sender key pair and salt (RFC 8291 Appendix A). */
export interface EncryptOverrides {
  salt?: Bytes;
  senderPrivate?: { d: string; x: string; y: string };
}

const RECORD_SIZE = 4096;

/**
 * Encrypts a push message for one browser (RFC 8291, aes128gcm, one record).
 * Returns the request body: header (salt, record size, sender public key)
 * followed by the ciphertext.
 */
export async function encryptPayload(plaintext: Uint8Array, keys: PushKeys, o: EncryptOverrides = {}): Promise<Bytes> {
  const uaPublic = b64urlDecode(keys.p256dh);
  const authSecret = b64urlDecode(keys.auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('invalid subscription keys');
  // Header 86 bytes + 1 delimiter + 16 tag must fit in one 4096-byte record.
  if (plaintext.length > RECORD_SIZE - 86 - 17) throw new Error('payload too large');

  let asPrivate: CryptoKey;
  let asPublic: Bytes;
  if (o.senderPrivate) {
    asPrivate = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...o.senderPrivate, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    asPublic = jwkToPoint(o.senderPrivate);
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    asPrivate = pair.privateKey;
    asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  }
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256));

  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0x00 || ua_public || as_public, 32)
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);

  const salt: Bytes = o.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Last (and only) record: plaintext followed by the 0x02 delimiter, no padding.
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, ciphertext);
}

// ---------------------------------------------------------------- VAPID

export interface VapidKeys {
  /** P-256 private key as JWK (kty, crv, d, x, y). */
  privateJwk: JsonWebKey;
  /** The same key's public part, uncompressed point, base64url (the applicationServerKey). */
  publicKey: string;
}

/** Reads the VAPID_PRIVATE_KEY secret (JSON JWK). Returns null when missing or invalid. */
export function parseVapidSecret(secret: string | undefined | null): VapidKeys | null {
  if (!secret) return null;
  try {
    const jwk = JSON.parse(secret) as JsonWebKey;
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d || !jwk.x || !jwk.y) return null;
    if (b64urlDecode(jwk.d).length !== 32) return null;
    return { privateJwk: { kty: 'EC', crv: 'P-256', d: jwk.d, x: jwk.x, y: jwk.y }, publicKey: b64urlEncode(jwkToPoint(jwk)) };
  } catch {
    return null;
  }
}

/** New VAPID key pair (used by scripts/vapid-keys.mjs and the tests). */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  return { privateJwk: { kty: 'EC', crv: 'P-256', d: jwk.d!, x: jwk.x!, y: jwk.y! }, publicKey: b64urlEncode(jwkToPoint(jwk)) };
}

/**
 * VAPID Authorization header value for one push service (RFC 8292):
 * "vapid t=<ES256 JWT>, k=<public key>". `subject` is a mailto: or https: URL.
 */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  // 12 hours (the maximum allowed is 24 hours).
  const claims = b64urlEncode(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', { ...keys.privateJwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // Web Crypto returns the raw r||s signature, which is exactly the JWS ES256 format.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}

// ---------------------------------------------------------------- sending

export interface PushTarget {
  endpoint: string;
  keys: PushKeys;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Admin page opened when the notification is tapped (always /admin...). */
  url: string;
  /** Same tag = the new notification replaces the old one on the device. */
  tag: string;
}

export type PushOutcome =
  /** The push service accepted the message (it is not proof the phone showed it). */
  | { ok: true; status: number }
  /** gone: the subscription no longer exists (404/410), it must be deactivated. */
  | { ok: false; status: number; gone: boolean; retryable: boolean };

/** Sends one encrypted push message. Never throws for HTTP errors. */
export async function sendPush(
  target: PushTarget,
  message: PushMessage,
  vapid: VapidKeys,
  opts: { subject: string; ttlSeconds?: number; urgency?: 'normal' | 'high'; fetcher?: typeof fetch } = { subject: '' },
): Promise<PushOutcome> {
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), target.keys);
  const headers: Record<string, string> = {
    authorization: await vapidAuthorization(target.endpoint, vapid, opts.subject),
    'content-encoding': 'aes128gcm',
    'content-type': 'application/octet-stream',
    ttl: String(opts.ttlSeconds ?? 2 * 24 * 3600),
    urgency: opts.urgency ?? 'high',
  };
  // Topic (≤ 32 URL-safe chars): a newer message with the same topic replaces
  // one still waiting on the push service (e.g. phone switched off).
  const topic = message.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  if (topic) headers['topic'] = topic;
  const res = await (opts.fetcher ?? fetch)(target.endpoint, { method: 'POST', headers, body });
  if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
  return {
    ok: false,
    status: res.status,
    gone: res.status === 404 || res.status === 410,
    retryable: res.status === 429 || res.status >= 500,
  };
}

// ---------------------------------------------------------------- endpoints

/**
 * Push services of the browsers that support Web Push. A subscription whose
 * endpoint is anywhere else is refused: the Worker only ever sends requests
 * to these hosts (no request to an address chosen by a client).
 */
const PUSH_HOSTS: RegExp[] = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge (Android), Samsung Internet, Opera
  /^(.+\.)?push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari (macOS, iPhone/iPad from iOS 16.4)
  /^(.+\.)?push\.apple\.com$/,
  /^(.+\.)?notify\.windows\.com$/, // Edge on Windows
];

/**
 * True when `endpoint` is an https URL of a known push service.
 * `testOrigin` (local tests only, never set in production: see
 * scripts/check-production.mjs) also allows one local fake push service.
 */
export function allowedEndpoint(endpoint: string, testOrigin = ''): boolean {
  if (typeof endpoint !== 'string' || endpoint.length > 1024) return false;
  const u = URL.parse(endpoint);
  if (!u) return false;
  if (testOrigin && u.origin === testOrigin) return true;
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  return PUSH_HOSTS.some((re) => re.test(u.hostname));
}

/** "fcm.googleapis.com" etc., for logs and the device list (never the full endpoint). */
export function endpointService(endpoint: string): string {
  const h = URL.parse(endpoint)?.hostname ?? '';
  if (h === 'fcm.googleapis.com') return 'Google (Chrome / Android)';
  if (h.endsWith('mozilla.com')) return 'Mozilla (Firefox)';
  if (h.endsWith('apple.com')) return 'Apple (Safari / iPhone)';
  if (h.endsWith('windows.com')) return 'Microsoft (Edge / Windows)';
  return h || 'inconnu';
}
