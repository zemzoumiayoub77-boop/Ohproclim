/**
 * Admin: quote requests sent from the contact page. The director calls or
 * writes back on WhatsApp, tracks a simple status and keeps a private note.
 * Customer text is rendered by React as plain text (escaped), never as HTML.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardList, FileText, ImageIcon, Phone, Receipt, Trash2 } from 'lucide-react';
import type { AdminQuote, QuoteStatus } from '@/lib/server/quotes';
import { formatPhone } from '@/lib/company';
import { api } from './api';
import { btn, ConfirmDialog, formatDate, Notice, useHashHighlight, type NoticeState } from './ui';

/** 'open': requests still to handle (new or contacted), the default view. */
type Filter = 'open' | 'all' | QuoteStatus;

const STATUS: Record<QuoteStatus, { label: string; plural: string; badge: string }> = {
  new: { label: 'Nouvelle', plural: 'Nouvelles', badge: 'bg-brand-50 text-brand-800 ring-brand-200' },
  contacted: { label: 'Client contacté', plural: 'Contactées', badge: 'bg-amber-50 text-amber-900 ring-amber-200' },
  done: { label: 'Terminée', plural: 'Terminées', badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  archived: { label: 'Archivée', plural: 'Archivées', badge: 'bg-mist-100 text-mist-700 ring-mist-300' },
};
const ORDER: QuoteStatus[] = ['new', 'contacted', 'done', 'archived'];
const LANG_LABEL: Record<string, string> = { fr: 'Français', ar: 'Arabe', en: 'Anglais' };
const NOTE_MAX = 2000;

function customerWhatsapp(q: AdminQuote): string {
  const text = `Bonjour ${q.fullName}, ici O&H PRO CLIM, au sujet de votre demande de devis n° ${q.id}.`;
  return `https://wa.me/${q.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

function QuoteCard(props: {
  q: AdminQuote;
  busy: boolean;
  onStatus: (q: AdminQuote, s: QuoteStatus) => void;
  onNote: (q: AdminQuote, note: string) => Promise<boolean>;
  onDelete: (q: AdminQuote) => void;
}) {
  const { q, busy } = props;
  const [note, setNote] = useState(q.adminNote);
  const dirty = note.trim() !== q.adminNote;
  const s = STATUS[q.status];
  const photo = `/api/admin/quotes/${q.id}/photo`;

  return (
    <li id={`devis-${q.id}`} className={`scroll-mt-32 rounded-3xl bg-white p-5 shadow-card ring-1 outline-none transition-shadow data-[highlight=true]:ring-2 data-[highlight=true]:ring-brand-500 sm:p-6 ${q.status === 'new' ? 'ring-brand-200' : 'ring-mist-200/80'}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 dir="auto" className="text-lg font-bold">
          {q.fullName}
        </h2>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${s.badge}`}>{s.label}</span>
        <span className="text-sm text-mist-500">
          N° {q.id} · {formatDate(q.createdAt)}
        </span>
      </div>

      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-mist-500">Téléphone</dt>
          <dd className="font-semibold" dir="ltr">
            <a href={`tel:${q.phone}`} className="hover:text-brand-700 hover:underline">
              {formatPhone(q.phone)}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-mist-500">Ville</dt>
          <dd dir="auto" className="font-semibold">
            {q.city}
          </dd>
        </div>
        <div>
          <dt className="text-mist-500">Service</dt>
          <dd className="font-semibold">{q.serviceLabel}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row">
        <p dir="auto" className="min-w-0 flex-1 text-start leading-relaxed break-words whitespace-pre-line text-navy-800">
          {q.description}
        </p>
        {q.hasPhoto && (
          <a href={photo} target="_blank" rel="noopener" className="group block shrink-0 self-start" title="Ouvrir la photo en grand">
            <img src={photo} alt={`Photo jointe par ${q.fullName}`} loading="lazy" className="size-32 rounded-2xl object-cover ring-1 ring-mist-200 group-hover:ring-brand-400" />
            <span className="mt-1 flex items-center gap-1 text-xs text-mist-500">
              <ImageIcon className="size-3.5" aria-hidden="true" />
              Agrandir
            </span>
          </a>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <a href={`tel:${q.phone}`} className={`${btn.base} ${btn.secondary}`}>
          <Phone className="size-4" aria-hidden="true" />
          Appeler
        </a>
        <a href={customerWhatsapp(q)} target="_blank" rel="noopener noreferrer" className={`${btn.base} bg-whatsapp-700 text-white hover:bg-whatsapp-600`}>
          Répondre sur WhatsApp
        </a>
        {q.estimate ? (
          <a href={`/admin/estimates/${q.estimate.id}`} className={`${btn.base} ${btn.secondary}`}>
            <ClipboardList className="size-4" aria-hidden="true" />
            Devis {q.estimate.number}
          </a>
        ) : (
          !q.invoice && (
            <a href={`/admin/estimates/new?devis=${q.id}`} className={`${btn.base} ${btn.secondary}`}>
              <ClipboardList className="size-4" aria-hidden="true" />
              Créer un devis
            </a>
          )
        )}
        {q.invoice ? (
          <a href={`/admin/invoices/${q.invoice.id}`} className={`${btn.base} ${btn.secondary}`}>
            <Receipt className="size-4" aria-hidden="true" />
            Facture {q.invoice.number}
          </a>
        ) : (
          <a href={`/admin/invoices/new?devis=${q.id}`} className={`${btn.base} ${btn.secondary}`}>
            <Receipt className="size-4" aria-hidden="true" />
            Créer une facture
          </a>
        )}
      </div>

      <div className="mt-5 border-t border-mist-100 pt-5">
        <label htmlFor={`note-${q.id}`} className="text-sm font-semibold">
          Note interne <span className="font-normal text-mist-500">(visible seulement ici)</span>
        </label>
        <textarea
          id={`note-${q.id}`}
          value={note}
          maxLength={NOTE_MAX}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex. : visite prévue mardi, devis envoyé…"
          className="mt-2 block w-full resize-y rounded-xl border-0 px-3 py-2 text-sm ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 focus:outline-none"
        />
        {dirty && (
          <button type="button" className={`${btn.base} ${btn.primary} mt-2`} disabled={busy} onClick={() => props.onNote(q, note)}>
            <Check className="size-4" aria-hidden="true" />
            Enregistrer la note
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label htmlFor={`status-${q.id}`} className="text-sm font-semibold">
          Statut
        </label>
        <select
          id={`status-${q.id}`}
          value={q.status}
          disabled={busy}
          onChange={(e) => props.onStatus(q, e.target.value as QuoteStatus)}
          className="rounded-xl border-0 py-2 ps-3 pe-8 text-sm font-semibold ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600"
        >
          {ORDER.map((k) => (
            <option key={k} value={k}>
              {STATUS[k].label}
            </option>
          ))}
        </select>
        <span className="me-auto ms-2 text-xs text-mist-500">Envoyée en {LANG_LABEL[q.lang] ?? q.lang}</span>
        <button type="button" className={`${btn.base} ${btn.dangerGhost}`} disabled={busy} onClick={() => props.onDelete(q)}>
          <Trash2 className="size-4" aria-hidden="true" />
          Supprimer<span className="sr-only"> la demande de {q.fullName}</span>
        </button>
      </div>
    </li>
  );
}

export default function QuotesAdmin({ initial }: { initial: AdminQuote[] }) {
  const [quotes, setQuotes] = useState(initial);
  const [filter, setFilter] = useState<Filter>('open');
  // A link to a request that is no longer "à traiter" (…#devis-12) shows every request.
  useEffect(() => {
    const id = Number(/^#devis-(\d+)$/.exec(window.location.hash)?.[1] ?? 0);
    const q = initial.find((x) => x.id === id);
    if (q && q.status !== 'new' && q.status !== 'contacted') setFilter('all');
  }, [initial]);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<AdminQuote | null>(null);
  useHashHighlight();

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { open: 0, all: quotes.length, new: 0, contacted: 0, done: 0, archived: 0 };
    for (const q of quotes) c[q.status]++;
    c.open = c.new + c.contacted;
    return c;
  }, [quotes]);
  const shown = filter === 'all' ? quotes : filter === 'open' ? quotes.filter((q) => q.status === 'new' || q.status === 'contacted') : quotes.filter((q) => q.status === filter);

  async function patch(q: AdminQuote, body: { status?: QuoteStatus; adminNote?: string }, ok: string): Promise<boolean> {
    setBusyId(q.id);
    setNotice(null);
    try {
      const out = await api<{ quote: AdminQuote }>('PATCH', `/api/admin/quotes/${q.id}`, body);
      setQuotes((list) => list.map((x) => (x.id === q.id ? out.quote : x)));
      setNotice({ kind: 'success', text: ok });
      return true;
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const q = toDelete;
    setBusyId(q.id);
    try {
      await api('DELETE', `/api/admin/quotes/${q.id}`);
      setQuotes((list) => list.filter((x) => x.id !== q.id));
      setNotice({ kind: 'success', text: `La demande de ${q.fullName} a été supprimée.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setToDelete(null);
      setBusyId(null);
    }
  }

  const tabs: { key: Filter; label: string }[] = [{ key: 'open', label: `À traiter (${counts.open})` }, { key: 'all', label: `Toutes (${counts.all})` }, ...ORDER.map((k) => ({ key: k, label: `${STATUS[k].plural} (${counts[k]})` }))];

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Demandes de devis</h1>
      <p className="mt-1 max-w-2xl text-mist-600">
        Les demandes envoyées depuis la page Contact. Rappelez le client ou répondez-lui sur WhatsApp, puis changez le statut pour savoir où vous en êtes.
      </p>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filtrer les demandes">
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
          <FileText className="mx-auto size-10 text-mist-400" aria-hidden="true" />
          <p className="mt-4 font-semibold">{quotes.length === 0 ? 'Aucune demande de devis pour le moment.' : filter === 'open' ? 'Aucune demande à traiter. Les demandes terminées (facture faite) sont dans « Terminées ».' : 'Aucune demande dans cette catégorie.'}</p>
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
          {shown.map((q) => (
            <QuoteCard
              key={q.id}
              q={q}
              busy={busyId === q.id}
              onStatus={(x, status) => patch(x, { status }, `Demande n° ${x.id} : statut « ${STATUS[status].label} ».${status === 'contacted' || status === 'done' ? ` ${x.fullName} est dans vos clients.` : ''}`)}
              onNote={(x, adminNote) => patch(x, { adminNote }, `Note enregistrée pour la demande n° ${x.id}.`)}
              onDelete={setToDelete}
            />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer cette demande ?"
        confirmLabel="Supprimer définitivement"
        busy={busyId !== null && busyId === toDelete?.id}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      >
        <p>
          La demande de <strong className="text-navy-900">{toDelete?.fullName}</strong>
          {toDelete?.hasPhoto ? ' et sa photo seront supprimées' : ' sera supprimée'} définitivement. Pour la garder sans l’avoir sous les yeux, choisissez plutôt le statut « Archivée ».
        </p>
      </ConfirmDialog>
    </div>
  );
}
