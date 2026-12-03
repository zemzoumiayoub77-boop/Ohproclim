/**
 * Runs on every server-rendered request (all pages and APIs).
 *  - Every response gets the security headers (src/lib/server/security.ts).
 *  - ohproclim.com and addresses of the old site redirect permanently (301)
 *    to www.ohproclim.com and the matching new page (src/lib/seo.ts).
 *  - /admin/*      pages: Cloudflare Access identity required, else 403 page.
 *  - /api/admin/*  APIs:  identity required (401 JSON); for every
 *                  state-changing method: same-origin JSON/upload request
 *                  (CSRF protection, 403), per-admin rate limit (429), and
 *                  the change is written to the admin log once it succeeds.
 * Admin responses are never cached or indexed and cannot be framed.
 */
import { defineMiddleware } from 'astro:middleware';
import { checkSameOrigin, verifyAdmin } from '@/lib/server/access';
import { logAdminAction } from '@/lib/server/admin-log';
import { getDb, getEnv } from '@/lib/server/env';
import { canonicalHostRedirect, legacyRedirect } from '@/lib/seo';
import { consume } from '@/lib/server/rate-limit';
import { ADMIN_WRITE_LIMITS, isAdminApi, isAdminPath, SAFE_METHODS, securityHeaders, withHeaders } from '@/lib/server/security';

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const DENIED_PAGE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Accès refusé · O&amp;H PRO CLIM</title>
<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#0a1b33;line-height:1.6">
<h1 style="font-size:1.5rem">Accès réservé</h1>
<p>Cette page est réservée à l’administrateur du site. Connectez-vous avec l’adresse e-mail autorisée.</p>
<p><a href="/" style="color:#17689e">Retour au site</a></p></body></html>`;

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const page = isAdminPath(pathname);
  const api = isAdminApi(pathname);
  const env = getEnv();
  const headers = securityHeaders({
    admin: page || api,
    mediaBase: String(env.MEDIA_BASE_URL ?? ''),
    https: context.url.protocol === 'https:',
  });

  if (context.isPrerendered) return next();

  const moved = canonicalHostRedirect(context.url, String(env.PUBLIC_SITE_URL ?? '')) ?? legacyRedirect(pathname);
  if (moved) {
    return withHeaders(new Response(null, { status: 301, headers: { location: moved, 'cache-control': 'public, max-age=86400' } }), headers);
  }
  if (!(page || api)) return withHeaders(await next(), headers);

  const method = context.request.method;
  const result = await verifyAdmin(context.request, {
    ACCESS_TEAM_DOMAIN: String(env.ACCESS_TEAM_DOMAIN ?? ''),
    ACCESS_AUD: String(env.ACCESS_AUD ?? ''),
    ADMIN_EMAIL: String(env.ADMIN_EMAIL ?? ''),
    DEV_ADMIN_EMAIL: String((env as { DEV_ADMIN_EMAIL?: string }).DEV_ADMIN_EMAIL ?? ''),
  });

  if (!result.ok) {
    console.warn(`[admin] access denied (${result.reason}) ${method} ${pathname}`);
    return withHeaders(
      api
        ? json(401, 'Session expirée ou accès non autorisé. Rechargez la page pour vous reconnecter.')
        : new Response(DENIED_PAGE, { status: 403, headers: { 'content-type': 'text/html; charset=utf-8' } }),
      headers,
    );
  }
  context.locals.admin = result.admin;

  const write = api && !SAFE_METHODS.has(method);
  if (!write) return withHeaders(await next(), headers);

  if (!checkSameOrigin(context.request)) {
    console.warn(`[admin] cross-origin request refused ${method} ${pathname}`);
    return withHeaders(json(403, 'Requête refusée (origine non vérifiée).'), headers);
  }

  const db = getDb();
  if (!(await consume(db, `admin:${result.admin.email}`, ADMIN_WRITE_LIMITS))) {
    console.warn(`[admin] rate limit reached ${method} ${pathname}`);
    return withHeaders(json(429, 'Trop de modifications en peu de temps. Patientez quelques minutes puis réessayez.'), headers);
  }

  const res = await next();
  if (res.status < 400) {
    try {
      await logAdminAction(db, { email: result.admin.email, method, path: pathname, status: res.status });
    } catch (err) {
      // The change itself succeeded: a logging problem must not hide it.
      console.error('[admin] could not write the admin log', err);
    }
  }
  return withHeaders(res, headers);
});
