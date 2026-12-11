/**
 * Admin: create or edit an invoice. Two parts of lines: supplies/equipment
 * and labour (main-d'œuvre), each with its own subtotal; totals HT, VAT and
 * TTC are shown live (the server recomputes them when saving).
 * The number is given by the server when the invoice is first saved.
 */
import { useMemo, useRef, useState } from 'react';
import { Plus, Printer, Receipt, Save, Trash2 } from 'lucide-react';
import {
  centimesToInput,
  computeTotals,
  formatMad,
  INVOICE_LIMITS as L,
  INVOICE_PARTS,
  lineTotal,
  PART_LABEL,
  parseDecimal,
  toCentimes,
  type CatalogueItem,
  type InvoiceLine,
  type InvoicePart,
} from '@/lib/invoices/invoice';
import { DOC, type DocKind, type DocStatus } from '@/lib/invoices/kinds';
import type { Invoice } from '@/lib/server/invoices';
import { api, ApiError } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

interface LineForm {
  key: number;
  part: InvoicePart;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
}
/** A client card (admin › Clients), to fill the client fields. */
export interface SavedClient {
  id: number;
  name: string;
  phone: string;
  address: string;
  email: string;
  ice: string;
}
export interface InvoiceDraft {
  issueDate: string;
  clientName: string;
  clientAddress: string;
  clientPhone: string;
  clientEmail: string;
  clientIce: string;
  subject: string;
  tvaRate: number;
  paymentTerms: string;
  notes: string;
  quoteId: number | null;
  lines: InvoiceLine[];
  validUntil?: string;
  estimateId?: number | null;
}

// Line keys (also used in the field ids) are numbered from 0 in each editor, so
// the page rendered on the server and the one in the browser use the same ids.
const blank = (key: number, part: InvoicePart): LineForm => ({ key, part, description: '', quantity: '1', unit: part === 'main_oeuvre' ? '' : 'u', unitPrice: '' });
// Labour lines have no quantity: an older line (e.g. 1,5 jour × 800) becomes its amount (1 200).
const toForm = (l: InvoiceLine, key: number): LineForm =>
  l.part === 'main_oeuvre'
    ? { key, part: l.part, description: l.description, quantity: '1', unit: '', unitPrice: centimesToInput(lineTotal(l)) }
    : { key, part: l.part, description: l.description, quantity: String(l.quantity).replace('.', ','), unit: l.unit, unitPrice: centimesToInput(l.unitPrice) };

const input = 'mt-1.5 block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-[0.9375rem] ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-600';

