import { describe, expect, it } from 'vitest';
import {
  allowedEndpoint,
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  generateVapidKeys,
  parseVapidSecret,
  sendPush,
  validKeys,
  vapidAuthorization,
} from '@/lib/push/webpush';

// RFC 8291, Appendix A (https://www.rfc-editor.org/rfc/rfc8291#appendix-A).
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
const xy = (pub: string) => {
  const p = b64urlDecode(pub);
  return { x: b64urlEncode(p.slice(1, 33)), y: b64urlEncode(p.slice(33)) };
};

/** Receiver side of RFC 8291 (what the browser does), to check round trips. */
type Bytes = Uint8Array<ArrayBuffer>;
async function decrypt(body: Bytes, uaPrivate: JsonWebKey, uaPublic: Bytes, auth: Bytes): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const priv = await crypto.subtle.importKey('jwk', uaPrivate, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pub = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  const hk = async (s: Bytes, ikm: Bytes, info: Bytes, n: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const te = new TextEncoder();
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hk(auth, secret, info, 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('Web Push encryption (RFC 8291)', () => {
  it('matches the RFC 8291 test vector byte for byte', async () => {
    const out = await encryptPayload(new TextEncoder().encode(RFC.plaintext), { p256dh: RFC.uaPublic, auth: RFC.authSecret }, {
      salt: b64urlDecode(RFC.salt),
      senderPrivate: { d: RFC.asPrivate, ...xy(RFC.asPublic) },
    });
    expect(b64urlEncode(out)).toBe(RFC.body);
  });

  it('the browser side can decrypt a random message', async () => {
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const uaPub = new Uint8Array((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer);
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const msg = JSON.stringify({ title: 'Nouvelle demande de devis', body: 'é ع ✓', url: '/admin/quotes' });
    const body = await encryptPayload(new TextEncoder().encode(msg), { p256dh: b64urlEncode(uaPub), auth: b64urlEncode(auth) });
    expect(await decrypt(body, (await crypto.subtle.exportKey('jwk', ua.privateKey)) as JsonWebKey, uaPub, auth)).toBe(msg);
    // Two encryptions of the same message never look the same (random salt and sender key).
    const again = await encryptPayload(new TextEncoder().encode(msg), { p256dh: b64urlEncode(uaPub), auth: b64urlEncode(auth) });
    expect(b64urlEncode(again)).not.toBe(b64urlEncode(body));
  });

  it('refuses bad keys and oversized payloads', async () => {
    expect(validKeys({ p256dh: RFC.uaPublic, auth: RFC.authSecret })).toBe(true);
    expect(validKeys({ p256dh: 'abc', auth: RFC.authSecret })).toBe(false);
    expect(validKeys({ p256dh: RFC.uaPublic, auth: 'AAAA' })).toBe(false);
    expect(validKeys({ p256dh: '!!', auth: '??' })).toBe(false);
    await expect(encryptPayload(new Uint8Array(5000), { p256dh: RFC.uaPublic, auth: RFC.authSecret })).rejects.toThrow(/too large/);
  });
});

describe('VAPID (RFC 8292)', () => {
  it('signs a valid ES256 token for the push service origin', async () => {
    const keys = await generateVapidKeys();
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'https://www.ohproclim.com', 1_700_000_000_000);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(m).not.toBeNull();
    expect(m[4]).toBe(keys.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2]!)));
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_700_000_000 + 43_200, sub: 'https://www.ohproclim.com' });
    const pub = await crypto.subtle.importKey('raw', b64urlDecode(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64urlDecode(m[3]!), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });

  it('reads the secret only when it is a complete P-256 private JWK', async () => {
    const keys = await generateVapidKeys();
    const parsed = parseVapidSecret(JSON.stringify(keys.privateJwk));
    expect(parsed?.publicKey).toBe(keys.publicKey);
    expect(parseVapidSecret('')).toBeNull();
    expect(parseVapidSecret('not json')).toBeNull();
    expect(parseVapidSecret(JSON.stringify({ ...keys.privateJwk, d: undefined }))).toBeNull();
    expect(parseVapidSecret(JSON.stringify({ ...keys.privateJwk, crv: 'P-384' }))).toBeNull();
  });
});

describe('push endpoints', () => {
  it('only allows the browsers’ push services over https', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
      'https://web.push.apple.com/QGx',
      'https://wns2-par02p.notify.windows.com/w/?token=x',
    ])
      expect(allowedEndpoint(ok), ok).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evil.example/fcm.googleapis.com',
      'https://169.254.169.254/latest',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'javascript:alert(1)',
      'https://localhost:9999/push',
      '',
      'x'.repeat(2000),
    ])
      expect(allowedEndpoint(bad), bad).toBe(false);
    // Local tests only.
    expect(allowedEndpoint('http://localhost:9999/push/1', 'http://localhost:9999')).toBe(true);
  });

  it('reports gone and retryable answers from the push service', async () => {
    const keys = await generateVapidKeys();
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const target = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: b64urlEncode((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer), auth: b64urlEncode(new Uint8Array(16)) } };
    const msg = { title: 't', body: 'b', url: '/admin', tag: 'quote-1' };
    const seen: Request[] = [];
    const answer = (status: number) => (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Request(input, init));
      return new Response(null, { status });
    }) as typeof fetch;
    expect(await sendPush(target, msg, keys, { subject: 'https://www.ohproclim.com', fetcher: answer(201) })).toEqual({ ok: true, status: 201 });
    expect(await sendPush(target, msg, keys, { subject: 's', fetcher: answer(410) })).toMatchObject({ ok: false, gone: true, retryable: false });
    expect(await sendPush(target, msg, keys, { subject: 's', fetcher: answer(503) })).toMatchObject({ ok: false, gone: false, retryable: true });
    expect(await sendPush(target, msg, keys, { subject: 's', fetcher: answer(400) })).toMatchObject({ ok: false, gone: false, retryable: false });
    const r = seen[0]!;
    expect(r.headers.get('content-encoding')).toBe('aes128gcm');
    expect(r.headers.get('topic')).toBe('quote-1');
    expect(r.headers.get('ttl')).toBe('172800');
    expect(r.headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
  });
});
