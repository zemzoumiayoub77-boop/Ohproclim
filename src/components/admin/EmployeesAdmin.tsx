/**
 * Admin › Employés: the technicians and workers, with this month's days and
 * pay. From here the director adds, edits or removes a person, opens the day's
 * attendance (Pointage) or one person's month.
 */
import { useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, HardHat, Pencil, Phone, Plus, Save, Trash2 } from 'lucide-react';
import { EMPLOYEE_LIMITS as L, formatDays, monthLabel, shiftMonth, type EmployeeInput } from '@/lib/employees/employee';
import { formatMad } from '@/lib/invoices/invoice';
import type { Employee, EmployeeRow } from '@/lib/server/employees';
import { api, ApiError } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

export const fieldInput =
  'mt-1.5 block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-[0.9375rem] ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-600';

/** 25000 centimes → "250" ; 25050 → "250,50". */
export const centsToText = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2).replace('.', ','));

type FormValue = Omit<EmployeeInput, 'dailyRate'> & { dailyRate: string };

function EmployeeForm(props: { employee: Employee | null; today: string; onSaved: (e: Employee) => void; onCancel: () => void }) {
  const e0 = props.employee;
  const [v, setV] = useState<FormValue>(
    e0 ? { name: e0.name, role: e0.role, phone: e0.phone, dailyRate: centsToText(e0.dailyRate), active: e0.active, notes: e0.notes } : { name: '', role: '', phone: '', dailyRate: '', active: true, notes: '' },
  );
  const [startDate, setStartDate] = useState(props.today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof FormValue>(k: K, value: FormValue[K]) => {
    setV((x) => ({ ...x, [k]: value }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };
  async function save() {
    setBusy(true);
    setError('');
    try {
      const out = e0 ? await api<{ employee: Employee }>('PUT', `/api/admin/employees/${e0.id}`, v) : await api<{ employee: Employee }>('POST', '/api/admin/employees', { ...v, startDate });
      props.onSaved(out.employee);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const text = (k: 'name' | 'role' | 'phone' | 'dailyRate', label: string, max: number, extra: Record<string, string> = {}) => (
    <div>
      <label htmlFor={`emp-${k}`} className="text-sm font-semibold">
        {label}
      </label>
      <input id={`emp-${k}`} className={fieldInput} value={v[k]} maxLength={max} aria-invalid={Boolean(errors[k])} onChange={(e) => set(k, e.target.value)} dir="auto" autoComplete="off" {...extra} />
      {errors[k] && <p className="mt-1 text-sm font-medium text-red-700">{errors[k]}</p>}
    </div>
  );
  return (
    <form
      className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-brand-200 sm:p-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2 className="text-lg font-bold">{e0 ? `Modifier « ${e0.name} »` : 'Nouvel employé'}</h2>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-900 ring-1 ring-red-200">
          {error}
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {text('name', 'Nom et prénom *', L.name)}
        {text('role', 'Poste (ex. : technicien, aide)', L.role)}
        {text('phone', 'Téléphone', L.phone, { inputMode: 'tel', dir: 'ltr' })}
        <div>
          {text('dailyRate', 'Salaire d’une journée (DH)', 12, { inputMode: 'decimal', dir: 'ltr', placeholder: 'ex. : 250' })}
          {e0 && <p className="mt-1 text-xs text-mist-500">Un nouveau montant compte à partir de demain ; les jours passés gardent leur montant.</p>}
        </div>
        {!e0 && (
          <div>
            <label htmlFor="emp-startDate" className="text-sm font-semibold">
              Date d’entrée
            </label>
            <input id="emp-startDate" type="date" className={fieldInput} value={startDate} max={props.today} aria-invalid={Boolean(errors['startDate'])} onChange={(e) => setStartDate(e.target.value)} />
            {errors['startDate'] ? <p className="mt-1 text-sm font-medium text-red-700">{errors['startDate']}</p> : <p className="mt-1 text-xs text-mist-500">À partir de ce jour, chaque jour du lundi au samedi compte comme une journée.</p>}
          </div>
        )}
        <div className="sm:col-span-2">
          <label htmlFor="emp-notes" className="text-sm font-semibold">
            Note interne
          </label>
          <textarea id="emp-notes" rows={2} className={`${fieldInput} resize-y`} value={v.notes} maxLength={L.notes} onChange={(e) => set('notes', e.target.value)} dir="auto" />
        </div>
        <label className="flex items-center gap-3 text-[0.9375rem] font-medium sm:col-span-2">
          <input type="checkbox" className="size-5 rounded accent-brand-600" checked={v.active} onChange={(e) => set('active', e.target.checked)} />
          Travaille actuellement chez nous (ses journées sont comptées automatiquement)
        </label>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
          <Save className="size-4" aria-hidden="true" />
          {busy ? 'Enregistrement…' : e0 ? 'Enregistrer' : 'Ajouter l’employé'}
        </button>
        <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={props.onCancel} disabled={busy}>
          Annuler
        </button>
      </div>
    </form>
  );
}

export default function EmployeesAdmin(props: { employees: EmployeeRow[]; month: string; currentMonth: string; today: string }) {
  const [rows, setRows] = useState(props.employees);
  const [editing, setEditing] = useState<Employee | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<EmployeeRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const { month } = props;

  async function saved(e: Employee) {
    const isNew = editing === 'new';
    setEditing(null);
    setNotice({ kind: 'success', text: isNew ? `« ${e.name} » ajouté. Ses journées sont comptées automatiquement (sauf le dimanche).` : `« ${e.name} » enregistré.` });
    // The days counted automatically change the totals: read them again.
    try {
      setRows((await api<{ employees: EmployeeRow[] }>('GET', `/api/admin/employees?month=${month}`)).employees);
    } catch {
      window.location.reload();
    }
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api('DELETE', `/api/admin/employees/${toDelete.id}`);
      setRows((rs) => rs.filter((r) => r.id !== toDelete.id));
      setNotice({ kind: 'success', text: `« ${toDelete.name} » supprimé, avec ses journées et paiements.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as ApiError).message });
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  }

  const totals = rows.reduce((t, r) => ({ earned: t.earned + r.month.earned, paid: t.paid + r.month.paid, days: t.days + r.month.days }), { earned: 0, paid: 0, days: 0 });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Employés</h1>
          <p className="mt-1 text-mist-600">Chaque jour du lundi au samedi compte automatiquement comme une journée ; le dimanche est le jour de repos. Dans le pointage, marquez seulement les absents et les demi-journées. Le salaire se calcule tout seul.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/admin/employees/pointage" className={`${btn.base} ${btn.primary}`}>
            <CalendarCheck className="size-4" aria-hidden="true" />
            Pointage du jour
          </a>
          {editing === null && (
            <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden="true" />
              Ajouter un employé
            </button>
          )}
        </div>
      </div>
      <div className="mt-5">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>
      {editing === 'new' && (
        <div className="mt-5">
          <EmployeeForm employee={null} today={props.today} onSaved={(e) => void saved(e)} onCancel={() => setEditing(null)} />
        </div>
      )}

      <nav aria-label="Mois" className="mt-6 flex items-center justify-between gap-2 rounded-2xl bg-white p-2 shadow-card ring-1 ring-mist-200/80">
        <a href={`/admin/employees?month=${shiftMonth(month, -1)}`} className={`${btn.base} ${btn.secondary} px-3`} aria-label="Mois précédent">
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        </a>
        <p className="text-center font-bold capitalize">{monthLabel(month)}</p>
        {month < props.currentMonth ? (
          <a href={`/admin/employees?month=${shiftMonth(month, 1)}`} className={`${btn.base} ${btn.secondary} px-3`} aria-label="Mois suivant">
            <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
          </a>
        ) : (
          <span className="size-10" aria-hidden="true" />
        )}
      </nav>

      {rows.length > 0 && (
        <dl className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
          <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80">
            <dt className="text-sm text-mist-600">Jours travaillés</dt>
            <dd className="mt-1 text-xl font-bold">{formatDays(totals.days)}</dd>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80">
            <dt className="text-sm text-mist-600">Salaires du mois</dt>
            <dd className="mt-1 text-xl font-bold whitespace-nowrap">{formatMad(totals.earned)}</dd>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80">
            <dt className="text-sm text-mist-600">Déjà donné ce mois</dt>
            <dd className="mt-1 text-xl font-bold whitespace-nowrap">{formatMad(totals.paid)}</dd>
          </div>
        </dl>
      )}

      {rows.length > 0 ? (
        <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3">
          {rows.map((r) =>
            editing !== null && editing !== 'new' && editing.id === r.id ? (
              <li key={r.id}>
                <EmployeeForm employee={r} today={props.today} onSaved={(e) => void saved(e)} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={r.id} className={`rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:p-5 ${r.active ? '' : 'opacity-75'}`} data-employee={r.id}>
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <p dir="auto" className="text-start text-[1.0625rem] font-bold break-words">
                      {r.name}
                    </p>
                    <p className="text-sm text-mist-600">
                      {[r.role, r.dailyRate ? `${formatMad(r.dailyRate)} / jour` : 'Salaire d’une journée non indiqué', r.active ? '' : 'Ne travaille plus'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {r.phone && (
                    <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} dir="ltr" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
                      <Phone className="size-3.5" aria-hidden="true" />
                      {r.phone}
                    </a>
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div className="rounded-xl bg-mist-50 px-3 py-2">
                    <dt className="text-mist-600">Jours travaillés</dt>
                    <dd className="font-bold" data-days>
                      {formatDays(r.month.days)}
                      {r.month.absent > 0 && <span className="font-medium text-mist-500"> · {r.month.absent} abs.</span>}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-mist-50 px-3 py-2">
                    <dt className="text-mist-600">Gagné ce mois</dt>
                    <dd className="font-bold whitespace-nowrap" data-earned>
                      {formatMad(r.month.earned)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-mist-50 px-3 py-2">
                    <dt className="text-mist-600">Donné ce mois</dt>
                    <dd className="font-bold whitespace-nowrap">{formatMad(r.month.paid)}</dd>
                  </div>
                  <div className={`rounded-xl px-3 py-2 ${r.owedTotal > 0 ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-950'}`}>
                    <dt>{r.owedTotal >= 0 ? 'Reste à payer' : 'Payé en avance'}</dt>
                    <dd className="font-bold whitespace-nowrap" data-owed>
                      {formatMad(Math.abs(r.owedTotal))}
                    </dd>
                  </div>
                </dl>
                {r.notes && (
                  <p dir="auto" className="mt-2 text-start text-sm whitespace-pre-line text-mist-500">
                    {r.notes}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`/admin/employees/${r.id}?month=${month}`} className={`${btn.base} ${btn.secondary}`}>
                    <CalendarCheck className="size-4" aria-hidden="true" />
                    Jours et paie
                  </a>
                  <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setEditing(r)} aria-label={`Modifier ${r.name}`}>
                    <Pencil className="size-4" aria-hidden="true" />
                    Modifier
                  </button>
                  <button type="button" className={`${btn.base} ${btn.dangerGhost}`} onClick={() => setToDelete(r)} aria-label={`Supprimer ${r.name}`}>
                    <Trash2 className="size-4" aria-hidden="true" />
                    Supprimer
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      ) : (
        editing === null && (
          <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed border-mist-300 px-6 py-14 text-center text-mist-600">
            <HardHat className="size-10 text-mist-400" aria-hidden="true" />
            <p className="mt-3">Aucun employé pour le moment. Ajoutez vos techniciens pour pointer leurs journées.</p>
          </div>
        )
      )}

      <ConfirmDialog open={toDelete !== null} title={`Supprimer « ${toDelete?.name ?? ''} » ?`} confirmLabel="Supprimer définitivement" busy={busy} onConfirm={() => void remove()} onCancel={() => setToDelete(null)}>
        Toutes ses journées pointées et tous ses paiements seront aussi supprimés. Si la personne ne travaille plus chez vous mais que vous voulez garder l’historique, choisissez plutôt « Modifier » et décochez « Travaille actuellement chez nous ».
      </ConfirmDialog>
    </div>
  );
}
