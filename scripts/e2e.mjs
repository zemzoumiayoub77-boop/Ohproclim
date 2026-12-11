#!/usr/bin/env node
/**
 * Full browser test run on a fresh, throw-away copy of the site.
 *
 *   npm run test:e2e                     everything (build + all suites)
 *   npm run test:e2e -- --no-build       reuse the current dist/
 *   npm run test:e2e -- sweep reviews    only these suites
 *   npm run test:e2e -- --keep           keep the temporary data folder
 *   npm run test:e2e -- --serve          only start the test servers (look at the site
 *                                        on http://localhost:8799), stop with Ctrl+C
 *
 * What it does:
 *  1. builds the site (unless --no-build);
 *  2. creates an EMPTY local database and storage in a temporary folder, and loads
 *     the migrated content into it (migrations + the 10 legacy projects, 13 photos):
 *     your own local data (.wrangler/) is never touched;
 *  3. starts two local servers on that copy:
 *     - "open":   the admin is reachable without Cloudflare Access (localhost
 *                 development sign-in), to test what the director does;
 *     - "locked": configured like production (Access required), to test that
 *                 nobody else can do it; its Turnstile key is Cloudflare's
 *                 "always fails" test key, so the forms behave as for a robot;
 *  4. runs the suites one after the other, and prints a summary.
 * Logs and screenshots: .e2e/ (ignored by Git). Details: docs/TESTING.md.
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('--'));
const OPEN = 'http://localhost:8799';
const LOCKED = 'http://localhost:8798';

// Order matters a little: read-only checks first, then the suites that change data.
const SUITES = [
  { name: 'seo', run: ['node', 'e2e/seo.cjs'] },
  { name: 'sweep', run: ['node', 'e2e/sweep.cjs'] },
  { name: 'csp', run: ['node', 'e2e/csp.cjs'] },
  { name: 'design', run: ['node', 'e2e/design.cjs'] },
  { name: 'visual', run: ['node', 'e2e/visual.cjs'] },
  { name: 'projects', run: ['node', 'e2e/projects.cjs'] },
  { name: 'media', run: ['node', 'e2e/media.cjs'] },
  { name: 'reviews', run: ['node', 'e2e/reviews.cjs'] },
  { name: 'quotes', run: ['node', 'e2e/quotes.cjs'] },
  { name: 'admin', run: ['node', 'e2e/admin.cjs'] },
  { name: 'invoices', run: ['node', 'e2e/invoices.cjs'] },
  { name: 'responsive', run: ['node', 'e2e/responsive.cjs'] },
  { name: 'ai', run: ['node', 'e2e/ai.cjs'] },
  { name: 'push', run: ['node', 'e2e/push.cjs'] },
  { name: 'backup', run: ['node', 'e2e/backup.cjs'] },
  { name: 'security-open', run: ['node', 'scripts/security-smoke.mjs', 'open', OPEN] },
  { name: 'security-locked', run: ['node', 'scripts/security-smoke.mjs', 'locked', LOCKED], locked: true },
  { name: 'spam', run: ['node', 'e2e/spam.cjs'], locked: true },
  { name: 'bundle', run: ['node', 'scripts/check-client-bundle.mjs', '--pages', OPEN] },
].filter((s) => !only.length || only.includes(s.name));
if (!SUITES.length) {
  console.error(`Unknown suite. Available: seo sweep csp design visual projects media reviews quotes admin push backup security-open security-locked spam bundle`);
  process.exit(2);
}

const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', ...opts });
const step = (t) => console.log(`\n▸ ${t}`);

const out = join(root, '.e2e');
rmSync(join(out, 'shots'), { recursive: true, force: true });
mkdirSync(join(out, 'logs'), { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'ohproclim-e2e-data-'));
const servers = [];

/**
 * The built config (dist/server/wrangler.json) without `routes`. With a route,
 * `wrangler dev` gives every request the route's host name (v2.ohproclim.com):
 * the dev sign-in (localhost only) would be refused, and the seo suite could not
 * simulate www / ohproclim.com with a Host header. Written next to the original
 * so its relative paths stay valid.
 */
function testConfig(port, vars = {}) {
  const built = join(root, 'dist', 'server', 'wrangler.json');
  const cfg = JSON.parse(readFileSync(built, 'utf8'));
  delete cfg.routes;
  delete cfg.route;
  // Workers AI has no local version (wrangler would ask for a Cloudflare
  // login): the tests use the fake answers of src/lib/server/ai.ts.
  delete cfg.ai;
  vars = { AI_FAKE: '1', ...vars };
  // Values that `--var KEY:VALUE` cannot carry (JSON with colons).
  cfg.vars = { ...(cfg.vars ?? {}), ...vars };
  const file = join(root, 'dist', 'server', `wrangler.e2e-${port}.json`);
  writeFileSync(file, JSON.stringify(cfg));
  return file;
}

/**
 * Web Push in tests: a VAPID key made for this run only (never a real key),
 * and the local fake push service of e2e/push.cjs (PUSH_TEST_ORIGIN is
 * refused by check-production, it can never reach production).
 */
