/**
 * Cloudflare Turnstile (free anti-robot check) server-side verification.
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 *
 * Every token is checked with Cloudflare's Siteverify API (tokens are single
 * use and expire after 5 minutes). Any error = not verified (fail closed).
 *
 * Offline emulation, localhost only: Cloudflare publishes test secret keys
 * whose result is fixed ("always passes" / "always fails"). When the request
 * is made to localhost with one of those public test keys, the documented
 * result is returned without calling Cloudflare, so the form can be tested
 * without Internet access. Real secret keys are always verified online.
 */
export const TEST_SECRET_PASS = '1x0000000000000000000000000000000AA';
export const TEST_SECRET_FAIL = '2x0000000000000000000000000000000AA';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface TurnstileResult {
  ok: boolean;
  reason?: string;
}

export async function verifyTurnstile(opts: {
  secret: string;
  token: unknown;
  remoteIp: string | null;
  requestUrl: string;
  expectedHostname?: string;
  fetcher?: typeof fetch;
}): Promise<TurnstileResult> {
  const { secret, token } = opts;
  if (!secret) return { ok: false, reason: 'not-configured' };
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) return { ok: false, reason: 'missing-token' };

  const host = new URL(opts.requestUrl).hostname;
  if (LOCAL_HOSTS.has(host) && (secret === TEST_SECRET_PASS || secret === TEST_SECRET_FAIL)) {
    return secret === TEST_SECRET_PASS ? { ok: true } : { ok: false, reason: 'test-key-fail' };
  }

  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (opts.remoteIp) form.append('remoteip', opts.remoteIp);
  form.append('idempotency_key', crypto.randomUUID());

  try {
    const res = await (opts.fetcher ?? fetch)(SITEVERIFY, { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, reason: `http-${res.status}` };
    const data = (await res.json()) as { success?: boolean; hostname?: string; action?: string; 'error-codes'?: string[] };
    if (data.success !== true) return { ok: false, reason: (data['error-codes'] ?? []).join(',') || 'rejected' };
    if (opts.expectedHostname && data.hostname && data.hostname !== opts.expectedHostname) return { ok: false, reason: 'hostname-mismatch' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
