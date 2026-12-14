/**
 * Admin › Employés › one person: the month's calendar (worked, half, absent),
 * the pay computed from it, and the advances / pay given.
 */
import { useState } from 'react';
import { ChevronLeft, ChevronRight, HandCoins, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { DAY_LABEL, dayLabel, dayPay, isSunday, EMPLOYEE_LIMITS as L, formatDays, monthLabel, monthRange, PAYMENT_LABEL, paySummary, shiftMonth, type DayStatus, type PaymentKind } from '@/lib/employees/employee';
import { formatMad } from '@/lib/invoices/invoice';
import { waNumber } from '@/lib/invoices/pdf';
import type { Employee, Payment, WorkDay } from '@/lib/server/employees';
import { api, ApiError } from './api';
import { fieldInput } from './EmployeesAdmin';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

const CELL: Record<DayStatus, string> = {
  full: 'bg-emerald-600 text-white',
  half: 'bg-amber-400 text-navy-950',
  absent: 'bg-red-100 text-red-900 ring-1 ring-red-200',
};
const SHORT: Record<DayStatus, string> = { full: 'J', half: '½', absent: 'A' };
const WEEK = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export default function EmployeeMonth(props: { employee: Employee; month: string; currentMonth: string; today: string; days: WorkDay[]; payments: Payment[]; owedTotal: number }) {
  const { employee: e, month, days } = props;
  const [payments, setPayments] = useState(props.payments);
  const [owedTotal, setOwedTotal] = useState(props.owedTotal);
  const [form, setForm] = useState({ day: props.today.startsWith(month) ? props.today : (monthRange(month)?.to ?? props.today), amount: '', kind: 'advance' as PaymentKind, note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Payment | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const s = paySummary(days, payments);
  const range = monthRange(month)!;
  const byDay = new Map(days.map((d) => [d.day, d]));
  const lastDay = Number(range.to.slice(8));
  const offset = (new Date(`${range.from}T00:00:00Z`).getUTCDay() + 6) % 7;

  async function addPayment() {
    setBusy(true);
    setErrors({});
    try {
      const out = await api<{ payment: Payment }>('POST', `/api/admin/employees/${e.id}/payments`, form);
      if (out.payment.day.startsWith(month)) setPayments((ps) => [...ps, out.payment].sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id));
      setOwedTotal((o) => o - out.payment.amount);
      setForm((f) => ({ ...f, amount: '', note: '' }));
      setNotice({ kind: 'success', text: `${PAYMENT_LABEL[out.payment.kind]} de ${formatMad(out.payment.amount)} enregistrée.` });
    } catch (err) {
      const x = err as ApiError;
      setErrors(x.fields ?? {});
      setNotice({ kind: 'error', text: x.message });
    } finally {
      setBusy(false);
    }
  }

  async function removePayment() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api('DELETE', `/api/admin/employees/${e.id}/payments/${toDelete.id}`);
      setPayments((ps) => ps.filter((p) => p.id !== toDelete.id));
      setOwedTotal((o) => o + toDelete.amount);
      setNotice({ kind: 'success', text: 'Paiement supprimé.' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as ApiError).message });
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  }

  const wa = waNumber(e.phone);
  const recap = [
    `Bonjour ${e.name},`,
    `Récapitulatif ${monthLabel(month)} :`,
    `- Jours travaillés : ${formatDays(s.days)}${s.half ? ` (dont ${s.half} demi-journée${s.half > 1 ? 's' : ''})` : ''}`,
    `- Salaire : ${formatMad(s.earned)}`,
    `- Déjà reçu : ${formatMad(s.paid)}`,
    `- ${s.owed >= 0 ? 'Reste' : 'Avance en plus'} : ${formatMad(Math.abs(s.owed))}`,
  ].join('\n');

  return (
    <div>
      <p className="text-sm">
        <a href={`/admin/employees?month=${month}`} className="font-semibold text-brand-700 hover:underline">
          ← Employés
        </a>
      </p>
      <h1 dir="auto" className="mt-2 text-start text-2xl font-bold break-words sm:text-3xl">
        {e.name}
      </h1>
      <p className="mt-1 text-mist-600">{[e.role, e.dailyRate ? `${formatMad(e.dailyRate)} / jour` : 'Salaire d’une journée non indiqué'].filter(Boolean).join(' · ')}</p>

      <nav aria-label="Mois" className="mt-5 flex items-center justify-between gap-2 rounded-2xl bg-white p-2 shadow-card ring-1 ring-mist-200/80">
        <a href={`/admin/employees/${e.id}?month=${shiftMonth(month, -1)}`} className={`${btn.base} ${btn.secondary} px-3`} aria-label="Mois précédent">
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        </a>
        <p className="font-bold capitalize">{monthLabel(month)}</p>
        {month < props.currentMonth ? (
          <a href={`/admin/employees/${e.id}?month=${shiftMonth(month, 1)}`} className={`${btn.base} ${btn.secondary} px-3`} aria-label="Mois suivant">
            <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
          </a>
        ) : (
          <span className="size-10" aria-hidden="true" />
        )}
      </nav>

      <div className="mt-4">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" data-summary>
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80">
          <dt className="text-sm text-mist-600">Jours travaillés</dt>
          <dd className="mt-1 text-xl font-bold">{formatDays(s.days)}</dd>
          <dd className="text-xs text-mist-500">
            {s.full} j. · {s.half} ½ · {s.absent} abs.
          </dd>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80">
          <dt className="text-sm text-mist-600">Salaire du mois</dt>
          <dd className="mt-1 text-xl font-bold whitespace-nowrap" data-earned>
            {formatMad(s.earned)}
          </dd>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80">
          <dt className="text-sm text-mist-600">Donné ce mois</dt>
          <dd className="mt-1 text-xl font-bold whitespace-nowrap" data-paid>
            {formatMad(s.paid)}
          </dd>
        </div>
        <div className={`rounded-2xl p-4 shadow-card ring-1 ${s.owed > 0 ? 'bg-amber-50 ring-amber-200' : 'bg-emerald-50 ring-emerald-200'}`}>
          <dt className="text-sm">{s.owed >= 0 ? 'Reste à payer (mois)' : 'Payé en avance (mois)'}</dt>
          <dd className="mt-1 text-xl font-bold whitespace-nowrap" data-owed>
            {formatMad(Math.abs(s.owed))}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-mist-600" data-owed-total>
        Depuis le début : {owedTotal >= 0 ? `reste à payer ${formatMad(owedTotal)}` : `payé en avance de ${formatMad(-owedTotal)}`}.
      </p>

      <section className="mt-6 rounded-3xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="cal-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="cal-title" className="text-lg font-bold">
            Calendrier
          </h2>
          <p className="flex flex-wrap gap-3 text-xs text-mist-600">
            {(['full', 'half', 'absent'] as const).map((st) => (
              <span key={st} className="inline-flex items-center gap-1.5">
                <span className={`inline-flex size-5 items-center justify-center rounded text-[0.7rem] font-bold ${CELL[st]}`}>{SHORT[st]}</span>
                {DAY_LABEL[st]}
              </span>
            ))}
          </p>
        </div>
        <p className="mt-1 text-sm text-mist-600">Du lundi au samedi, chaque jour compte automatiquement comme une journée ; le dimanche (D) est le jour de repos. Touchez un jour pour le corriger.</p>
        <div className="mt-3 grid max-w-md grid-cols-7 gap-1 text-center sm:gap-1.5" role="list">
          {WEEK.map((w) => (
            <span key={w} className="pb-1 text-xs font-semibold text-mist-500" aria-hidden="true">
              {w}
            </span>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`o${i}`} aria-hidden="true" />
          ))}
          {Array.from({ length: lastDay }, (_, i) => {
            const day = `${month}-${String(i + 1).padStart(2, '0')}`;
            const d = byDay.get(day);
            const future = day > props.today;
            const sunday = isSunday(day);
            const label = `${dayLabel(day)} : ${d ? `${DAY_LABEL[d.status]}${d.note ? ` (${d.note})` : ''}` : sunday ? 'repos' : 'non compté'}`;
            return future ? (
              <span key={day} role="listitem" className="flex aspect-square items-center justify-center rounded-lg text-sm text-mist-300" aria-label={label}>
                {i + 1}
              </span>
            ) : (
              <a
                key={day}
                role="listitem"
                href={`/admin/employees/pointage?date=${day}`}
                title={label}
                aria-label={label}
                data-cal={day}
                data-status={d?.status ?? ''}
                className={`flex aspect-square flex-col items-center justify-center rounded-lg text-sm font-semibold leading-none hover:outline-2 hover:outline-brand-600 ${d ? CELL[d.status] : sunday ? 'text-mist-400' : 'bg-mist-50 text-mist-600 ring-1 ring-mist-200'}`}
              >
                {i + 1}
                {d && <span className="mt-0.5 text-[0.65rem] font-bold">{SHORT[d.status]}</span>}
              </a>
            );
          })}
        </div>
        {days.some((d) => d.note || d.status !== 'absent') && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">Détail jour par jour</summary>
            <ul className="mt-2 divide-y divide-mist-100 text-sm">
              {days.map((d) => (
                <li key={d.day} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                  <span className="first-letter:uppercase">
                    {dayLabel(d.day)} — {DAY_LABEL[d.status]}
                    {d.note && <span className="text-mist-500" dir="auto"> · {d.note}</span>}
                  </span>
                  <span className="font-medium whitespace-nowrap">{formatMad(dayPay(d.status, d.rate))}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="mt-6 rounded-3xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="pay-title">
        <h2 id="pay-title" className="text-lg font-bold">
          Avances et paie
        </h2>
        {payments.length === 0 ? (
          <p className="mt-2 text-sm text-mist-600">Rien donné ce mois-ci.</p>
        ) : (
          <ul className="mt-3 divide-y divide-mist-100">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-payment={p.id}>
                <span className="min-w-0 text-sm">
                  <span className="font-semibold">{PAYMENT_LABEL[p.kind]}</span> · {dayLabel(p.day)}
                  {p.note && <span className="text-mist-500" dir="auto"> · {p.note}</span>}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-bold whitespace-nowrap">{formatMad(p.amount)}</span>
                  <button type="button" className="rounded-lg p-2 text-red-700 hover:bg-red-50" onClick={() => setToDelete(p)} aria-label={`Supprimer ${PAYMENT_LABEL[p.kind].toLowerCase()} du ${dayLabel(p.day)}`}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-4 grid gap-3 rounded-2xl bg-mist-50 p-4 sm:grid-cols-2"
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            void addPayment();
          }}
        >
          <p className="flex items-center gap-2 font-semibold sm:col-span-2">
            <HandCoins className="size-4" aria-hidden="true" />
            Donner de l’argent
          </p>
          <div>
            <label htmlFor="pay-amount" className="text-sm font-semibold">
              Montant (DH) *
            </label>
            <input id="pay-amount" className={fieldInput} inputMode="decimal" dir="ltr" value={form.amount} aria-invalid={Boolean(errors['amount'])} onChange={(ev) => setForm((f) => ({ ...f, amount: ev.target.value }))} autoComplete="off" />
            {errors['amount'] && <p className="mt-1 text-sm font-medium text-red-700">{errors['amount']}</p>}
          </div>
          <div>
            <label htmlFor="pay-day" className="text-sm font-semibold">
              Date
            </label>
            <input id="pay-day" type="date" className={fieldInput} value={form.day} max={props.today} aria-invalid={Boolean(errors['day'])} onChange={(ev) => setForm((f) => ({ ...f, day: ev.target.value }))} />
            {errors['day'] && <p className="mt-1 text-sm font-medium text-red-700">{errors['day']}</p>}
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">Type</legend>
            <div className="mt-1.5 flex flex-wrap gap-4">
              {(['advance', 'pay'] as const).map((k) => (
                <label key={k} className="flex items-center gap-2 text-[0.9375rem]">
                  <input type="radio" name="pay-kind" className="size-4 accent-brand-600" checked={form.kind === k} onChange={() => setForm((f) => ({ ...f, kind: k }))} />
                  {k === 'advance' ? 'Avance (en cours de mois)' : 'Paie (règlement)'}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="pay-note" className="text-sm font-semibold">
              Note
            </label>
            <input id="pay-note" className={fieldInput} value={form.note} maxLength={L.dayNote} onChange={(ev) => setForm((f) => ({ ...f, note: ev.target.value }))} dir="auto" autoComplete="off" />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
              <Plus className="size-4" aria-hidden="true" />
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </section>

      {wa && (
        <p className="mt-6">
          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(recap)}`} target="_blank" rel="noopener noreferrer" className={`${btn.base} ${btn.success}`}>
            <MessageCircle className="size-4" aria-hidden="true" />
            Envoyer le récapitulatif par WhatsApp
          </a>
        </p>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer ce paiement ?"
        confirmLabel="Supprimer"
        busy={busy}
        onConfirm={() => void removePayment()}
        onCancel={() => setToDelete(null)}
      >
        {toDelete ? `${PAYMENT_LABEL[toDelete.kind]} de ${formatMad(toDelete.amount)} du ${dayLabel(toDelete.day)}. À faire seulement s’il a été saisi par erreur.` : ''}
      </ConfirmDialog>
    </div>
  );
}
