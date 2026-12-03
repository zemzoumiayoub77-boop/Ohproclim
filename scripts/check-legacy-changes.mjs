#!/usr/bin/env node
/**
 * READ-ONLY. Lists what changed on the OLD site (Firebase) since the Phase 0
 * export of 2026-12-03, so nothing added by customers or the director in
 * the meantime is lost at the switch to the new site (docs/DEPLOYMENT.md §7).
 *
 *   npm run check:legacy
 *
 * It reads the same public data as the old site's own pages (projects
 * "realisations" and visible reviews "avis") through Firestore's public REST API,
 * with no key and no sign-in, and compares it with backups/2026-12-03/firestore/.
 * It never writes anything to Firebase. Hidden reviews cannot be read this way
 * (they are not public): check them in the old admin page, as in Phase 0.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = 'https://firestore.googleapis.com/v1/projects/ohproclim/databases/default/documents:runQuery';
const root = fileURLToPath(new URL('..', import.meta.url));

/** Firestore REST value → plain value. */
export function plain(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)]));
  return v;
}

/** runQuery result → Map id → { updateTime, fields }. */
export function docs(raw) {
  const out = new Map();
  for (const r of raw) {
    if (!r.document) continue;
    const id = r.document.name.split('/').pop();
    out.set(id, { updateTime: r.document.updateTime, fields: Object.fromEntries(Object.entries(r.document.fields ?? {}).map(([k, v]) => [k, plain(v)])) });
  }
  return out;
}

/** Differences between the Phase 0 export and now. */
export function compare(before, now) {
  const added = [...now].filter(([id]) => !before.has(id)).map(([id, d]) => ({ id, ...d }));
  const changed = [...now].filter(([id, d]) => before.has(id) && before.get(id).updateTime !== d.updateTime).map(([id, d]) => ({ id, ...d }));
  const gone = [...before].filter(([id]) => !now.has(id)).map(([id, d]) => ({ id, ...d }));
  return { added, changed, gone };
}

const QUERIES = {
  realisations: { structuredQuery: { from: [{ collectionId: 'realisations' }] } },
  avis: { structuredQuery: { from: [{ collectionId: 'avis' }], where: { fieldFilter: { field: { fieldPath: 'hidden' }, op: 'EQUAL', value: { booleanValue: false } } } } },
};
const BACKUP = { realisations: 'realisations_raw.json', avis: 'avis_visible_raw.json' };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let changes = 0;
  for (const [name, query] of Object.entries(QUERIES)) {
    const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(query), signal: AbortSignal.timeout(20000) });
    if (!res.ok) {
      console.error(`✗ ${name}: Firestore answered ${res.status}`);
      process.exit(2);
    }
    const now = docs(await res.json());
    const before = docs(JSON.parse(readFileSync(`${root}/backups/2026-12-03/firestore/${BACKUP[name]}`, 'utf8')));
    const { added, changed, gone } = compare(before, now);
    console.log(`${name}: ${before.size} in the Phase 0 export, ${now.size} now: ${added.length} new, ${changed.length} modified, ${gone.length} removed or hidden.`);
    for (const [label, list] of [['NEW', added], ['MODIFIED', changed], ['REMOVED/HIDDEN', gone]])
      for (const d of list) console.log(`  ${label} ${d.id} (${d.updateTime}): ${JSON.stringify(d.fields).slice(0, 300)}`);
    changes += added.length + changed.length + gone.length;
  }
  console.log(changes ? '\n→ Add these to the new site through its admin before the switch (docs/DEPLOYMENT.md §7).' : '\n✓ Nothing changed on the old site since the Phase 0 export.');
}
