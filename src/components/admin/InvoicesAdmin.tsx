/**
 * Admin: list of invoices (number, date, client, total, status) and the
 * invoice settings (default VAT, payment terms, footer text printed on every
 * invoice: bank details, legal identifiers…). Nothing is pre-filled for the
 * company's legal details: the director types them.
 */
import { useMemo, useState } from 'react';
import { Plus, Printer, Receipt, Save } from 'lucide-react';
import { catalogueToText, CATALOGUE_TEXT_MAX, formatInvoiceDate, formatMad, INVOICE_LIMITS, type InvoiceSettings } from '@/lib/invoices/invoice';
import { DOC, type DocKind } from '@/lib/invoices/kinds';
import type { InvoiceSummary } from '@/lib/server/invoices';
import { api, ApiError } from './api';
import { btn, Notice, type NoticeState } from './ui';

const BADGE: Record<string, string> = {
  unpaid: 'bg-amber-50 text-amber-900 ring-amber-200',
  paid: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  cancelled: 'bg-mist-100 text-mist-600 ring-mist-300 line-through',
  pending: 'bg-amber-50 text-amber-900 ring-amber-200',
  accepted: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  refused: 'bg-mist-100 text-mist-600 ring-mist-300',
};
const input = 'mt-1.5 block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-[0.9375rem] ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-600';

