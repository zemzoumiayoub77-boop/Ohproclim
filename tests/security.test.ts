/**
 * Phase 9: security checks.
 *  - static audit of the source: every route is server-rendered (so the
 *    middleware guard always runs), every admin change goes through `handle`
 *    and is described in the admin log, public write APIs check the origin,
 *    and SQL is never built from variable text (prepared statements only);
 *  - the admin log, the admin rate limit and the security headers.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { describeAdminAction, listAdminLog, logAdminAction } from '@/lib/server/admin-log';
import { consume } from '@/lib/server/rate-limit';
import { ADMIN_WRITE_LIMITS, contentSecurityPolicy, isAdminApi, isAdminPath, securityHeaders } from '@/lib/server/security';
import { testDb } from './helpers/d1-sqlite';

const ROOT = join(import.meta.dirname, '..');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const rel = (p: string) => relative(ROOT, p).split(sep).join('/');
const read = (p: string) => readFileSync(p, 'utf8');

const PAGES = walk(join(ROOT, 'src/pages')).filter((p) => /\.(astro|ts)$/.test(p));
const API = PAGES.filter((p) => rel(p).startsWith('src/pages/api/'));
const ADMIN_API = API.filter((p) => rel(p).startsWith('src/pages/api/admin/'));
const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** src/pages/api/admin/faqs/[id].ts -> /api/admin/faqs/1 */
const urlOf = (p: string) =>
  '/' +
  rel(p)
    .replace(/^src\/pages\//, '')
    .replace(/\.(astro|ts)$/, '')
    .replace(/\/index$/, '')
    .replace(/\[[^\]]+\]/g, '1');
const methodsOf = (src: string) => WRITE_METHODS.filter((m) => new RegExp(`export const ${m}\\b`).test(src));

