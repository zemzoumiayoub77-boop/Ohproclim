/**
 * Admin: every customer review (published and hidden), with hide/show and
 * delete. Customer text is rendered by React as plain text (escaped), never
 * as HTML.
 */
import { useMemo, useState } from 'react';
import { Eye, EyeOff, MessageSquareQuote, Star, Trash2 } from 'lucide-react';
import type { AdminReview, ReviewStatus } from '@/lib/server/reviews';
import { api } from './api';
import { btn, ConfirmDialog, formatDate, Notice, useHashHighlight, type NoticeState } from './ui';

type Filter = 'all' | ReviewStatus;
const LANG_LABEL: Record<string, string> = { fr: 'Français', ar: 'Arabe', en: 'Anglais' };
const SOURCE_LABEL: Record<string, string> = { web: 'Site web', legacy: 'Ancien site', admin: 'Administration' };

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${n} sur 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`size-4 ${i <= n ? 'fill-amber-400 text-amber-400' : 'fill-mist-200 text-mist-200'}`} aria-hidden="true" />
      ))}
    </span>
  );
}

export default function ReviewsAdmin({ initial }: { initial: AdminReview[] }) {
  const [reviews, setReviews] = useState(initial);
  const [filter, setFilter] = useState<Filter>('all');
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<AdminReview | null>(null);
  useHashHighlight();

  const counts = useMemo(
    () => ({ all: reviews.length, published: reviews.filter((r) => r.status === 'published').length, hidden: reviews.filter((r) => r.status === 'hidden').length }),
    [reviews],
  );
  const shown = filter === 'all' ? reviews : reviews.filter((r) => r.status === filter);

  async function setStatus(r: AdminReview, status: ReviewStatus) {
    setBusyId(r.id);
    setNotice(null);
    try {
      await api('PATCH', `/api/admin/reviews/${r.id}`, { status });
      setReviews((list) => list.map((x) => (x.id === r.id ? { ...x, status } : x)));
      setNotice({ kind: 'success', text: status === 'hidden' ? `L’avis de ${r.name} est masqué : il n’est plus visible sur le site.` : `L’avis de ${r.name} est de nouveau visible sur le site.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const r = toDelete;
    setBusyId(r.id);
    try {
      await api('DELETE', `/api/admin/reviews/${r.id}`);
      setReviews((list) => list.filter((x) => x.id !== r.id));
      setNotice({ kind: 'success', text: `L’avis de ${r.name} a été supprimé.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setToDelete(null);
      setBusyId(null);
    }
  }

  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: `Tous (${counts.all})` },
    { key: 'published', label: `Visibles (${counts.published})` },
    { key: 'hidden', label: `Masqués (${counts.hidden})` },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Avis clients</h1>
      <p className="mt-1 max-w-2xl text-mist-600">
        Les avis sont publiés automatiquement dès leur envoi. Vous pouvez masquer un avis (il reste ici et peut être réaffiché) ou le supprimer définitivement.
      </p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filtrer les avis">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={filter === t.key}
            onClick={() => setFilter(t.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${filter === t.key ? 'bg-navy-900 text-white' : 'bg-white text-mist-600 ring-1 ring-mist-300 hover:bg-mist-100'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      {shown.length === 0 ? (
        <div className="mt-6 rounded-3xl border-2 border-dashed border-mist-300 bg-white px-6 py-14 text-center text-mist-600">
          <MessageSquareQuote className="mx-auto size-10 text-mist-400" aria-hidden="true" />
          <p className="mt-4 font-semibold">{filter === 'hidden' ? 'Aucun avis masqué.' : 'Aucun avis pour le moment.'}</p>
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
          {shown.map((r) => (
            <li key={r.id} id={`avis-${r.id}`} className={`scroll-mt-32 rounded-3xl bg-white p-5 shadow-card ring-1 outline-none transition-shadow data-[highlight=true]:ring-2 data-[highlight=true]:ring-brand-500 sm:p-6 ${r.status === 'hidden' ? 'ring-amber-200' : 'ring-mist-200/80'}`}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Stars n={r.rating} />
                <span dir="auto" className="font-bold">
                  {r.name}
                </span>
                {r.city && (
                  <span dir="auto" className="text-sm text-mist-600">
                    {r.city}
                  </span>
                )}
                <span className="text-sm text-mist-500">{formatDate(r.createdAt)}</span>
                {r.status === 'hidden' ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">Masqué</span>
                ) : (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">Visible</span>
                )}
              </div>
              <p dir="auto" className={`mt-3 text-start leading-relaxed break-words whitespace-pre-line ${r.status === 'hidden' ? 'text-mist-500' : 'text-navy-800'}`}>
                {r.body}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-mist-100 pt-4">
                <span className="me-auto text-xs text-mist-500">
                  {LANG_LABEL[r.lang] ?? r.lang} · {SOURCE_LABEL[r.source] ?? r.source}
                </span>
                {r.status === 'published' ? (
                  <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setStatus(r, 'hidden')} disabled={busyId === r.id}>
                    <EyeOff className="size-4" aria-hidden="true" />
                    Masquer<span className="sr-only"> l’avis de {r.name}</span>
                  </button>
                ) : (
                  <button type="button" className={`${btn.base} ${btn.success}`} onClick={() => setStatus(r, 'published')} disabled={busyId === r.id}>
                    <Eye className="size-4" aria-hidden="true" />
                    Réafficher<span className="sr-only"> l’avis de {r.name}</span>
                  </button>
                )}
                <button type="button" className={`${btn.base} ${btn.dangerGhost}`} onClick={() => setToDelete(r)} disabled={busyId === r.id}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  Supprimer<span className="sr-only"> l’avis de {r.name}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer cet avis ?"
        confirmLabel="Supprimer définitivement"
        busy={busyId !== null && busyId === toDelete?.id}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      >
        <p>
          L’avis de <strong className="text-navy-900">{toDelete?.name}</strong> sera supprimé définitivement. Pour le retirer du site tout en le gardant, utilisez plutôt « Masquer ».
        </p>
      </ConfirmDialog>
    </div>
  );
}