function Field(props: { id: string; label: string; error?: string | undefined; hint?: string; children: (aria: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => React.ReactNode; className?: string }) {
  const err = props.error ? `${props.id}-err` : undefined;
  return (
    <div className={props.className}>
      <label htmlFor={props.id} className="text-sm font-semibold text-navy-900">
        {props.label}
      </label>
      {props.children({ id: props.id, 'aria-invalid': Boolean(props.error), ...(err ? { 'aria-describedby': err } : {}) })}
      {props.hint && !props.error && <p className="mt-1 text-xs text-mist-500">{props.hint}</p>}
      {props.error && (
        <p id={err} className="mt-1 text-sm font-medium text-red-700">
          {props.error}
        </p>
      )}
    </div>
  );
}

export default function InvoiceEditor(props: {
  /** 'estimate' for a devis (default: invoice). */
  kind?: DocKind;
  invoice: Invoice | null;
  draft: InvoiceDraft;
  catalogue?: CatalogueItem[];
  clients?: SavedClient[];
  created?: boolean;
  canDelete?: boolean;
  /** Devis: the invoice already made from it. */
  linkedInvoice?: { id: number; number: string } | null;
}) {
  const kind = props.kind ?? 'invoice';
  const W = DOC[kind];
  const inv = props.invoice;
  const catalogue = props.catalogue ?? [];
  const d = props.draft;
  const [v, setV] = useState({
    issueDate: d.issueDate,
    clientName: d.clientName,
    clientAddress: d.clientAddress,
    clientPhone: d.clientPhone,
    clientEmail: d.clientEmail,
    clientIce: d.clientIce,
    subject: d.subject,
    tvaRate: String(d.tvaRate).replace('.', ','),
    paymentTerms: d.paymentTerms,
    notes: d.notes,
    validUntil: d.validUntil ?? '',
  });
  const [lines, setLines] = useState<LineForm[]>(() => (d.lines.length ? d.lines.map(toForm) : [blank(0, 'fournitures'), blank(1, 'main_oeuvre')]));
  const nextKey = useRef(Math.max(d.lines.length, 2));
  const [status, setStatus] = useState<DocStatus>(inv?.status ?? W.defaultStatus);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<NoticeState | null>(props.created ? { kind: 'success', text: `${W.label} ${inv?.number ?? ''} ${W.created}. Vous pouvez l’imprimer ou l’envoyer sur WhatsApp.` } : null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(!inv);
  const [askDelete, setAskDelete] = useState(false);

  const set = (k: keyof typeof v, value: string) => {
    setV((x) => ({ ...x, [k]: value }));
    setDirty(true);
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };
  const setLine = (key: number, patch: Partial<LineForm>) => {
    const i = lines.findIndex((l) => l.key === key);
    const field = Object.keys(patch)[0] === 'unitPrice' ? 'unitPrice' : Object.keys(patch)[0];
    if (errors[`lines.${i}.${field}`]) setErrors((e) => ({ ...e, [`lines.${i}.${field}`]: '' }));
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const removeLine = (key: number) => {
    setLines((ls) => ls.filter((l) => l.key !== key));
    setDirty(true);
  };
  const addLine = (part: InvoicePart) => {
    const l = blank(nextKey.current++, part);
    setLines((ls) => [...ls, l]);
    setDirty(true);
    requestAnimationFrame(() => document.getElementById(`line-${l.key}-description`)?.focus());
  };

  // Live totals (lines that are not complete yet count as 0).
  const parsed = useMemo(
    () =>
      lines.map((l) => {
        const q = parseDecimal(l.quantity, 3);
        const p = toCentimes(l.unitPrice);
        return { ...l, q: q ?? 0, p: p ?? 0 };
      }),
    [lines],
  );
  const tva = parseDecimal(v.tvaRate, 2) ?? 0;
  const totals = computeTotals(
    parsed.map((l) => ({ part: l.part, description: '', unit: '', quantity: l.q, unitPrice: l.p })),
    tva,
  );

  // Error keys from the server are lines.<index sent>.<field>: map them back to the line.
  const lineError = (key: number, field: string) => {
    const i = lines.findIndex((l) => l.key === key);
    return errors[`lines.${i}.${field}`];
  };

  async function save(thenPrint = false) {
    setBusy(true);
    setNotice(null);
    const body = {
      ...v,
      tvaRate: v.tvaRate,
      quoteId: d.quoteId,
      estimateId: d.estimateId ?? null,
      lines: lines.map((l) => ({ part: l.part, description: l.description, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice })),
    };
    try {
      if (!inv) {
        const out = await api<{ invoice?: Invoice; estimate?: Invoice }>('POST', W.api, body);
        const id = (out.invoice ?? out.estimate)!.id;
        window.location.assign(thenPrint ? `${W.base}/${id}/print` : `${W.base}/${id}?created=1`);
        return;
      }
      await api('PUT', `${W.api}/${inv.id}`, body);
      setErrors({});
      setDirty(false);
      if (thenPrint) {
        window.location.assign(`${W.base}/${inv.id}/print`);
        return;
      }
      setNotice({ kind: 'success', text: `${W.label} ${inv.number} ${W.saved}.` });
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      setNotice({ kind: 'error', text: err.message });
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(s: DocStatus) {
    if (!inv) return;
    setBusy(true);
    try {
      await api('PATCH', `${W.api}/${inv.id}`, { status: s });
      setStatus(s);
      setNotice({ kind: 'success', text: `${W.label} ${inv.number} : ${(W.statusLabel[s] ?? s).toLowerCase()}.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!inv) return;
    setBusy(true);
    try {
      await api('DELETE', `${W.api}/${inv.id}`);
      window.location.assign(`${W.base}?deleted=` + encodeURIComponent(inv.number));
    } catch (e) {
      setAskDelete(false);
      setNotice({ kind: 'error', text: (e as ApiError).message });
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <a href={W.base} className="text-sm font-semibold text-brand-700 hover:text-brand-800">
          {kind === 'estimate' ? '← Tous les devis' : '← Toutes les factures'}
        </a>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{inv ? `${W.label} ${inv.number}` : W.newLabel}</h1>
          <p className="mt-1 text-sm text-mist-600">{inv ? 'Le numéro ne change pas.' : `Le numéro (${W.prefix}-année-001, 002…) est donné à l’enregistrement.`}</p>
        </div>
        {inv && (
          <div className="flex items-center gap-2">
            <label htmlFor="inv-status" className="text-sm font-semibold">
              Statut
            </label>
            <select id="inv-status" value={status} disabled={busy} onChange={(e) => changeStatus(e.target.value as DocStatus)} className="rounded-xl border-0 py-2 ps-3 pe-8 text-sm font-semibold ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600">
              {W.statuses.map((s) => (
                <option key={s} value={s}>
                  {W.statusLabel[s]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="mt-5">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <form
        className="mt-5 grid gap-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="inv-client">
          <h2 id="inv-client" className="text-lg font-bold">
            {kind === 'estimate' ? 'Client et devis' : 'Client et facture'}
          </h2>
          {!inv && (props.clients?.length ?? 0) > 0 && (
            <div className="mt-4">
              <label htmlFor="inv-client-pick" className="text-sm font-semibold text-navy-900">
                Client déjà enregistré
              </label>
              <select
                id="inv-client-pick"
                className={`${input} sm:max-w-md`}
                value=""
                onChange={(e) => {
                  const c = props.clients?.find((x) => x.id === Number(e.target.value));
                  if (!c) return;
                  setV((x) => ({ ...x, clientName: c.name, clientPhone: c.phone, clientAddress: c.address, clientEmail: c.email, clientIce: c.ice }));
                  setDirty(true);
                }}
              >
                <option value="">Choisir un client…</option>
                {props.clients?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field id="inv-name" label="Nom du client *" error={errors['clientName']}>
              {(a) => <input {...a} className={input} value={v.clientName} maxLength={L.clientName} onChange={(e) => set('clientName', e.target.value)} dir="auto" autoComplete="off" />}
            </Field>
            <Field id="inv-date" label={kind === 'estimate' ? 'Date du devis *' : 'Date de la facture *'} error={errors['issueDate']}>
              {(a) => <input {...a} type="date" className={input} value={v.issueDate} onChange={(e) => set('issueDate', e.target.value)} />}
            </Field>
            {kind === 'estimate' && (
              <Field id="inv-valid" label="Valable jusqu’au" error={errors['validUntil']} hint="Imprimé sur le devis. Vide : pas de date de validité.">
                {(a) => <input {...a} type="date" className={input} value={v.validUntil} min={v.issueDate} onChange={(e) => set('validUntil', e.target.value)} />}
              </Field>
            )}
            <Field id="inv-phone" label="Téléphone" error={errors['clientPhone']}>
              {(a) => <input {...a} className={input} value={v.clientPhone} maxLength={L.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} dir="ltr" inputMode="tel" autoComplete="off" />}
            </Field>
            <Field id="inv-email" label="E-mail" error={errors['clientEmail']}>
              {(a) => <input {...a} type="email" className={input} value={v.clientEmail} maxLength={L.clientEmail} onChange={(e) => set('clientEmail', e.target.value)} dir="ltr" autoComplete="off" />}
            </Field>
            <Field id="inv-address" label="Adresse" error={errors['clientAddress']}>
              {(a) => <textarea {...a} rows={2} className={input} value={v.clientAddress} maxLength={L.clientAddress} onChange={(e) => set('clientAddress', e.target.value)} dir="auto" />}
            </Field>
            <Field id="inv-ice" label="ICE du client (entreprise)" error={errors['clientIce']} hint="15 chiffres. Laisser vide pour un particulier.">
              {(a) => <input {...a} className={input} value={v.clientIce} maxLength={L.clientIce} onChange={(e) => set('clientIce', e.target.value)} dir="ltr" inputMode="numeric" autoComplete="off" />}
            </Field>
            <Field id="inv-subject" label="Objet" error={errors['subject']} className="sm:col-span-2" hint="Ex. : Installation de 2 climatiseurs split – villa, Kénitra">
              {(a) => <input {...a} className={input} value={v.subject} maxLength={L.subject} onChange={(e) => set('subject', e.target.value)} dir="auto" />}
            </Field>
          </div>
        </section>

        {INVOICE_PARTS.map((part) => {
          const partLines = parsed.filter((l) => l.part === part);
          return (
            <section key={part} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby={`part-${part}`} data-part={part}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`part-${part}`} className="text-lg font-bold">
                  {PART_LABEL[part]}
                </h2>
                <p className="text-sm text-mist-600">
                  Sous-total : <strong className="text-navy-900 tabular-nums">{formatMad(totals.parts[part])}</strong>
                </p>
              </div>
              {partLines.length === 0 && <p className="mt-3 text-sm text-mist-500">Aucune ligne.</p>}
              <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
                {partLines.map((l, i) => (
                  <li key={l.key} className={`grid grid-cols-2 gap-3 rounded-2xl bg-mist-50 p-3 ring-1 ring-mist-200 sm:items-start ${part === 'main_oeuvre' ? 'sm:grid-cols-[minmax(0,1fr)_11rem_auto]' : 'sm:grid-cols-[minmax(0,1fr)_6rem_5.5rem_8.5rem_auto]'}`}>
                    <Field id={`line-${l.key}-description`} label={`Désignation ${i + 1}`} error={lineError(l.key, 'description')} className="col-span-2 sm:col-span-1">
                      {(a) => <textarea {...a} rows={1} className={`${input} resize-y`} value={l.description} maxLength={L.description} onChange={(e) => setLine(l.key, { description: e.target.value })} dir="auto" placeholder={part === 'main_oeuvre' ? 'Ex. : Pose et mise en service' : 'Ex. : Climatiseur split 12 000 BTU'} />}
                    </Field>
                    {part === 'fournitures' && catalogue.length > 0 && (
                      <div className="col-span-2 sm:order-last sm:col-span-5 sm:-mt-1">
                        <select
                          aria-label={`Choisir un article pour la ligne ${i + 1}`}
                          className="block w-full rounded-xl border-0 bg-white py-2 ps-3 pe-8 text-sm text-mist-700 ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 sm:max-w-md"
                          value=""
                          onChange={(e) => {
                            const item = catalogue[Number(e.target.value)];
                            if (item) setLine(l.key, { description: item.description, ...(item.unit ? { unit: item.unit } : {}) });
                          }}
                        >
                          <option value="">Choisir un article dans la liste…</option>
                          {catalogue.map((c, n) => (
                            <option key={n} value={n}>
                              {c.description}
                              {c.unit ? ` (${c.unit})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {part === 'fournitures' && (
                      <>
                        <Field id={`line-${l.key}-quantity`} label="Quantité" error={lineError(l.key, 'quantity')}>
                          {(a) => <input {...a} className={`${input} text-end tabular-nums`} value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} inputMode="decimal" dir="ltr" />}
                        </Field>
                        <Field id={`line-${l.key}-unit`} label="Unité" error={lineError(l.key, 'unit')}>
                          {(a) => <input {...a} className={input} value={l.unit} maxLength={L.unit} onChange={(e) => setLine(l.key, { unit: e.target.value })} list="inv-units" />}
                        </Field>
                      </>
                    )}
                    <Field id={`line-${l.key}-price`} label={part === 'main_oeuvre' ? 'Montant HT (DH)' : 'Prix unitaire HT (DH)'} error={lineError(l.key, 'unitPrice')} className="col-span-2 sm:col-span-1">
                      {(a) => <input {...a} className={`${input} text-end tabular-nums`} value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0,00" />}
                    </Field>
                    <div className="col-span-2 flex items-end justify-between gap-3 sm:col-span-1 sm:block sm:pt-7 sm:text-end">
                      <p className="text-sm font-semibold tabular-nums" aria-label={`Montant ligne ${i + 1}`}>
                        {formatMad(lineTotal({ quantity: l.q, unitPrice: l.p }))}
                      </p>
                      <button type="button" onClick={() => removeLine(l.key)} className="mt-1 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50" aria-label={`Supprimer la ligne ${i + 1} (${PART_LABEL[part]})`}>
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        Retirer
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <button type="button" className={`${btn.base} ${btn.secondary} mt-3`} onClick={() => addLine(part)}>
                <Plus className="size-4" aria-hidden="true" />
                {part === 'main_oeuvre' ? 'Ajouter une ligne de main-d’œuvre' : 'Ajouter une fourniture'}
              </button>
            </section>
          );
        })}
        <datalist id="inv-units">
          {['u', 'ens', 'm', 'm²', 'ml', 'kg', 'h', 'jour', 'forfait'].map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        {errors['lines'] && (
          <p role="alert" className="-mt-2 text-sm font-medium text-red-700">
            {errors['lines']}
          </p>
        )}

        <section className="grid gap-6 rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-labelledby="inv-totals">
          <div className="grid gap-4">
            <h2 id="inv-totals" className="text-lg font-bold">
              Totaux et conditions
            </h2>
            <Field id="inv-tva" label="TVA (%)" error={errors['tvaRate']} hint="Mettre 0 si le document est sans TVA." className="max-w-40">
              {(a) => <input {...a} className={`${input} text-end tabular-nums`} value={v.tvaRate} onChange={(e) => set('tvaRate', e.target.value)} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field id="inv-terms" label="Conditions de paiement" error={errors['paymentTerms']} hint="Ex. : Paiement à réception, par virement ou en espèces.">
              {(a) => <input {...a} className={input} value={v.paymentTerms} maxLength={L.paymentTerms} onChange={(e) => set('paymentTerms', e.target.value)} />}
            </Field>
            <Field id="inv-notes" label={kind === 'estimate' ? 'Remarques (imprimées sur le devis)' : 'Remarques (imprimées sur la facture)'} error={errors['notes']}>
              {(a) => <textarea {...a} rows={3} className={input} value={v.notes} maxLength={L.notes} onChange={(e) => set('notes', e.target.value)} dir="auto" />}
            </Field>
          </div>
          <dl className="self-start rounded-2xl bg-navy-950 p-5 text-white" aria-live="polite">
            <div className="flex justify-between gap-4 py-1 text-sm text-white/75">
              <dt>{PART_LABEL.fournitures}</dt>
              <dd className="tabular-nums">{formatMad(totals.parts.fournitures)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1 text-sm text-white/75">
              <dt>{PART_LABEL.main_oeuvre}</dt>
              <dd className="tabular-nums">{formatMad(totals.parts.main_oeuvre)}</dd>
            </div>
            <div className="mt-2 flex justify-between gap-4 border-t border-white/15 pt-3">
              <dt>Total HT</dt>
              <dd className="font-semibold tabular-nums">{formatMad(totals.ht)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1">
              <dt>TVA {String(tva).replace('.', ',')} %</dt>
              <dd className="tabular-nums">{formatMad(totals.tva)}</dd>
            </div>
            <div className="mt-2 flex justify-between gap-4 border-t border-white/15 pt-3 text-lg font-bold">
              <dt>Total TTC</dt>
              <dd className="tabular-nums" data-total-ttc>
                {formatMad(totals.ttc)}
              </dd>
            </div>
          </dl>
        </section>

        <div className="sticky bottom-20 z-10 flex flex-wrap gap-2 rounded-2xl bg-white/95 p-3 shadow-lift ring-1 ring-mist-200 backdrop-blur lg:bottom-4">
          <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
            <Save className="size-4" aria-hidden="true" />
            {busy ? 'Enregistrement…' : inv ? 'Enregistrer' : W.create}
          </button>
          {inv && !dirty ? (
            <a href={`${W.base}/${inv.id}/print`} className={`${btn.base} ${btn.secondary}`}>
              <Printer className="size-4" aria-hidden="true" />
              Imprimer · PDF · WhatsApp
            </a>
          ) : (
            <button type="button" className={`${btn.base} ${btn.secondary}`} disabled={busy} onClick={() => void save(true)}>
              <Printer className="size-4" aria-hidden="true" />
              {inv ? 'Enregistrer et imprimer' : 'Créer et imprimer'}
            </button>
          )}
          {kind === 'estimate' && inv && !dirty && (
            props.linkedInvoice ? (
              <a href={`/admin/invoices/${props.linkedInvoice.id}`} className={`${btn.base} ${btn.secondary}`}>
                <Receipt className="size-4" aria-hidden="true" />
                Facture {props.linkedInvoice.number}
              </a>
            ) : (
              <a href={`/admin/invoices/new?devis-doc=${inv.id}`} className={`${btn.base} ${btn.success}`}>
                <Receipt className="size-4" aria-hidden="true" />
                Transformer en facture
              </a>
            )
          )}
          {inv && props.canDelete && (
            <button type="button" className={`${btn.base} ${btn.dangerGhost} ms-auto`} disabled={busy} onClick={() => setAskDelete(true)}>
              <Trash2 className="size-4" aria-hidden="true" />
              Supprimer
            </button>
          )}
        </div>
      </form>

      <ConfirmDialog open={askDelete} title={`Supprimer ${W.the} ${inv?.number ?? ''} ?`} confirmLabel="Supprimer définitivement" busy={busy} onConfirm={() => void remove()} onCancel={() => setAskDelete(false)}>
        {kind === 'estimate'
          ? 'Le devis est supprimé définitivement. La facture faite à partir de ce devis, s’il y en a une, est gardée.'
          : 'C’est la dernière facture de l’année : son numéro sera réutilisé par la prochaine facture. Pour une facture déjà remise au client, choisissez plutôt le statut « Annulée ».'}
      </ConfirmDialog>
    </div>
  );
}
