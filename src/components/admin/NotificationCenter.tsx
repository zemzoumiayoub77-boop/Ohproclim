/**
 * Notification centre of /admin/notifications: every event (new quote
 * request, new review, system problem) with read/unread state.
 * The texts are generic; the details are on the page each one opens.
 */
import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, FileText, Mail, MessageSquareQuote, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { api } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

export interface NotificationItem {
  id: number;
  type: 'quote' | 'review' | 'contact' | 'system';
  title: string;
  body: string;
  url: string;
  createdAt: string;
  readAt: string | null;
  pushStatus: 'pending' | 'sent' | 'partial' | 'failed' | 'no_device' | 'disabled';
  pushSent: number;
  pushFailed: number;
}

const TYPE = {
  quote: { label: 'Devis', icon: FileText, tone: 'bg-brand-50 text-brand-700 ring-brand-100' },
  review: { label: 'Avis', icon: MessageSquareQuote, tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  contact: { label: 'Message', icon: Mail, tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  system: { label: 'Système', icon: TriangleAlert, tone: 'bg-red-50 text-red-800 ring-red-200' },
} as const;

/** What really happened with the push (never claims a delivery that failed). */
function pushText(n: NotificationItem): string {
  switch (n.pushStatus) {
    case 'sent':
      return n.pushSent > 1 ? `Envoyée sur ${n.pushSent} appareils` : 'Envoyée sur votre appareil';
    case 'partial':
      return `Envoyée sur ${n.pushSent} appareil${n.pushSent > 1 ? 's' : ''}, échec sur ${n.pushFailed}`;
    case 'failed':
      return 'Notification push non envoyée (échec)';
    case 'no_device':
      return 'Aucun appareil inscrit aux notifications';
    case 'disabled':
      return 'Notifications push désactivées pour ce type';
    default:
      return 'Envoi en cours';
  }
}

const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'à l’instant';
  if (mins < 60) return `il y a ${mins} min`;
  if (mins < 24 * 60) return `il y a ${Math.round(mins / 60)} h`;
  return d.toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'medium', timeStyle: 'short' });
};

/** Updates the unread badges of the admin menu (bell, sidebar). */
export function publishUnread(n: number) {
  for (const el of document.querySelectorAll<HTMLElement>('[data-unread-badge]')) {
    el.hidden = n === 0;
    const num = el.querySelector('[data-unread-number]');
    if (num) num.textContent = n > 99 ? '99+' : String(n);
  }
}

