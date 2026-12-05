/**
 * Administrator identity: Cloudflare Access (Zero Trust, free plan).
 *
 * Cloudflare Access sits in front of /admin and /api/admin and lets in only
 * the authorised email (one-time code sent by email). On every request it
 * forwards a signed JWT in the `Cf-Access-Jwt-Assertion` header. We verify that
 * token ourselves on EVERY protected request (signature, issuer, audience,
 * expiry and email) and never trust anything else the client sends: this also
 * protects routes that Access does not cover (e.g. the *.workers.dev URL).
 *
 * Configuration (wrangler.jsonc vars, filled at deployment):
 *   ACCESS_TEAM_DOMAIN  e.g. "ohproclim.cloudflareaccess.com"
 *   ACCESS_AUD          the Access application's "Application Audience (AUD) tag"
 *   ADMIN_EMAIL         the authorised administrator e-mail, or up to 3
 *                       separated by commas (e.g. the director and a tester)
 * Missing configuration = access denied (fail closed).
 *
 * Local development only: when ACCESS_TEAM_DOMAIN is empty AND the request is
 * made to localhost, `DEV_ADMIN_EMAIL` from .dev.vars is accepted instead of a
 * token. It can never apply in production (real host name, Access configured).
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface AccessConfig {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ADMIN_EMAIL?: string;
  DEV_ADMIN_EMAIL?: string;
}

export interface Admin {
  email: string;
  /** true only for the localhost development bypass. */
  dev: boolean;
}

export type AccessResult = { ok: true; admin: Admin } | { ok: false; reason: string };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function teamOrigin(domain: string): string {
  const host = domain.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return `https://${host}`;
}

const jwksCache = new Map<string, JWTVerifyGetKey>();
function remoteJwks(origin: string): JWTVerifyGetKey {
  let jwks = jwksCache.get(origin);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${origin}/cdn-cgi/access/certs`));
    jwksCache.set(origin, jwks);
  }
  return jwks;
}

const normEmail = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '');

/** "a@x.com, B@y.com" → ["a@x.com", "b@y.com"] (at most 3, empty entries ignored). */
export function adminEmailList(v: unknown): string[] {
  return typeof v === 'string' ? v.split(',').map(normEmail).filter((e) => e.includes('@')).slice(0, 3) : [];
}

/** Token from the header Access adds, or from its cookie as a fallback. */
export function accessToken(request: Request): string | null {
  const header = request.headers.get('cf-access-jwt-assertion');
  if (header) return header.trim();
  const cookie = request.headers.get('cookie') ?? '';
  const m = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(cookie);
  return m?.[1] ? decodeURIComponent(m[1]) : null;
}

export async function verifyAdmin(
  request: Request,
  config: AccessConfig,
  /** Injected in tests; defaults to the team's public keys. */
  keys?: JWTVerifyGetKey,
): Promise<AccessResult> {
  const team = (config.ACCESS_TEAM_DOMAIN ?? '').trim();
  const aud = (config.ACCESS_AUD ?? '').trim();
  const adminEmails = adminEmailList(config.ADMIN_EMAIL);

  if (!team) {
    const host = new URL(request.url).hostname;
    const devEmail = normEmail(config.DEV_ADMIN_EMAIL);
    if (devEmail && !aud && LOCAL_HOSTS.has(host)) return { ok: true, admin: { email: devEmail, dev: true } };
    return { ok: false, reason: 'access-not-configured' };
  }
  if (!aud || !adminEmails.length) return { ok: false, reason: 'access-not-configured' };

  const token = accessToken(request);
  if (!token) return { ok: false, reason: 'missing-token' };

  try {
    const origin = teamOrigin(team);
    const { payload } = await jwtVerify(token, keys ?? remoteJwks(origin), {
      issuer: origin,
      audience: aud,
      algorithms: ['RS256'],
      clockTolerance: 30,
    });
    const email = normEmail(payload['email']);
    if (!email || !adminEmails.includes(email)) return { ok: false, reason: 'not-authorised' };
    return { ok: true, admin: { email, dev: false } };
  } catch {
    return { ok: false, reason: 'invalid-token' };
  }
}

/**
 * CSRF protection for state-changing admin requests: the browser must say the
 * request comes from our own pages (Origin, and Sec-Fetch-Site when sent), and
 * the body must be JSON or a file upload (not a plain HTML form post).
 */
export function checkSameOrigin(request: Request): boolean {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (!origin || origin !== url.origin) return false;
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  if (request.method === 'DELETE') return true;
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  return type.startsWith('application/json') || type.startsWith('multipart/form-data');
}
