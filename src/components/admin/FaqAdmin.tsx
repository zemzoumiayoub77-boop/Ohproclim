/**
 * Admin: frequently asked questions (order, show/hide, edit in French /
 * Arabic / English, add, delete). Rendered on the site as plain text.
 */
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CircleQuestionMark, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AdminFaq } from '@/lib/server/admin-content';
import { FAQ_LIMITS as L, type FaqInput } from '@/lib/admin/content-input';
import { api, ApiError } from './api';
import { emptyTri, errorLangs, LangTabs, TriField, triTranslate, type Lang } from './LangFields';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

const FIELDS = ['question', 'answer'] as const;
const LANG_NAME: Record<string, string> = { ar: 'arabe', en: 'anglais' };

function FaqForm(props: { faq: AdminFaq | null; onSaved: (f: AdminFaq) => void; onCancel: () => void }) {
  const [v, setV] = useState<FaqInput>(props.faq ? { question: { ...props.faq.question }, answer: { ...props.faq.answer } } : { question: emptyTri(), answer: emptyTri() });
  const [lang, setLang] = useState<Lang>('fr');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field: (typeof FIELDS)[number], value: string) => {
    setV((x) => ({ ...x, [field]: { ...x[field], [lang]: value } }));
    if (errors[`${field}.${lang}`]) setErrors((e) => ({ ...e, [`${field}.${lang}`]: '' }));
  };
  const missing = (['ar', 'en'] as const).filter((l) => FIELDS.some((f) => v[f].fr && !v[f][l]));

  async function save() {
    setBusy(true);
    setError('');
    try {
      const out = props.faq ? await api<{ faq: AdminFaq }>('PUT', `/api/admin/faqs/${props.faq.id}`, v) : await api<{ faq: AdminFaq }>('POST', '/api/admin/faqs', v);
      props.onSaved(out.faq);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      const bad = errorLangs(err.fields ?? {}, [...FIELDS]);
      if (bad.length && !bad.includes(lang)) setLang(bad[0]!);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-900 ring-1 ring-red-200">
          {error}
        </p>
      )}
      <LangTabs lang={lang} onChange={setLang} errors={errorLangs(errors, [...FIELDS])} missing={missing} translate={triTranslate(v, FIELDS, setV)}>
        <TriField lang={lang} label="Question" value={v.question[lang]} frValue={v.question.fr} onChange={(x) => set('question', x)} max={L.question} required error={errors[`question.${lang}`]} />
        <TriField lang={lang} label="Réponse" value={v.answer[lang]} frValue={v.answer.fr} onChange={(x) => set('answer', x)} max={L.answer} rows={5} required error={errors[`answer.${lang}`]} hint="Les retours à la ligne sont conservés." />
      </LangTabs>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className={`${btn.base} ${btn.primary}`} onClick={save} disabled={busy}>
          {busy ? 'Enregistrement…' : props.faq ? 'Enregistrer' : 'Ajouter la question'}
        </button>
        <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={props.onCancel} disabled={busy}>
          Annuler
        </button>
      </div>
    </div>
  );
}

