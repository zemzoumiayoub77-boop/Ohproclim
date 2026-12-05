/**
 * Small, accessible building blocks for the admin screens.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

export type NoticeKind = 'success' | 'error' | 'info';
export interface NoticeState {
  kind: NoticeKind;
  text: string;
}

const NOTICE_STYLE: Record<NoticeKind, string> = {
  success: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  error: 'bg-red-50 text-red-900 ring-red-200',
  info: 'bg-brand-50 text-brand-800 ring-brand-100',
};
const NOTICE_ICON = { success: CircleCheck, error: CircleAlert, info: Info };

/** Message area announced to screen readers. */
export function Notice({ notice, onClose }: { notice: NoticeState | null; onClose?: () => void }) {
  return (
    <div aria-live="polite" role="status">
      {notice && (
        <div className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-[0.9375rem] font-medium ring-1 ${NOTICE_STYLE[notice.kind]}`}>
          {(() => {
            const Icon = NOTICE_ICON[notice.kind];
            return <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />;
          })()}
          <p className="grow">{notice.text}</p>
          {onClose && (
            <button type="button" onClick={onClose} className="-m-1 rounded-lg p-1 opacity-70 hover:opacity-100" aria-label="Fermer le message">
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: 'draft' | 'published' }) {
  return status === 'published' ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
      <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      En ligne
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-mist-100 px-2.5 py-1 text-xs font-semibold text-mist-600 ring-1 ring-mist-200">
      <span className="size-1.5 rounded-full bg-mist-400" aria-hidden="true" />
      Brouillon
    </span>
  );
}

export const btn = {
  base: 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50',
  primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700',
  secondary: 'bg-white text-navy-900 ring-1 ring-mist-300 hover:bg-mist-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  dangerGhost: 'text-red-700 ring-1 ring-red-200 bg-white hover:bg-red-50',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
};

/** Confirmation window (native <dialog>: focus trap and Escape built in). */
export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) d.close();
  }, [props.open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!props.busy) props.onCancel();
      }}
      aria-labelledby="confirm-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-0 text-navy-900 shadow-lift backdrop:bg-navy-950/50"
    >
      <div className="p-6 sm:p-7">
        <h2 id="confirm-title" className="text-lg font-bold">
          {props.title}
        </h2>
        <div className="mt-3 text-[0.9375rem] leading-relaxed text-mist-600">{props.children}</div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={props.onCancel} disabled={props.busy}>
            Annuler
          </button>
          <button type="button" className={`${btn.base} ${btn.danger}`} onClick={props.onConfirm} disabled={props.busy}>
            {props.busy ? 'Suppression…' : props.confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function formatDate(iso: string): string {
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const monthName = (m: number) => MONTHS[m - 1] ?? '';

export function formatProjectDate(date: string | null): string {
  if (!date) return '';
  const [y, m] = date.split('-');
  return m ? `${monthName(Number(m))} ${y}` : (y ?? '');
}

/**
 * Opening /admin/quotes#devis-42 (from a notification) scrolls to that item,
 * highlights it for a few seconds and moves the focus to it.
 */
export function useHashHighlight(): void {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!/^[a-z]+-\d+$/.test(id)) return;
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.dataset['highlight'] = 'true';
    const t = window.setTimeout(() => delete el.dataset['highlight'], 5000);
    return () => window.clearTimeout(t);
  }, []);
}