const PUSH_PORT = 8797;
async function testVapid() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { d, x, y } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return JSON.stringify({ kty: 'EC', crv: 'P-256', d, x, y });
}

async function startServer(url, extra, log, configVars = {}) {
  const port = new URL(url).port;
  const vars = {
    // Cloudflare's official always-pass Turnstile TEST secret, and test-only values.
    TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    IP_HASH_SALT: randomBytes(16).toString('hex'),
    MEDIA_BASE_URL: '/media',
    ...extra,
  };
  const a = ['wrangler', 'dev', '--config', testConfig(port, configVars), '--port', port, '--inspector-port', String(Number(port) + 1000), '--persist-to', data, '--log-level', 'warn'];
  for (const [k, v] of Object.entries(vars)) a.push('--var', `${k}:${v}`);
  const p = spawn('npx', a, { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const f = createWriteStream(join(out, 'logs', log));
  p.stdout.pipe(f);
  p.stderr.pipe(f);
  servers.push(p);
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${url}/fr/`)).status === 200) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`The test server on ${url} did not start (see .e2e/logs/${log}).`);
}

function stopServers() {
  for (const p of servers) {
    try {
      process.kill(-p.pid, 'SIGTERM');
    } catch {
      // already stopped
    }
  }
}
process.on('SIGINT', () => {
  stopServers();
  process.exit(130);
});

const results = [];
try {
  if (!args.includes('--no-build')) {
    step('Build');
    run('npm', ['run', 'build'], { stdio: ['ignore', 'ignore', 'inherit'] });
  }
  step(`Fresh test data in ${data}`);
  run('node', ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'scripts/migrate-legacy.ts', '--local', '--persist-to', data], { stdio: ['ignore', 'ignore', 'inherit'] });
  run('node', ['e2e/make-inputs.mjs', join(out, 'inputs')]);

  step('Start the test servers');
  if (SUITES.some((s) => !s.locked)) await startServer(OPEN, { DEV_ADMIN_EMAIL: 'admin@localhost', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' }, 'server-open.log', {
      VAPID_PRIVATE_KEY: await testVapid(),
      PUSH_TEST_ORIGIN: `http://localhost:${PUSH_PORT}`,
    });
  if (SUITES.some((s) => s.locked))
    await startServer(
      LOCKED,
      { ACCESS_TEAM_DOMAIN: 'ohproclim-test.cloudflareaccess.com', ACCESS_AUD: 'a'.repeat(64), ADMIN_EMAIL: 'admin@example.com', DEV_ADMIN_EMAIL: '', TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA' },
      'server-locked.log',
    );

  if (args.includes('--serve')) {
    console.log(`\nTest site: ${OPEN}/fr/  (admin: ${OPEN}/admin). Ctrl+C to stop.`);
    await new Promise((resolve) => process.once('SIGINT', resolve).once('SIGTERM', resolve));
    SUITES.length = 0;
  }
  for (const s of SUITES) {
    process.stdout.write(`\n▸ ${s.name.padEnd(16)}`);
    const t0 = Date.now();
    const log = join(out, 'logs', `${s.name}.log`);
    const code = await new Promise((resolve) => {
      const p = spawn(s.run[0], s.run.slice(1), {
        cwd: root,
        env: { ...process.env, E2E_BASE: s.locked ? LOCKED : OPEN, E2E_INPUTS: join(out, 'inputs'), E2E_SHOTS: join(out, 'shots'), E2E_PERSIST: data, E2E_PUSH_PORT: String(PUSH_PORT), E2E_TMP: mkdtempSync(join(tmpdir(), 'ohproclim-e2e-tmp-')) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const f = createWriteStream(log);
      let last = '';
      const keep = (b) => {
        const lines = String(b).trim().split('\n').filter(Boolean);
        if (lines.length) last = lines.at(-1);
      };
      p.stdout.on('data', keep);
      p.stdout.pipe(f);
      p.stderr.pipe(f);
      p.on('close', (c) => {
        s.last = last;
        f.end(() => resolve(c));
      });
    });
    const secs = ((Date.now() - t0) / 1000).toFixed(0);
    results.push({ name: s.name, ok: code === 0, secs });
    process.stdout.write(`${code === 0 ? '✓ passed' : '✗ FAILED'} (${secs} s)  ${code === 0 ? s.last.slice(0, 90) : `see .e2e/logs/${s.name}.log`}`);
    if (code !== 0) {
      // The end of the log usually says why.
      const lines = readFileSync(log, 'utf8').trim().split('\n');
      process.stdout.write('\n' + lines.slice(-15).map((l) => `      │ ${l.slice(0, 220)}`).join('\n'));
    }
  }
} catch (err) {
  console.error(`\n✗ ${err.message}`);
  results.push({ name: 'setup', ok: false });
} finally {
  stopServers();
  if (!args.includes('--keep')) rmSync(data, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(`\n\n${results.length - failed.length}/${results.length} suites passed.${failed.length ? ` Failed: ${failed.map((r) => r.name).join(', ')}.` : ''} Logs and screenshots: .e2e/`);
process.exit(failed.length ? 1 : 0);
