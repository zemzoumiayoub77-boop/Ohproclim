/**
 * Admin: services shown on the site (list, order, publish, edit texts in
 * French / Arabic / English, add, delete). Texts are rendered as plain text.
 */
import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Building, ExternalLink, Eye, EyeOff, House, Pencil, Plus, ShieldCheck, Snowflake, Trash2, Wind, Wrench } from 'lucide-react';
import type { AdminService } from '@/lib/server/admin-content';
import { SERVICE_LIMITS as L, type ServiceInput } from '@/lib/admin/content-input';
import { api, ApiError } from './api';
import { emptyTri, errorLangs, LangTabs, TriField, triTranslate, type Lang } from './LangFields';
import { btn, ConfirmDialog, Notice, StatusBadge, type NoticeState } from './ui';

const ICONS = [
  { key: 'snowflake', label: 'Flocon', Icon: Snowflake },
  { key: 'wrench', label: 'Clé', Icon: Wrench },
  { key: 'shield-check', label: 'Bouclier', Icon: ShieldCheck },
  { key: 'house', label: 'Maison', Icon: House },
  { key: 'building', label: 'Immeuble', Icon: Building },
  { key: 'wind', label: 'Air', Icon: Wind },
] as const;
const iconOf = (k: string) => ICONS.find((i) => i.key === k)?.Icon ?? Wrench;

const emptyInput = (): ServiceInput => ({ icon: 'snowflake', title: emptyTri(), summary: emptyTri(), body: emptyTri(), included: emptyTri() });
const toInput = (s: AdminService): ServiceInput => ({ icon: s.icon, title: { ...s.title }, summary: { ...s.summary }, body: { ...s.body }, included: { ...s.included } });
const FIELDS = ['title', 'summary', 'body', 'included'] as const;
const LANG_NAME: Record<string, string> = { ar: 'arabe', en: 'anglais' };

