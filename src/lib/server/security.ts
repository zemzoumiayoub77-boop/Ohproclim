/**
 * Security rules shared by the middleware and the tests (Phase 9).
 */
import type { Limit } from '@/lib/server/rate-limit';

export const isAdminPath = (p: string) => p === '/admin' || p.startsWith('/admin/');
export const isAdminApi = (p: string) => p === '/api/admin' || p.startsWith('/api/admin/');
export const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Changes allowed per administrator. Generous for normal work (a project with
 * 30 photos is about 35 changes) but stops a runaway script or a stolen
 * session from rewriting the whole site in seconds.
 */
export const ADMIN_WRITE_LIMITS: Limit[] = [
  { action: 'admin-write-10m', max: 300, windowSeconds: 600 },
  { action: 'admin-write-day', max: 2000, windowSeconds: 86_400 },
];

const TURNSTILE = 'https://challenges.cloudflare.com';

/** Origin of the media URL ('' when it is a relative path like /media). */
export function mediaOrigin(mediaBase: string): string {
  try {
    return /^https?:\/\//.test(mediaBase) ? new URL(mediaBase).origin : '';
  } catch {
    return '';
  }
}

/**
 * Content-Security-Policy. The site loads code only from itself (plus the
 * Turnstile anti-robot check on public pages), images only from itself and
 * the media domain, sends data only to itself and can never be framed.
 * 'unsafe-inline' is kept for scripts and styles because Astro and Tailwind
 * emit small inline blocks; every other source is still blocked.
 */
export function contentSecurityPolicy(opts: { admin: boolean; mediaBase: string; https: boolean }): string {
  const media = mediaOrigin(opts.mediaBase);
  const ext = (...xs: string[]) => xs.filter(Boolean).join(' ');
  const d = [
    "default-src 'self'",
    `script-src ${ext("'self'", "'unsafe-inline'", opts.admin ? '' : TURNSTILE)}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src ${ext("'self'", 'data:', 'blob:', media)}`,
    "font-src 'self' data:",
    "connect-src 'self'",
    `frame-src ${opts.admin ? "'none'" : TURNSTILE}`,
    // The admin app (PWA) has one service worker, /pwa/admin-sw.js (same origin).
    `worker-src ${opts.admin ? "'self'" : "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (opts.https) d.push('upgrade-insecure-requests');
  return d.join('; ');
}

/** Headers added to every page and API response served by the Worker. */
export function securityHeaders(opts: { admin: boolean; mediaBase: string; https: boolean }): Record<string, string> {
  const h: Record<string, string> = {
    'content-security-policy': contentSecurityPolicy(opts),
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': opts.admin ? 'same-origin' : 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
  };
  // HTTPS only, for one year, this host only (subdomains such as webmail are
  // not forced). Not sent on http://localhost.
  if (opts.https) h['strict-transport-security'] = 'max-age=31536000';
  if (opts.admin) {
    h['cache-control'] = 'no-store';
    h['x-robots-tag'] = 'noindex, nofollow';
  }
  return h;
}

export function withHeaders(res: Response, headers: Record<string, string>): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
  return out;
}
