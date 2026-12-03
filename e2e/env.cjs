/**
 * Shared settings for the browser tests (see scripts/e2e.mjs, docs/TESTING.md).
 * The runner sets these; defaults suit a `wrangler dev` already running on 8787.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
/** chromium (default), firefox or webkit (Safari's engine): E2E_BROWSER. */
const BROWSER = process.env.E2E_BROWSER || 'chromium';
const B = process.env.E2E_BASE || 'http://localhost:8787';
const IN = (process.env.E2E_INPUTS || path.join(root, '.e2e', 'inputs')) + '/';
const TMP = (process.env.E2E_TMP || fs.mkdtempSync(path.join(os.tmpdir(), 'ohproclim-e2e-'))) + '/';
/** Screenshot folder for one suite (created). */
const shots = (suite) => {
  const d = path.join(process.env.E2E_SHOTS || path.join(root, '.e2e', 'shots'), suite) + '/';
  fs.mkdirSync(d, { recursive: true });
  return d;
};
/** Local stand-in for Cloudflare Turnstile (the real script cannot load in tests). */
const FAKE_TURNSTILE = `(function(){var n=0;window.turnstile={render:function(el,o){var id='w'+(++n);el.innerHTML='';var d=document.createElement('div');d.textContent='Turnstile (simulation locale) ✓';d.style.cssText='border:1px solid #c9d3e0;border-radius:8px;padding:20px 16px;font:14px system-ui;color:#475569;background:#f6f8fb';el.appendChild(d);setTimeout(function(){o.callback&&o.callback('XXXX.DUMMY.TOKEN.XXXX')},300);window.__ts=o;return id},reset:function(){setTimeout(function(){window.__ts&&window.__ts.callback('XXXX.DUMMY.TOKEN.XXXX')},300)},getResponse:function(){return ''}};var m=/onload=([a-zA-Z]+)/.exec(document.getElementById('cf-turnstile-js').src);m&&window[m[1]]&&window[m[1]]()})();`;
const turnstileStub = (ctxOrPage) => ctxOrPage.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
/** Wrangler flags for the local data used by the test server. */
const LOCAL = process.env.E2E_PERSIST ? `--local --persist-to "${process.env.E2E_PERSIST}"` : '--local';
const sharp = () => require(require.resolve('sharp', { paths: [root] }));

module.exports = { BROWSER, LOCAL, FAKE_TURNSTILE, B, IN, TMP, shots, turnstileStub, sharp, root };