function Settings({ initial }: { initial: InvoiceSettings }) {
  const [v, setV] = useState({ defaultTva: String(initial.defaultTva).replace('.', ','), paymentTerms: initial.paymentTerms, footer: initial.footer, catalogue: catalogueToText(initial.catalogue) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      await api('PUT', '/api/admin/invoices/settings', v);
      setErrors({});
      setNotice({ kind: 'success', text: 'Réglages des factures enregistrés.' });
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      setNotice({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="reglages" className="mt-10 scroll-mt-24 rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="inv-settings">
      <h2 id="inv-settings" className="text-lg font-bold">
        Réglages des factures
      </h2>
      <p className="mt-1 text-sm text-mist-600">
        Le nom, les téléphones, l’e-mail, l’adresse, l’ICE et le RC de l’entreprise viennent de{' '}
        <a href="/admin/company" className="font-semibold text-brand-700 hover:underline">
          Entreprise
        </a>
        . Ce qui est vide n’est pas imprimé.
      </p>
      <div className="mt-4">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>
      <form
        className="mt-4 grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div>
          <label htmlFor="set-tva" className="text-sm font-semibold">
            TVA par défaut (%)
          </label>
          <input id="set-tva" className={`${input} text-end`} inputMode="decimal" dir="ltr" value={v.defaultTva} aria-invalid={Boolean(errors['defaultTva'])} onChange={(e) => setV({ ...v, defaultTva: e.target.value })} />
          {errors['defaultTva'] && <p className="mt-1 text-sm font-medium text-red-700">{errors['defaultTva']}</p>}
        </div>
        <div>
          <label htmlFor="set-terms" className="text-sm font-semibold">
            Conditions de paiement par défaut
          </label>
          <input id="set-terms" className={input} maxLength={INVOICE_LIMITS.paymentTerms} value={v.paymentTerms} aria-invalid={Boolean(errors['paymentTerms'])} onChange={(e) => setV({ ...v, paymentTerms: e.target.value })} placeholder="Ex. : Paiement à réception de la facture." />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="set-footer" className="text-sm font-semibold">
            Pied de facture
          </label>
          <textarea
            id="set-footer"
            rows={3}
            className={input}
            maxLength={INVOICE_LIMITS.footer}
            value={v.footer}
            aria-invalid={Boolean(errors['footer'])}
            onChange={(e) => setV({ ...v, footer: e.target.value })}
            placeholder={'Ex. : Patente … · CNSS …'}
          />
          <p className="mt-1 text-xs text-mist-500">Imprimé en bas de chaque devis et facture (patente, CNSS…). ICE, RC et IF viennent déjà de Entreprise. Les retours à la ligne sont conservés.</p>
          {errors['footer'] && <p className="mt-1 text-sm font-medium text-red-700">{errors['footer']}</p>}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="set-catalogue" className="text-sm font-semibold">
            Articles (fournitures)
          </label>
          <p id="set-catalogue-hint" className="mt-0.5 text-xs text-mist-500">
            Proposés dans « Choisir un article » sur chaque facture. Un article par ligne ; l’unité après une barre « | » (ex. : <span dir="ltr">Cuivre 5/8 3/8 | m</span>). Pas de prix ici : le prix se tape sur la facture.
          </p>
          <textarea
            id="set-catalogue"
            rows={10}
            className={`${input} resize-y font-mono text-sm`}
            maxLength={CATALOGUE_TEXT_MAX}
            value={v.catalogue}
            aria-describedby="set-catalogue-hint"
            aria-invalid={Boolean(errors['catalogue'])}
            onChange={(e) => setV({ ...v, catalogue: e.target.value })}
          />
          {errors['catalogue'] && <p className="mt-1 text-sm font-medium text-red-700">{errors['catalogue']}</p>}
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
            <Save className="size-4" aria-hidden="true" />
            {busy ? 'Enregistrement…' : 'Enregistrer les réglages'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default function InvoicesAdmin({
  kind = 'invoice',
  invoices,
  settings,
  deleted,
  client,
}: {
  /** 'estimate' for the devis list. */
  kind?: DocKind;
  invoices: InvoiceSummary[];
  /** Shown on the invoices page only (shared by devis and factures). */
  settings?: InvoiceSettings;
  deleted?: string | null;
  client?: { id: number; name: string } | null;
}) {
  const W = DOC[kind];
  const est = kind === 'estimate';
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const mine = client ? invoices.filter((i) => i.clientId === client.id) : invoices;
    return s ? mine.filter((i) => `${i.number} ${i.clientName} ${i.subject}`.toLowerCase().includes(s)) : mine;
  }, [q, invoices, client]);
  const waiting = invoices.filter((i) => i.status === (est ? 'pending' : 'unpaid'));
  const count = (n: number) => (est ? `${n} devis` : `${n} facture${n > 1 ? 's' : ''}`);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{W.plural}</h1>
          <p className="mt-1 text-mist-600">
            {invoices.length === 0
              ? est
                ? 'Aucun devis pour le moment.'
                : 'Aucune facture pour le moment.'
              : `${count(invoices.length)} · ${waiting.length} ${est ? 'en attente' : 'à payer'} (${formatMad(waiting.reduce((a, i) => a + i.totalTtc, 0))})`}
          </p>
        </div>
        <a href={`${W.base}/new`} className={`${btn.base} ${btn.primary}`}>
          <Plus className="size-4" aria-hidden="true" />
          {W.newLabel}
        </a>
      </div>
      {deleted && (
        <div className="mt-5">
          <Notice notice={{ kind: 'success', text: `${W.label} ${deleted} ${W.deleted}.` }} />
        </div>
      )}

      {invoices.length > 0 ? (
        <>
          {client && (
            <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-brand-50 px-4 py-3 text-sm ring-1 ring-brand-200">
              <span>
                {W.plural} du client <strong dir="auto">{client.name}</strong> ({list.length})
              </span>
              <a href={W.base} className="font-semibold text-brand-700 hover:underline">
                {est ? 'Voir tous les devis' : 'Voir toutes les factures'}
              </a>
            </p>
          )}
          <div className="mt-6 max-w-sm">
            <label htmlFor="inv-search" className="sr-only">
              {est ? 'Rechercher un devis' : 'Rechercher une facture'}
            </label>
            <input id="inv-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (numéro, client, objet)…" className={input} />
          </div>
          <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3">
            {list.map((i) => (
              <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:p-5">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a href={`${W.base}/${i.id}`} className="font-bold whitespace-nowrap text-navy-900 hover:text-brand-700 hover:underline">
                      {i.number}
                    </a>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ${BADGE[i.status] ?? ''}`}>{W.statusLabel[i.status]}</span>
                  </p>
                  <p className="mt-1 text-sm text-mist-500">{formatInvoiceDate(i.issueDate)}</p>
                  <p dir="auto" className="mt-1 truncate text-start text-[0.9375rem] font-semibold">
                    {i.clientName}
                    {i.subject && <span className="font-normal text-mist-600"> · {i.subject}</span>}
                  </p>
                </div>
                <p className="text-base font-bold whitespace-nowrap tabular-nums sm:text-lg">{formatMad(i.totalTtc)}</p>
                <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1">
                  <a href={`${W.base}/${i.id}`} className={`${btn.base} ${btn.secondary}`}>
                    Ouvrir
                  </a>
                  <a href={`${W.base}/${i.id}/print`} className={`${btn.base} ${btn.secondary}`} aria-label={`Imprimer ou envoyer ${W.the} ${i.number}`}>
                    <Printer className="size-4" aria-hidden="true" />
                    Imprimer · Envoyer
                  </a>
                </div>
              </li>
            ))}
            {list.length === 0 && <li className="text-mist-600">{est ? 'Aucun devis ne correspond.' : 'Aucune facture ne correspond.'}</li>}
          </ul>
        </>
      ) : (
        <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed border-mist-300 px-6 py-14 text-center text-mist-600">
          <Receipt className="size-10 text-mist-400" aria-hidden="true" />
          <p className="mt-3">
            {est
              ? 'Créez votre premier devis : client, fournitures, main-d’œuvre, puis imprimez-le ou envoyez-le en PDF sur WhatsApp. Une fois accepté, transformez-le en facture.'
              : 'Créez votre première facture : client, fournitures, main-d’œuvre, puis imprimez-la ou envoyez-la en PDF sur WhatsApp.'}
          </p>
        </div>
      )}

      {settings ? (
        <Settings initial={settings} />
      ) : (
        <p className="mt-10 text-sm text-mist-600">
          Articles, TVA par défaut, conditions de paiement et pied de page : voir{' '}
          <a href="/admin/invoices#reglages" className="font-semibold text-brand-700 hover:underline">
            Factures › Réglages
          </a>{' '}
          (communs aux devis et aux factures).
        </p>
      )}
    </div>
  );
}