export default function FaqAdmin({ initial }: { initial: AdminFaq[] }) {
  const [faqs, setFaqs] = useState(initial);
  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<AdminFaq | null>(null);

  // Dashboard shortcut: /admin/faq#new opens the "add" form.
  useEffect(() => {
    if (location.hash === '#new') {
      setEditingId('new');
      requestAnimationFrame(() => document.getElementById('new')?.scrollIntoView({ block: 'start' }));
    }
  }, []);

  async function run(f: AdminFaq, fn: () => Promise<void>) {
    setBusyId(f.id);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }
  const setStatus = (f: AdminFaq, status: 'draft' | 'published') =>
    run(f, async () => {
      const out = await api<{ faq: AdminFaq }>('PATCH', `/api/admin/faqs/${f.id}`, { status });
      setFaqs((list) => list.map((x) => (x.id === f.id ? out.faq : x)));
      setNotice({ kind: 'success', text: status === 'published' ? 'La question est de nouveau visible sur le site.' : 'La question est masquée : elle n’apparaît plus sur le site.' });
    });
  const move = (f: AdminFaq, dir: -1 | 1) =>
    run(f, async () => {
      const out = await api<{ faqs: AdminFaq[] }>('PATCH', `/api/admin/faqs/${f.id}`, { move: dir });
      setFaqs(out.faqs);
    });
  async function confirmDelete() {
    const f = toDelete;
    if (!f) return;
    await run(f, async () => {
      await api('DELETE', `/api/admin/faqs/${f.id}`);
      setFaqs((list) => list.filter((x) => x.id !== f.id));
      setNotice({ kind: 'success', text: 'La question a été supprimée.' });
    });
    setToDelete(null);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Questions fréquentes</h1>
      <p className="mt-1 max-w-2xl text-mist-600">Les questions de la page FAQ, dans cet ordre. Les trois premières sont aussi affichées sur la page d’accueil.</p>

      <div className="mt-6">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      {faqs.length === 0 && (
        <div className="mt-6 rounded-3xl border-2 border-dashed border-mist-300 bg-white px-6 py-12 text-center text-mist-600">
          <CircleQuestionMark className="mx-auto size-10 text-mist-400" aria-hidden="true" />
          <p className="mt-4 font-semibold">Aucune question pour le moment.</p>
        </div>
      )}

      <ol className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3">
        {faqs.map((f, i) => {
          const busy = busyId === f.id;
          const editing = editingId === f.id;
          return (
            <li key={f.id} className={`rounded-3xl bg-white p-4 shadow-card ring-1 sm:p-5 ${editing ? 'ring-brand-200' : f.status === 'draft' ? 'ring-amber-200' : 'ring-mist-200/80'}`}>
              <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-mist-100 text-sm font-bold text-mist-600">{i + 1}</span>
                <div className="min-w-0 flex-1 basis-56">
                  <h2 className={`font-bold ${f.status === 'draft' ? 'text-mist-500' : ''}`}>{f.question.fr}</h2>
                  {!editing && <p className="mt-1 line-clamp-2 text-sm whitespace-pre-line text-mist-600">{f.answer.fr}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {f.status === 'draft' && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">Masquée</span>}
                    {f.missing.length > 0 && (
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 ring-1 ring-amber-200">À traduire : {f.missing.map((l) => LANG_NAME[l]).join(', ')}</span>
                    )}
                  </div>
                </div>
                {!editing && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" className={`${btn.base} ${btn.secondary} px-2.5`} onClick={() => move(f, -1)} disabled={busy || i === 0} aria-label={`Monter la question ${i + 1}`}>
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </button>
                    <button type="button" className={`${btn.base} ${btn.secondary} px-2.5`} onClick={() => move(f, 1)} disabled={busy || i === faqs.length - 1} aria-label={`Descendre la question ${i + 1}`}>
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </button>
                    <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setEditingId(f.id)} disabled={busy}>
                      <Pencil className="size-4" aria-hidden="true" />
                      Modifier<span className="sr-only"> la question {i + 1}</span>
                    </button>
                    {f.status === 'published' ? (
                      <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setStatus(f, 'draft')} disabled={busy}>
                        <EyeOff className="size-4" aria-hidden="true" />
                        Masquer<span className="sr-only"> la question {i + 1}</span>
                      </button>
                    ) : (
                      <button type="button" className={`${btn.base} ${btn.success}`} onClick={() => setStatus(f, 'published')} disabled={busy}>
                        <Eye className="size-4" aria-hidden="true" />
                        Afficher<span className="sr-only"> la question {i + 1}</span>
                      </button>
                    )}
                    <button type="button" className={`${btn.base} ${btn.dangerGhost} px-2.5`} onClick={() => setToDelete(f)} disabled={busy} aria-label={`Supprimer la question ${i + 1}`} title="Supprimer">
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
              {editing && (
                <FaqForm
                  faq={f}
                  onCancel={() => setEditingId(null)}
                  onSaved={(saved) => {
                    setFaqs((list) => list.map((x) => (x.id === saved.id ? saved : x)));
                    setEditingId(null);
                    setNotice({ kind: 'success', text: 'Question enregistrée : le site est à jour.' });
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>

      <div id="new" className="mt-6 scroll-mt-32">
        {editingId === 'new' ? (
          <div className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-brand-200 sm:p-6">
            <h2 className="text-lg font-bold">Nouvelle question</h2>
            <p className="mt-1 text-sm text-mist-600">Elle sera ajoutée à la fin de la liste et affichée sur le site.</p>
            <FaqForm
              faq={null}
              onCancel={() => setEditingId(null)}
              onSaved={(saved) => {
                setFaqs((list) => [...list, saved]);
                setEditingId(null);
                setNotice({ kind: 'success', text: 'Question ajoutée : elle est visible sur la page FAQ.' });
              }}
            />
          </div>
        ) : (
          <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => setEditingId('new')}>
            <Plus className="size-4" aria-hidden="true" />
            Ajouter une question
          </button>
        )}
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer cette question ?"
        confirmLabel="Supprimer définitivement"
        busy={busyId !== null && busyId === toDelete?.id}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      >
        <p>
          « <strong className="text-navy-900">{toDelete?.question.fr}</strong> » sera supprimée définitivement, dans les trois langues. Pour la retirer du site tout en la gardant, utilisez plutôt « Masquer ».
        </p>
      </ConfirmDialog>
    </div>
  );
}
