/**
 * Admin: create or edit an invoice. Two parts of lines: supplies/equipment
 * and labour (main-d'œuvre), each with its own subtotal; totals HT, VAT and
 * TTC are shown live (the server recomputes them when saving).
 * The number is given by the server when the invoice is first saved.
 */
import { useMemo, useRef, useState } from 'react';
import { Plus, Printer, Save, Sparkles, Trash2 } from 'lucide-react';
import {
  centimesToInput,
  computeTotals,
  formatMad,
  INVOICE_LIMITS as L,
  INVOICE_PARTS,
  INVOICE_STATUSES,
  lineTotal,
  PART_LABEL,
  parseDecimal,
  STATUS_LABEL,
  toCentimes,
  type InvoiceLine,
  type InvoicePart,
  type InvoiceStatus,
} from '@/lib/invoices/invoice';
import type { Invoice } from '@/lib/server/invoices';
import type { AiInvoiceDraft } from '@/lib/ai/assistant';
import { AI_DRAFT_NOTE, aiError, askAi } from './AiTools';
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

export default function InvoiceEditor(props: { invoice: Invoice | null; draft: InvoiceDraft; created?: boolean; canDelete?: boolean }) {
  const inv = props.invoice;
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
  });
  const [lines, setLines] = useState<LineForm[]>(() => (d.lines.length ? d.lines.map(toForm) : [blank(0, 'fournitures'), blank(1, 'main_oeuvre')]));
  const nextKey = useRef(Math.max(d.lines.length, 2));
  const [status, setStatus] = useState<InvoiceStatus>(inv?.status ?? 'unpaid');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<NoticeState | null>(props.created ? { kind: 'success', text: `Facture ${inv?.number ?? ''} créée. Vous pouvez l’imprimer.` } : null);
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

  // AI assistant: a sentence → client fields (only the empty ones) + lines.
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function fillWithAi() {
    setAiBusy(true);
    setAiMsg(null);
    try {
      const { draft } = await askAi<{ draft: AiInvoiceDraft }>({ task: 'invoice', text: aiText });
      setV((x) => ({
        ...x,
        clientName: x.clientName.trim() ? x.clientName : draft.clientName,
        clientPhone: x.clientPhone.trim() ? x.clientPhone : draft.clientPhone,
        clientAddress: x.clientAddress.trim() ? x.clientAddress : draft.clientAddress,
        subject: x.subject.trim() ? x.subject : draft.subject,
      }));
      const added = draft.lines.map((l) => ({ ...l, key: nextKey.current++ }));
      // The empty starting lines are replaced; lines already typed are kept.
      setLines((ls) => [...ls.filter((l) => l.description.trim() || l.unitPrice.trim()), ...added]);
      setErrors({});
      setDirty(true);
      const noPrice = draft.lines.filter((l) => !l.unitPrice).length;
      setAiMsg({
        ok: true,
        text: `${draft.lines.length} ligne(s) ajoutée(s). ${noPrice ? `${noPrice} ligne(s) sans prix : complétez-les. ` : ''}${AI_DRAFT_NOTE}`,
      });
    } catch (e) {
      setAiMsg({ ok: false, text: aiError(e) });
    } finally {
      setAiBusy(false);
    }
  }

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
      lines: lines.map((l) => ({ part: l.part, description: l.description, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice })),
    };
    try {
      if (!inv) {
        const out = await api<{ invoice: Invoice }>('POST', '/api/admin/invoices', body);
        window.location.assign(thenPrint ? `/admin/invoices/${out.invoice.id}/print` : `/admin/invoices/${out.invoice.id}?created=1`);
        return;
      }
      await api<{ invoice: Invoice }>('PUT', `/api/admin/invoices/${inv.id}`, body);
      setErrors({});
      setDirty(false);
      if (thenPrint) {
        window.location.assign(`/admin/invoices/${inv.id}/print`);
        return;
      }
      setNotice({ kind: 'success', text: `Facture ${inv.number} enregistrée.` });
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      setNotice({ kind: 'error', text: err.message });
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(s: InvoiceStatus) {
    if (!inv) return;
    setBusy(true);
    try {
      await api('PATCH', `/api/admin/invoices/${inv.id}`, { status: s });
      setStatus(s);
      setNotice({ kind: 'success', text: `Facture ${inv.number} : ${STATUS_LABEL[s].toLowerCase()}.` });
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
      await api('DELETE', `/api/admin/invoices/${inv.id}`);
      window.location.assign('/admin/invoices?deleted=' + encodeURIComponent(inv.number));
    } catch (e) {
      setAskDelete(false);
      setNotice({ kind: 'error', text: (e as ApiError).message });
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/admin/invoices" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
          ← Toutes les factures
        </a>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{inv ? `Facture ${inv.number}` : 'Nouvelle facture'}</h1>
          <p className="mt-1 text-sm text-mist-600">{inv ? 'Le numéro ne change pas.' : 'Le numéro (F-année-001, 002…) est donné à l’enregistrement.'}</p>
        </div>
        {inv && (
          <div className="flex items-center gap-2">
            <label htmlFor="inv-status" className="text-sm font-semibold">
              Statut
            </label>
            <select id="inv-status" value={status} disabled={busy} onChange={(e) => changeStatus(e.target.value as InvoiceStatus)} className="rounded-xl border-0 py-2 ps-3 pe-8 text-sm font-semibold ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600">
              {INVOICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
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
        <section className="rounded-3xl bg-violet-50/60 p-5 ring-1 ring-violet-200 sm:p-6" aria-labelledby="inv-ai" data-ai-invoice>
          <h2 id="inv-ai" className="flex items-center gap-2 text-lg font-bold">
            <Sparkles className="size-5 text-violet-700" aria-hidden="true" />
            Assistant IA (facultatif)
          </h2>
          <label htmlFor="inv-ai-text" className="mt-2 block text-sm text-mist-700">
            Décrivez la facture en quelques mots (français, darija ou arabe) : l’assistant remplit le client et les lignes. Les prix non écrits restent vides.
          </label>
          <textarea
            id="inv-ai-text"
            className={`${input} min-h-24 resize-y`}
            rows={3}
            maxLength={2000}
            dir="auto"
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            placeholder="Ex. : Karim Alaoui, Tanger, 2 climatiseurs 12000 BTU à 4500 DH, pose 1200 DH"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void fillWithAi()} disabled={aiBusy || !aiText.trim()} className={`${btn.base} ${btn.secondary}`}>
              <Sparkles className="size-4" aria-hidden="true" />
              {aiBusy ? 'Préparation…' : 'Préparer la facture'}
            </button>
          </div>
          {aiMsg && (
            <p role={aiMsg.ok ? 'status' : 'alert'} className={`mt-3 text-sm font-medium ${aiMsg.ok ? 'text-violet-900' : 'text-red-700'}`}>
              {aiMsg.text}
            </p>
          )}
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="inv-client">
          <h2 id="inv-client" className="text-lg font-bold">
            Client et facture
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field id="inv-name" label="Nom du client *" error={errors['clientName']}>
              {(a) => <input {...a} className={input} value={v.clientName} maxLength={L.clientName} onChange={(e) => set('clientName', e.target.value)} dir="auto" autoComplete="off" />}
            </Field>
            <Field id="inv-date" label="Date de la facture *" error={errors['issueDate']}>
              {(a) => <input {...a} type="date" className={input} value={v.issueDate} onChange={(e) => set('issueDate', e.target.value)} />}
            </Field>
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
            <Field id="inv-tva" label="TVA (%)" error={errors['tvaRate']} hint="Mettre 0 si la facture est sans TVA." className="max-w-40">
              {(a) => <input {...a} className={`${input} text-end tabular-nums`} value={v.tvaRate} onChange={(e) => set('tvaRate', e.target.value)} inputMode="decimal" dir="ltr" />}
            </Field>
            <Field id="inv-terms" label="Conditions de paiement" error={errors['paymentTerms']} hint="Ex. : Paiement à réception, par virement ou en espèces.">
              {(a) => <input {...a} className={input} value={v.paymentTerms} maxLength={L.paymentTerms} onChange={(e) => set('paymentTerms', e.target.value)} />}
            </Field>
            <Field id="inv-notes" label="Remarques (imprimées sur la facture)" error={errors['notes']}>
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
            {busy ? 'Enregistrement…' : inv ? 'Enregistrer' : 'Créer la facture'}
          </button>
          {inv && !dirty ? (
            <a href={`/admin/invoices/${inv.id}/print`} className={`${btn.base} ${btn.secondary}`}>
              <Printer className="size-4" aria-hidden="true" />
              Imprimer / PDF
            </a>
          ) : (
            <button type="button" className={`${btn.base} ${btn.secondary}`} disabled={busy} onClick={() => void save(true)}>
              <Printer className="size-4" aria-hidden="true" />
              {inv ? 'Enregistrer et imprimer' : 'Créer et imprimer'}
            </button>
          )}
          {inv && props.canDelete && (
            <button type="button" className={`${btn.base} ${btn.dangerGhost} ms-auto`} disabled={busy} onClick={() => setAskDelete(true)}>
              <Trash2 className="size-4" aria-hidden="true" />
              Supprimer
            </button>
          )}
        </div>
      </form>

      <ConfirmDialog open={askDelete} title={`Supprimer la facture ${inv?.number ?? ''} ?`} confirmLabel="Supprimer définitivement" busy={busy} onConfirm={() => void remove()} onCancel={() => setAskDelete(false)}>
        C’est la dernière facture de l’année : son numéro sera réutilisé par la prochaine facture. Pour une facture déjà remise au client, choisissez plutôt le statut « Annulée ».
      </ConfirmDialog>
    </div>
  );
}