describe('route audit', () => {
  it('finds the routes', () => {
    expect(ADMIN_API.length).toBeGreaterThanOrEqual(10);
    expect(PAGES.some((p) => rel(p) === 'src/pages/admin/index.astro')).toBe(true);
  });

  it('every page and API is rendered on the server, so the middleware guard always runs', () => {
    const prerendered = PAGES.filter((p) => !/export const prerender = false/.test(read(p))).map(rel);
    expect(prerendered).toEqual([]);
  });

  it('admin pages and APIs are all matched by the access guard', () => {
    for (const p of PAGES.filter((x) => /src\/pages\/(api\/)?admin\//.test(rel(x)))) {
      const url = urlOf(p);
      expect(isAdminPath(url) || isAdminApi(url), url).toBe(true);
    }
    expect(isAdminPath('/administration')).toBe(false);
    expect(isAdminApi('/api/administrator')).toBe(false);
  });

  it('every admin change goes through handle() and has a clear label in the admin log', () => {
    let writes = 0;
    for (const p of ADMIN_API) {
      const src = read(p);
      for (const m of methodsOf(src)) {
        writes++;
        expect(new RegExp(`export const ${m}: APIRoute = \\(?[a-z{} ]*\\)? =>\\s*handle\\(`).test(src), `${rel(p)} ${m} uses handle()`).toBe(true);
        const label = describeAdminAction(m, urlOf(p));
        expect(label.startsWith(m), `${rel(p)} ${m} has a label`).toBe(false);
      }
    }
    expect(writes).toBeGreaterThanOrEqual(18);
  });

  it('only the expected public APIs exist, and their writes check the origin', () => {
    const publicApi = API.filter((p) => !ADMIN_API.includes(p)).map(rel).sort();
    expect(publicApi).toEqual(['src/pages/api/health.ts', 'src/pages/api/quotes.ts', 'src/pages/api/reviews.ts']);
    for (const p of publicApi) {
      const src = read(join(ROOT, p));
      if (methodsOf(src).length) expect(src, p).toMatch(/if \(!checkSameOrigin\(request\)\) return fail\(403/);
    }
  });
});

describe('browser code never imports server code', () => {
  it('React islands and page scripts only import types from src/lib/server', () => {
    const problems: string[] = [];
    const client = walk(join(ROOT, 'src')).filter((p) => /\.tsx$/.test(p));
    for (const p of client) {
      for (const m of read(p).matchAll(/^import (?!type )[^;]*from '(@\/lib\/server[^']*|cloudflare:workers)'/gm)) problems.push(`${rel(p)}: ${m[0]}`);
    }
    for (const p of walk(join(ROOT, 'src')).filter((x) => x.endsWith('.astro'))) {
      for (const block of read(p).matchAll(/<script(?![^>]*is:inline)[^>]*>([\s\S]*?)<\/script>/g)) {
        if (/@\/lib\/server|cloudflare:workers/.test(block[1]!)) problems.push(`${rel(p)}: <script> imports server code`);
      }
    }
    expect(client.length).toBeGreaterThan(5);
    expect(problems).toEqual([]);
  });
});

describe('SQL audit: prepared statements only', () => {
  // Constants holding fixed SQL text (column lists, SELECT ... FROM ...).
  const FIXED = new Set(['SELECT', 'SERVICE_SELECT', 'FAQ_SELECT', 'PROJECT_SELECT', 'SERVICE_COLUMNS', 'IMAGE_SELECT', 'REVIEW_SELECT']);
  const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'scripts'))].filter((p) => /\.(ts|astro|mjs)$/.test(p));

  it('no SQL text is built from variables', () => {
    const problems: string[] = [];
    for (const p of files) {
      const src = read(p);
      for (const m of src.matchAll(/\.prepare\(\s*`([^`]*)`/g)) {
        for (const [, expr] of m[1]!.matchAll(/\$\{([^}]*)\}/g)) {
          if (!FIXED.has(expr!.trim())) problems.push(`${rel(p)}: \${${expr}}`);
        }
      }
      for (const m of src.matchAll(/\.prepare\(\s*([^`'"\s)][^,)]*)\)/g)) {
        // Lookups into fixed per-table SQL text (SORT_SQL, backup SELECT_ALL, invoice/devis DOC_SQL).
        if (!/^(SORT_SQL\[table\]\.(list|set)|SELECT_ALL\[t\]|DOC_SQL\[kind\]\.\w+|sql|s)$/.test(m[1]!.trim())) problems.push(`${rel(p)}: prepare(${m[1]})`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('the allowed SQL constants are fixed text', () => {
    for (const p of files) {
      for (const m of read(p).matchAll(/^(?:export )?const (\w+)\s*=\s*([`'"])/gm)) {
        if (!FIXED.has(m[1]!)) continue;
        const start = m.index! + m[0].length;
        const end = read(p).indexOf(m[2]!, start);
        expect(read(p).slice(start, end), `${rel(p)} ${m[1]}`).not.toMatch(/\$\{/);
      }
    }
  });
});

describe('admin log', () => {
  it('labels the changes in French with the item number', () => {
    expect(describeAdminAction('PUT', '/api/admin/services/4')).toBe('Service modifié (n° 4)');
    expect(describeAdminAction('DELETE', '/api/admin/projects/12/images/7')).toBe('Photo de réalisation supprimée (n° 12)');
    expect(describeAdminAction('PUT', '/api/admin/company')).toBe('Informations de l’entreprise modifiées');
    expect(describeAdminAction('POST', '/api/admin/unknown')).toBe('POST /api/admin/unknown');
  });

  it('records changes, newest first, and forgets entries older than 12 months', async () => {
    const { d1, raw } = testDb();
    raw.exec("INSERT INTO admin_log (created_at, email, method, path, label, status) VALUES ('2020-01-01T00:00:00Z', 'old@example.com', 'PUT', '/api/admin/company', 'x', 200)");
    await logAdminAction(d1, { email: 'admin@example.com', method: 'POST', path: '/api/admin/faqs', status: 201 });
    await logAdminAction(d1, { email: 'admin@example.com', method: 'PUT', path: '/api/admin/faqs/3', status: 200 });
    const log = await listAdminLog(d1);
    expect(log.map((e) => e.label)).toEqual(['Question FAQ modifiée (n° 3)', 'Question FAQ ajoutée']);
    expect(log.every((e) => e.email === 'admin@example.com')).toBe(true);
  });

  it('refuses malformed rows (database checks)', () => {
    const { raw } = testDb();
    expect(() => raw.exec("INSERT INTO admin_log (email, method, path, label, status) VALUES ('a', 'GET', '/x', 'x', 200)")).toThrow();
  });
});

describe('admin rate limit', () => {
  it('allows normal work, then blocks a burst of changes', async () => {
    const { d1 } = testDb();
    const t = 1_800_000_000;
    let allowed = 0;
    for (let i = 0; i < 320; i++) if (await consume(d1, 'admin:a@example.com', ADMIN_WRITE_LIMITS, t)) allowed++;
    expect(allowed).toBe(300);
    expect(await consume(d1, 'admin:a@example.com', ADMIN_WRITE_LIMITS, t + 601)).toBe(true);
  });
});

describe('security headers', () => {
  it('public pages: Turnstile allowed, nothing else from outside', () => {
    const csp = contentSecurityPolicy({ admin: false, mediaBase: 'https://media.ohproclim.com', https: true });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(csp).toContain('frame-src https://challenges.cloudflare.com');
    expect(csp).toContain("img-src 'self' data: blob: https://media.ohproclim.com");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('admin: no third-party script or frame, never cached or indexed', () => {
    const h = securityHeaders({ admin: true, mediaBase: '/media', https: true });
    expect(h['content-security-policy']).not.toContain('challenges.cloudflare.com');
    expect(h['content-security-policy']).toContain("frame-src 'none'");
    expect(h['cache-control']).toBe('no-store');
    expect(h['x-robots-tag']).toBe('noindex, nofollow');
    expect(h['strict-transport-security']).toBe('max-age=31536000');
    expect(h['x-frame-options']).toBe('DENY');
  });

  it('local http: no HSTS and no upgrade of requests', () => {
    const h = securityHeaders({ admin: false, mediaBase: '/media', https: false });
    expect(h['strict-transport-security']).toBeUndefined();
    expect(h['content-security-policy']).not.toContain('upgrade-insecure-requests');
    expect(h['cache-control']).toBeUndefined();
  });
});