function Editor(props: { service: AdminService | null; onSaved: (s: AdminService, created: boolean) => void; onCancel: () => void }) {
  const [v, setV] = useState<ServiceInput>(props.service ? toInput(props.service) : emptyInput());
  const [lang, setLang] = useState<Lang>('fr');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const set = (field: (typeof FIELDS)[number], value: string) => {
    setV((x) => ({ ...x, [field]: { ...x[field], [lang]: value } }));
    if (errors[`${field}.${lang}`]) setErrors((e) => ({ ...e, [`${field}.${lang}`]: '' }));
  };
  const missing = (['ar', 'en'] as const).filter((l) => FIELDS.some((f) => v[f].fr && !v[f][l]));

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      const out = props.service
        ? await api<{ service: AdminService }>('PUT', `/api/admin/services/${props.service.id}`, v)
        : await api<{ service: AdminService }>('POST', '/api/admin/services', v);
      props.onSaved(out.service, !props.service);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      const bad = errorLangs(err.fields ?? {}, [...FIELDS]);
      if (bad.length && !bad.includes(lang)) setLang(bad[0]!);
      setNotice({ kind: 'error', text: err.message });
      top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={top} className="scroll-mt-32 rounded-3xl bg-white p-5 shadow-card ring-1 ring-brand-200 sm:p-7">
      <h2 className="text-xl font-bold">{props.service ? `Modifier « ${props.service.title.fr} »` : 'Nouveau service'}</h2>
      {!props.service && <p className="mt-1 text-sm text-mist-600">Le service est créé en brouillon : il n’apparaît sur le site qu’une fois publié.</p>}
      <div className="mt-4">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold">Icône</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {ICONS.map(({ key, label, Icon }) => (
            <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${v.icon === key ? 'bg-brand-50 font-semibold text-brand-700 ring-brand-300' : 'ring-mist-300 hover:bg-mist-50'}`}>
              <input type="radio" name="icon" value={key} checked={v.icon === key} onChange={() => setV((x) => ({ ...x, icon: key }))} className="sr-only" />
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-6">
        <LangTabs lang={lang} onChange={setLang} errors={errorLangs(errors, [...FIELDS])} missing={missing} translate={triTranslate(v, FIELDS, setV)}>
          <TriField lang={lang} label="Nom du service" value={v.title[lang]} frValue={v.title.fr} onChange={(x) => set('title', x)} max={L.title} required error={errors[`title.${lang}`]} hint="Par exemple : Installation de climatisation." />
          <TriField lang={lang} label="Résumé" value={v.summary[lang]} frValue={v.summary.fr} onChange={(x) => set('summary', x)} max={L.summary} rows={2} required error={errors[`summary.${lang}`]} hint="Une ou deux phrases, affichées sur la carte du service." />
          <TriField lang={lang} label="Présentation" value={v.body[lang]} frValue={v.body.fr} onChange={(x) => set('body', x)} max={L.body} rows={7} required error={errors[`body.${lang}`]} hint="Le texte de la page du service. Laissez une ligne vide entre deux paragraphes." />
          <TriField lang={lang} label="Ce qui est inclus" value={v.included[lang]} frValue={v.included.fr} onChange={(x) => set('included', x)} max={L.included} rows={6} error={errors[`included.${lang}`]} hint={`Une prestation par ligne (${L.includedItems} lignes maximum). Facultatif.`} />
        </LangTabs>
      </div>
      <p className="mt-5 text-sm text-mist-500">Rappel : n’indiquez ni délai d’intervention, ni garantie, ni certification qui ne soient pas confirmés.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className={`${btn.base} ${btn.primary}`} onClick={save} disabled={busy}>
          {busy ? 'Enregistrement…' : props.service ? 'Enregistrer les modifications' : 'Créer le service'}
        </button>
        <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={props.onCancel} disabled={busy}>
          Annuler
        </button>
      </div>
    </div>
  );
}

export default function ServicesAdmin({ initial }: { initial: AdminService[] }) {
  const [services, setServices] = useState(initial);
  const [editing, setEditing] = useState<AdminService | 'new' | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<AdminService | null>(null);

  async function run(s: AdminService, fn: () => Promise<void>) {
    setBusyId(s.id);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  const setStatus = (s: AdminService, status: 'draft' | 'published') =>
    run(s, async () => {
      const out = await api<{ service: AdminService }>('PATCH', `/api/admin/services/${s.id}`, { status });
      setServices((list) => list.map((x) => (x.id === s.id ? out.service : x)));
      setNotice({ kind: 'success', text: status === 'published' ? `« ${s.title.fr} » est en ligne.` : `« ${s.title.fr} » n’est plus visible sur le site (brouillon).` });
    });

  const move = (s: AdminService, dir: -1 | 1) =>
    run(s, async () => {
      await api('PATCH', `/api/admin/services/${s.id}`, { move: dir });
      setServices((list) => {
        const i = list.findIndex((x) => x.id === s.id);
        const j = i + dir;
        if (j < 0 || j >= list.length) return list;
        const next = [...list];
        [next[i], next[j]] = [next[j]!, next[i]!];
        return next;
      });
    });

  async function confirmDelete() {
    const s = toDelete;
    if (!s) return;
    await run(s, async () => {
      await api('DELETE', `/api/admin/services/${s.id}`);
      setServices((list) => list.filter((x) => x.id !== s.id));
      setNotice({ kind: 'success', text: `Le service « ${s.title.fr} » a été supprimé.` });
    });
    setToDelete(null);
  }

  if (editing) {
    return (
      <Editor
        service={editing === 'new' ? null : editing}
        onCancel={() => setEditing(null)}
        onSaved={(s, created) => {
          setServices((list) => (created ? [...list, s] : list.map((x) => (x.id === s.id ? s : x))));
          setEditing(null);
          setNotice({ kind: 'success', text: created ? `Service « ${s.title.fr} » créé en brouillon. Publiez-le quand il est prêt.` : `Modifications enregistrées${s.status === 'published' ? ' : le site est à jour' : ''}.` });
        }}
      />
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="me-auto">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Services</h1>
          <p className="mt-1 max-w-2xl text-mist-600">Les services présentés sur le site, dans cet ordre. Seuls les services « En ligne » sont visibles et peuvent être choisis dans le formulaire de devis.</p>
        </div>
        <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" />
          Ajouter un service
        </button>
      </div>

      <div className="mt-6">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <ol className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3">
        {services.map((s, i) => {
          const Icon = iconOf(s.icon);
          const busy = busyId === s.id;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:p-5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold">{s.title.fr}</h2>
                  <StatusBadge status={s.status} />
                  {s.missing.length > 0 && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                      À traduire : {s.missing.map((l) => LANG_NAME[l]).join(', ')}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 line-clamp-2 text-sm text-mist-600">{s.summary.fr || 'Pas encore de résumé.'}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className={`${btn.base} ${btn.secondary} px-2.5`} onClick={() => move(s, -1)} disabled={busy || i === 0} aria-label={`Monter « ${s.title.fr} »`}>
                  <ArrowUp className="size-4" aria-hidden="true" />
                </button>
                <button type="button" className={`${btn.base} ${btn.secondary} px-2.5`} onClick={() => move(s, 1)} disabled={busy || i === services.length - 1} aria-label={`Descendre « ${s.title.fr} »`}>
                  <ArrowDown className="size-4" aria-hidden="true" />
                </button>
                <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setEditing(s)} disabled={busy}>
                  <Pencil className="size-4" aria-hidden="true" />
                  Modifier<span className="sr-only"> « {s.title.fr} »</span>
                </button>
                {s.status === 'published' ? (
                  <>
                    <a href={`/fr/services/${s.slug}`} target="_blank" rel="noopener" className={`${btn.base} ${btn.secondary} px-2.5`} aria-label={`Voir « ${s.title.fr} » sur le site`} title="Voir sur le site">
                      <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                    <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setStatus(s, 'draft')} disabled={busy}>
                      <EyeOff className="size-4" aria-hidden="true" />
                      Dépublier<span className="sr-only"> « {s.title.fr} »</span>
                    </button>
                  </>
                ) : (
                  <button type="button" className={`${btn.base} ${btn.success}`} onClick={() => setStatus(s, 'published')} disabled={busy}>
                    <Eye className="size-4" aria-hidden="true" />
                    Publier<span className="sr-only"> « {s.title.fr} »</span>
                  </button>
                )}
                <button type="button" className={`${btn.base} ${btn.dangerGhost} px-2.5`} onClick={() => setToDelete(s)} disabled={busy} aria-label={`Supprimer « ${s.title.fr} »`} title="Supprimer">
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer ce service ?"
        confirmLabel="Supprimer définitivement"
        busy={busyId !== null && busyId === toDelete?.id}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      >
        <p>
          Le service <strong className="text-navy-900">« {toDelete?.title.fr} »</strong> et sa page seront supprimés définitivement.
          {toDelete && toDelete.projects > 0 && ` ${toDelete.projects} réalisation${toDelete.projects > 1 ? 's restent' : ' reste'} en ligne, sans lien vers ce service.`}{' '}
          Pour le retirer du site tout en le gardant, utilisez plutôt « Dépublier ».
        </p>
      </ConfirmDialog>
    </div>
  );
}