export default function NotificationCenter({ initial, initialUnread }: { initial: NotificationItem[]; initialUnread: number }) {
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const reload = useCallback(async () => {
    try {
      const r = await api<{ items: NotificationItem[]; unread: number }>('GET', '/api/admin/notifications?limit=100');
      setItems(r.items);
      setUnread(r.unread);
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => publishUnread(unread), [unread]);

  // A push arrived while this page is open: refresh the list.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'ohp-notification') void reload();
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [reload]);

  async function mark(ids: number[] | 'all') {
    setBusy(true);
    try {
      const r = await api<{ unread: number }>('POST', '/api/admin/notifications/read', ids === 'all' ? { all: true } : { ids });
      const now = new Date().toISOString();
      setItems((xs) => xs.map((x) => (ids === 'all' || ids.includes(x.id) ? { ...x, readAt: x.readAt ?? now } : x)));
      setUnread(r.unread);
      if (ids === 'all') setNotice({ kind: 'success', text: 'Toutes les notifications sont marquées comme lues.' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function open(n: NotificationItem) {
    if (!n.readAt) {
      try {
        await api('POST', '/api/admin/notifications/read', { ids: [n.id] });
      } catch {
        /* opening the page matters more than the read mark */
      }
    }
    window.location.assign(n.url);
  }

  async function clearOld() {
    setBusy(true);
    try {
      const r = await api<{ deleted: number }>('DELETE', '/api/admin/notifications', { olderThanDays: 30 });
      setConfirmClear(false);
      await reload();
      setNotice({ kind: 'success', text: r.deleted ? `${r.deleted} ancienne${r.deleted > 1 ? 's' : ''} notification${r.deleted > 1 ? 's' : ''} supprimée${r.deleted > 1 ? 's' : ''}.` : 'Aucune notification lue de plus de 30 jours à supprimer.' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const shown = filter === 'unread' ? items.filter((n) => !n.readAt) : items;

  return (
    <section aria-labelledby="centre-title" className="rounded-3xl bg-white shadow-card ring-1 ring-mist-200/80">
      <div className="flex flex-wrap items-center gap-3 border-b border-mist-100 p-5 sm:p-6">
        <h2 id="centre-title" className="me-auto text-lg font-bold">
          Historique
          <span className="ms-2 text-sm font-semibold text-mist-500" data-testid="unread-count">
            {unread === 0 ? 'tout est lu' : `${unread} non lue${unread > 1 ? 's' : ''}`}
          </span>
        </h2>
        <div role="group" aria-label="Filtrer" className="inline-flex rounded-xl bg-mist-100 p-1">
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${filter === f ? 'bg-white text-navy-900 shadow-sm' : 'text-mist-600 hover:text-navy-900'}`}
            >
              {f === 'all' ? 'Toutes' : 'Non lues'}
            </button>
          ))}
        </div>
        <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => void reload()} disabled={busy} aria-label="Actualiser la liste">
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => void mark('all')} disabled={busy || unread === 0}>
          <CheckCheck className="size-4" aria-hidden="true" />
          Tout marquer comme lu
        </button>
      </div>

      <div className="px-5 pt-4 sm:px-6">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-mist-100 text-mist-500">
            <Bell className="size-6" aria-hidden="true" />
          </span>
          <p className="font-semibold">{filter === 'unread' ? 'Aucune notification non lue.' : 'Aucune notification pour le moment.'}</p>
          <p className="max-w-md text-sm text-mist-600">Chaque nouvelle demande de devis et chaque nouvel avis apparaîtront ici, même si les notifications du téléphone sont désactivées.</p>
        </div>
      ) : (
        <ul className="divide-y divide-mist-100 p-2 sm:p-3" data-testid="notification-list">
          {shown.map((n) => {
            const t = TYPE[n.type];
            const Icon = t.icon;
            return (
              <li key={n.id} data-notification={n.id} data-read={n.readAt ? '1' : '0'} className="group relative flex items-start gap-3 rounded-2xl p-3 sm:gap-4 sm:p-4">
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 ${t.tone}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 grow">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {!n.readAt && (
                      <span className="size-2 rounded-full bg-ember-500" aria-hidden="true" />
                    )}
                    <button type="button" onClick={() => void open(n)} className={`text-start text-[0.97rem] after:absolute after:inset-0 after:rounded-2xl hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600 ${n.readAt ? 'font-semibold text-mist-700' : 'font-bold text-navy-900'}`}>
                      {n.title}
                      {!n.readAt && <span className="sr-only"> (non lue)</span>}
                    </button>
                    <span className="text-xs font-semibold text-mist-500">{t.label}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-mist-600">{n.body}</p>
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-mist-500">
                    <time dateTime={n.createdAt}>{when(n.createdAt)}</time>
                    <span className={n.pushStatus === 'failed' || n.pushStatus === 'partial' ? 'font-semibold text-red-700' : ''}>{pushText(n)}</span>
                  </p>
                </div>
                <div className="relative z-10 flex shrink-0 items-center gap-1 self-center">
                  {!n.readAt && (
                    <button type="button" onClick={() => void mark([n.id])} disabled={busy} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-mist-600 ring-1 ring-mist-200 hover:bg-mist-50 hover:text-navy-900">
                      Marquer comme lue
                    </button>
                  )}
                  <ChevronRight className="size-5 text-mist-400 rtl:rotate-180" aria-hidden="true" />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-mist-100 p-5 text-sm text-mist-600 sm:p-6">
        <p className="me-auto">Les notifications lues sont supprimées automatiquement après 180 jours.</p>
        <button type="button" className={`${btn.base} ${btn.dangerGhost}`} onClick={() => setConfirmClear(true)} disabled={busy}>
          <Trash2 className="size-4" aria-hidden="true" />
          Supprimer les anciennes
        </button>
      </div>

      <ConfirmDialog open={confirmClear} title="Supprimer les anciennes notifications ?" confirmLabel="Supprimer" busy={busy} onConfirm={() => void clearOld()} onCancel={() => setConfirmClear(false)}>
        Les notifications <strong>déjà lues</strong> de plus de 30 jours seront supprimées de l’historique. Les demandes de devis et les avis eux-mêmes ne sont pas touchés.
      </ConfirmDialog>
    </section>
  );
}
