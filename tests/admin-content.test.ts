import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { companyFromStored, parseCompanyInput } from '@/lib/admin/company-input';
import { cleanList, missingLangs, parseFaqInput, parseServiceInput, type ServiceInput } from '@/lib/admin/content-input';
import { COMPANY } from '@/lib/company';
import {
  createFaq,
  createService,
  deleteFaq,
  deleteService,
  getCompanySettings,
  getOverview,
  listAdminFaqs,
  listAdminServices,
  moveFaq,
  moveService,
  saveCompanySettings,
  setFaqStatus,
  setServiceStatus,
  updateService,
} from '@/lib/server/admin-content';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { builtInSite, findService, listFaqs, loadSite, paragraphs, serviceFromRow, type ServiceRow } from '@/lib/server/site';
import { testDb } from './helpers/d1-sqlite';

const tri = (fr: string, ar = '', en = '') => ({ fr, ar, en });
const service = (over: Partial<ServiceInput> = {}): ServiceInput => {
  const r = parseServiceInput({
    icon: 'wind',
    title: tri('Pompe à chaleur', 'مضخة حرارية', 'Heat pump'),
    summary: tri('Installation et entretien de pompes à chaleur.'),
    body: tri('Premier paragraphe de présentation.\n\nSecond paragraphe.'),
    included: tri('Étude\n- Pose\n• Mise en service'),
    ...over,
  });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

describe('company information', () => {
  const ok = {
    phones: ['06 49 81 18 13', '+212 6 60 02 79 84', ''],
    whatsapp: '0649811813',
    email: ' Contact@OHProClim.com ',
    instagram: 'https://www.instagram.com/oh.pro.clim',
    facebook: '',
    address: '  12, rue Exemple, Rabat ',
    hours: { fr: 'Du lundi au samedi', ar: '', en: '' },
    ice: '001 234 567 000 089',
    rc: 'RC Rabat 12345',
    taxId: ' 7206 1254 ',
  };

  it('normalises a valid form', () => {
    const r = parseCompanyInput(ok);
    expect(r).toEqual({
      ok: true,
      value: {
        name: 'O&H PRO CLIM',
        phones: ['+212649811813', '+212660027984'],
        whatsapp: '212649811813',
        email: 'contact@ohproclim.com',
        social: { instagram: 'https://www.instagram.com/oh.pro.clim', facebook: '' },
        address: '12, rue Exemple, Rabat',
        hours: { fr: 'Du lundi au samedi', ar: '', en: '' },
        ice: '001234567000089',
        rc: 'RC Rabat 12345',
        taxId: '72061254',
      },
    });
  });

  it('refuses bad values with clear messages', () => {
    const r = parseCompanyInput({ phones: ['12'], whatsapp: '', email: 'pas-un-email', instagram: 'http://instagram.com/x', facebook: 'https://evil.example/facebook.com', ice: '123', rc: 'x'.repeat(41), taxId: 'IF-12' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['email', 'facebook', 'ice', 'instagram', 'phones', 'rc', 'taxId', 'whatsapp']);
    expect(r.errors.phones).toContain('« 12 »');
    expect(parseCompanyInput({ ...ok, phones: [] }).ok).toBe(false);
    expect(parseCompanyInput({ ...ok, phones: ['0611111111', '0622222222', '0633333333', '0644444444'] }).ok).toBe(false);
    expect(parseCompanyInput({ ...ok, instagram: 'javascript:alert(1)' }).ok).toBe(false);
    expect(parseCompanyInput({ ...ok, facebook: 'https://user:pw@www.facebook.com/x' }).ok).toBe(false);
  });

  it('falls back to the verified values when the stored row is unusable', () => {
    expect(companyFromStored(null)).toBe(COMPANY);
    expect(companyFromStored({ phones: 'nope' })).toBe(COMPANY);
    expect(companyFromStored(COMPANY)).toEqual(COMPANY);
  });
});

describe('service and FAQ forms', () => {
  it('cleans list items and requires French only', () => {
    expect(cleanList('  - Étude \n\n• Pose\n* Mise en service\n')).toBe('Étude\nPose\nMise en service');
    const v = service();
    expect(v.included.fr).toBe('Étude\nPose\nMise en service');
    expect(missingLangs([v.title, v.summary])).toEqual(['ar', 'en']);
  });

  it('reports errors per field and language', () => {
    const r = parseServiceInput({ icon: 'rocket', title: tri('', 'x'.repeat(121)), summary: tri('court'), body: tri(''), included: tri(Array(16).fill('ligne').join('\n')) });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['body.fr', 'icon', 'included.fr', 'summary.fr', 'title.ar', 'title.fr']);
    const f = parseFaqInput({ question: tri('Q ?'), answer: tri('Réponse suffisamment longue.', '', 'x'.repeat(3001)) });
    expect(f.ok).toBe(false);
    if (!f.ok) expect(Object.keys(f.errors).sort()).toEqual(['answer.en', 'question.fr']);
  });
});

describe('services admin', () => {
  let db: Db;
  let raw: ReturnType<typeof testDb>['raw'];
  beforeEach(() => {
    ({ d1: db, raw } = testDb());
    raw.exec("INSERT INTO services (slug, slug_en, category, title_fr, summary_fr, body_fr, sort_order, status) VALUES ('ventilation', 'ventilation', 'ventilation', 'Ventilation', 'Résumé ventilation.', 'Texte.', 1, 'published')");
  });

  it('creates drafts with free web addresses, set once', async () => {
    const a = await createService(db, service());
    expect(a).toMatchObject({ slug: 'pompe-a-chaleur', slugEn: 'heat-pump', status: 'draft', icon: 'wind', missing: ['ar', 'en'] });
    const b = await createService(db, service({ title: tri('Pompe à chaleur', '', 'Heat pump') }));
    expect([b.slug, b.slugEn]).toEqual(['pompe-a-chaleur-2', 'heat-pump-2']);
    // Same name in French and English: the English address reuses the French one.
    const c = await createService(db, service({ title: tri('Climatisation', '', 'Climatisation') }));
    expect([c.slug, c.slugEn]).toEqual(['climatisation', 'climatisation']);
    // Renaming never changes the address (links stay valid).
    const renamed = await updateService(db, a.id, service({ title: tri('PAC air-eau', '', 'Air-to-water heat pump') }));
    expect([renamed.slug, renamed.slugEn, renamed.title.fr]).toEqual(['pompe-a-chaleur', 'heat-pump', 'PAC air-eau']);
  });

  it('gives an AR/EN address once an English name is added', async () => {
    const a = await createService(db, service({ title: tri('Réfrigération') }));
    expect(a.slugEn).toBe('refrigeration');
    expect(raw.prepare('SELECT slug_en FROM services WHERE id = ?').get(a.id)).toEqual({ slug_en: null });
    const b = await updateService(db, a.id, service({ title: tri('Réfrigération', '', 'Refrigeration') }));
    expect(b.slugEn).toBe('refrigeration'); // its own French address may be reused
    const c = await createService(db, service({ title: tri('Froid commercial') }));
    const d = await updateService(db, c.id, service({ title: tri('Froid commercial', '', 'Refrigeration') }));
    expect(d.slugEn).toBe('refrigeration-2'); // taken by another service
  });

  it('publishes only complete services, reorders and deletes', async () => {
    const a = await createService(db, service());
    raw.prepare("UPDATE services SET body_fr = '' WHERE id = ?").run(a.id);
    await expect(setServiceStatus(db, a.id, 'published')).rejects.toBeInstanceOf(AdminError);
    await expect(setServiceStatus(db, a.id, 'live')).rejects.toMatchObject({ status: 400 });
    await updateService(db, a.id, service());
    expect((await setServiceStatus(db, a.id, 'published')).status).toBe('published');

    await moveService(db, a.id, -1);
    expect((await listAdminServices(db)).map((s) => s.slug)).toEqual(['pompe-a-chaleur', 'ventilation']);
    await moveService(db, a.id, -1); // already first: no change
    expect((await listAdminServices(db))[0]!.slug).toBe('pompe-a-chaleur');

    raw.exec(`INSERT INTO projects (slug, title_fr, city, service_id, status) VALUES ('p1', 'Projet', 'Rabat', ${a.id}, 'published')`);
    expect((await listAdminServices(db))[0]!.projects).toBe(1);
    await deleteService(db, a.id);
    expect(raw.prepare("SELECT service_id FROM projects WHERE slug = 'p1'").get()).toEqual({ service_id: null });
    await expect(deleteService(db, a.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe('FAQ admin', () => {
  let db: Db;
  beforeEach(() => ({ d1: db } = testDb()));
  const faq = (q: string) => {
    const r = parseFaqInput({ question: tri(q), answer: tri('Une réponse claire et utile.') });
    if (!r.ok) throw new Error('invalid');
    return r.value;
  };

  it('adds at the end, reorders, hides and deletes', async () => {
    const a = await createFaq(db, faq('Première question ?'));
    const b = await createFaq(db, faq('Deuxième question ?'));
    expect(a.status).toBe('published');
    await moveFaq(db, b.id, -1);
    expect((await listAdminFaqs(db)).map((f) => f.id)).toEqual([b.id, a.id]);
    await setFaqStatus(db, b.id, 'draft');
    expect((await listFaqs(db, 'en')).map((f) => f.q)).toEqual(['Première question ?']); // French fallback
    await deleteFaq(db, a.id);
    expect(await listFaqs(db, 'fr')).toEqual([]);
    await expect(setFaqStatus(db, a.id, 'published')).rejects.toMatchObject({ status: 404 });
  });
});

describe('public site content', () => {
  let db: Db;
  let raw: ReturnType<typeof testDb>['raw'];
  beforeEach(() => ({ d1: db, raw } = testDb()));

  it('uses D1 for company and published services, with French fallback', async () => {
    raw.exec(`INSERT INTO services (slug, slug_en, category, icon, title_fr, title_en, summary_fr, body_fr, body_ar, included_fr, sort_order, status) VALUES
      ('reparation-climatisation', 'air-conditioning-repair', 'repair', 'shield-check', 'Dépannage', 'Repair', 'Résumé.', 'Un.\n\nDeux\nsuite.', '', 'A\nB', 1, 'published'),
      ('nouveau', NULL, 'other', 'rocket', 'Nouveau', '', 'Résumé.', 'Texte.', '', '', 2, 'published'),
      ('cache', NULL, 'other', NULL, 'Caché', '', '', '', '', '', 3, 'draft')`);
    await saveCompanySettings(db, { ...COMPANY, phones: ['+212611111111'], ice: '001234567000089' });
    const site = await loadSite(db);
    expect(site.company.phones).toEqual(['+212611111111']);
    expect(site.company.ice).toBe('001234567000089');
    expect(site.services.map((s) => s.dbSlug)).toEqual(['reparation-climatisation', 'nouveau']);
    const [rep, nouveau] = site.services;
    expect(rep!.title).toEqual({ fr: 'Dépannage', ar: 'Dépannage', en: 'Repair' });
    expect(rep!.intro.ar).toEqual(['Un.', 'Deux suite.']);
    expect(rep!.extra?.title.fr).toBe('Pannes fréquentes'); // built-in extras kept by slug
    expect(nouveau!.icon).toBe('wrench'); // unknown icon
    expect(nouveau!.slug).toEqual({ fr: 'nouveau', ar: 'nouveau', en: 'nouveau' });
    expect(nouveau!.whatsapp.fr).toBe('Bonjour O&H PRO CLIM, je souhaite un devis pour : Nouveau.');
    expect(findService(site, 'en', 'air-conditioning-repair')?.dbSlug).toBe('reparation-climatisation');
    expect(findService(site, 'fr', 'cache')).toBeUndefined();
  });

  it('ignores a corrupted company row', async () => {
    raw.exec(`INSERT INTO company_settings (key, value) VALUES ('company', '{"phones":["x"]}')`);
    expect((await loadSite(db)).company).toBe(COMPANY);
    expect((await getCompanySettings(db)).company).toBe(COMPANY);
  });

  it('keeps the built-in fallback identical to the original content', () => {
    const site = builtInSite();
    expect(site.services).toHaveLength(6);
    expect(site.services.every((s) => s.id === null && s.intro.fr.length > 0)).toBe(true);
    expect(paragraphs('  A\n\n\n B \n')).toEqual(['A', 'B']);
    const row = { id: 1, slug: 's', slug_en: null, icon: 'wind', title_fr: 'T', title_ar: '', title_en: '', summary_fr: '', summary_ar: '', summary_en: '', body_fr: '', body_ar: '', body_en: '', included_fr: '', included_ar: '', included_en: '' } satisfies ServiceRow;
    expect(serviceFromRow(row).included.ar).toEqual([]);
  });
});

describe('overview', () => {
  it('counts what needs attention', async () => {
    const { d1: db, raw } = testDb();
    raw.exec(`INSERT INTO quote_requests (full_name, phone, city, description, status) VALUES
      ('Karim', '+212611111111', 'Rabat', 'Une demande de devis.', 'new'),
      ('Samira', '+212622222222', 'Fès', 'Une autre demande.', 'contacted'),
      ('Omar', '+212633333333', 'Salé', 'Demande terminée.', 'done')`);
    raw.exec("INSERT INTO faqs (question_fr, answer_fr, status) VALUES ('Question ?', 'Réponse.', 'published')");
    const o = await getOverview(db);
    expect(o.quotes).toEqual({ new: 1, contacted: 1, last30: 3 });
    expect(o.recentQuotes.map((q) => q.fullName).sort()).toEqual(['Karim', 'Samira']);
    expect(o.todo).toEqual({ companyMissing: ['adresse', 'horaires'], untranslatedServices: 0, untranslatedFaqs: 1 });
  });
});

describe('admin API wiring', () => {
  it('every new admin route validates input before writing', () => {
    for (const f of ['src/pages/api/admin/services/index.ts', 'src/pages/api/admin/services/[id].ts', 'src/pages/api/admin/faqs/index.ts', 'src/pages/api/admin/faqs/[id].ts', 'src/pages/api/admin/company.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toMatch(/parse(Service|Faq|Company)Input|idParam/);
      expect(src, f).not.toMatch(/\$\{[^}]*\}[^`]*\b(SELECT|UPDATE|DELETE|INSERT)\b/i);
    }
  });
});

describe('migration 0009: company legal identifiers', () => {
  it('fills only the empty values and never overwrites the director’s', async () => {
    const { readFileSync } = await import('node:fs');
    const { testDb } = await import('./helpers/d1-sqlite');
    const sql = readFileSync(new URL('../migrations/0009_company_legal_ids.sql', import.meta.url), 'utf8');
    const { raw } = testDb();
    raw.prepare("INSERT OR REPLACE INTO company_settings (key, value) VALUES ('company', ?)").run(JSON.stringify({ name: 'O&H PRO CLIM', ice: '', rc: 'RC Casablanca 725725', phones: ['+212649811813'] }));
    raw.exec(sql);
    const v = JSON.parse((raw.prepare("SELECT value FROM company_settings WHERE key = 'company'").get() as { value: string }).value);
    expect(v).toMatchObject({ ice: '003934820000080', rc: 'RC Casablanca 725725', taxId: '72061254', phones: ['+212649811813'] });
    raw.exec(sql); // running it again changes nothing
    expect(JSON.parse((raw.prepare("SELECT value FROM company_settings WHERE key = 'company'").get() as { value: string }).value)).toEqual(v);
  });
});
