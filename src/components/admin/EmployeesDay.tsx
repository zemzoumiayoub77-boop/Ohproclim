/**
 * Admin › Employés › Pointage: one day, everyone active. Monday to Saturday
 * everyone is already counted « Journée » automatically; the admin only marks
 * the absents and half days (and, on a Sunday, who worked). A note (chantier)
 * can be added. Nothing is saved until « Enregistrer le pointage ».
 */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, Save } from 'lucide-react';
import { DAY_LABEL, DAY_STATUSES, dayLabel, EMPLOYEE_LIMITS as L, isSunday, shiftDay, type DayStatus } from '@/lib/employees/employee';
import type { Employee } from '@/lib/server/employees';
import { api, ApiError } from './api';
import { fieldInput } from './EmployeesAdmin';
import { btn, Notice, type NoticeState } from './ui';

interface BoardRow {
  employee: Employee;
  status: DayStatus | null;
  note: string;
}

const CHOICE: Record<DayStatus, string> = {
  full: 'peer-checked:bg-emerald-600 peer-checked:text-white peer-checked:ring-emerald-600',
  half: 'peer-checked:bg-amber-500 peer-checked:text-navy-950 peer-checked:ring-amber-500',
  absent: 'peer-checked:bg-red-600 peer-checked:text-white peer-checked:ring-red-600',
};

export default function EmployeesDay(props: { day: string; today: string; board: BoardRow[] }) {
  const [saved, setSaved] = useState(props.board);
  const [rows, setRows] = useState(props.board);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const { day } = props;

  const changed = useMemo(() => rows.filter((r, i) => r.status !== saved[i]?.status || r.note !== saved[i]?.note), [rows, saved]);
  const set = (i: number, patch: Partial<BoardRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save() {
    if (!changed.length) return;
    setBusy(true);
    setNotice(null);
    try {
      const out = await api<{ board: BoardRow[] }>('PUT', '/api/admin/employees/days', {
        day,
        entries: changed.map((r) => ({ employeeId: r.employee.id, status: r.status, note: r.note })),
      });
      setSaved(out.board);
      setRows(out.board);
      setNotice({ kind: 'success', text: `Pointage du ${dayLabel(day)} enregistré.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  const nav = (to: string) => {
    if (changed.length && !window.confirm('Le pointage n’est pas enregistré. Changer de jour quand même ?')) return;
    window.location.href = `/admin/employees/pointage?date=${to}`;
  };

  return (
    <div>
      <p className="text-sm">
        <a href="/admin/employees" className="font-semibold text-brand-700 hover:underline">
          ← Employés
        </a>
      </p>
      <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Pointage</h1>
      <p className="mt-1 text-mist-600">Du lundi au samedi, tout le monde est compté présent automatiquement. Changez seulement ceux qui étaient absents ou qui ont travaillé une demi-journée.</p>

      <nav aria-label="Jour" className="mt-5 flex items-center justify-between gap-2 rounded-2xl bg-white p-2 shadow-card ring-1 ring-mist-200/80">
        <button type="button" onClick={() => nav(shiftDay(day, -1))} className={`${btn.base} ${btn.secondary} px-3`} aria-label="Jour précédent">
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
        </button>
        <div className="text-center">
          <p className="font-bold first-letter:uppercase" data-day={day}>
            {dayLabel(day)}
          </p>
          {day !== props.today && (
            <button type="button" onClick={() => nav(props.today)} className="text-sm font-semibold text-brand-700 hover:underline">
              Revenir à aujourd’hui
            </button>
          )}
        </div>
        {day < props.today ? (
          <button type="button" onClick={() => nav(shiftDay(day, 1))} className={`${btn.base} ${btn.secondary} px-3`} aria-label="Jour suivant">
            <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        ) : (
          <span className="size-10" aria-hidden="true" />
        )}
      </nav>

      <div className="mt-4">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-3xl border border-dashed border-mist-300 px-6 py-10 text-center text-mist-600">
          Aucun employé actif. <a href="/admin/employees" className="font-semibold text-brand-700 hover:underline">Ajoutez d’abord vos employés</a>.
        </p>
      ) : (
        <>
          {isSunday(day) && (
            <p className="mt-4 flex items-start gap-2 rounded-2xl bg-brand-50 px-4 py-3 text-[0.9375rem] font-medium text-brand-800 ring-1 ring-brand-100" data-sunday>
              <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              Dimanche : jour de repos, personne n’est compté. Choisissez seulement ceux qui ont travaillé.
            </p>
          )}
          <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
            {rows.map((r, i) => (
              <li key={r.employee.id} className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80" data-board={r.employee.id}>
                <fieldset>
                  <legend dir="auto" className="text-start font-bold break-words">
                    {r.employee.name}
                    {r.employee.role && <span className="font-medium text-mist-500"> · {r.employee.role}</span>}
                  </legend>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {DAY_STATUSES.map((s) => (
                      <label key={s} className="relative">
                        <input type="radio" className="peer sr-only" name={`st-${r.employee.id}`} value={s} checked={r.status === s} onChange={() => set(i, { status: s })} />
                        <span className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-white px-2 py-2 text-center text-sm font-semibold ring-1 ring-mist-300 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600 ${CHOICE[s]}`}>
                          {DAY_LABEL[s]}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <div className="min-w-0 grow">
                    <label htmlFor={`note-${r.employee.id}`} className="text-sm font-semibold">
                      Chantier / note
                    </label>
                    <input id={`note-${r.employee.id}`} className={fieldInput} value={r.note} maxLength={L.dayNote} onChange={(e) => set(i, { note: e.target.value })} dir="auto" autoComplete="off" />
                  </div>
                  {r.status !== null && (
                    <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => set(i, { status: null, note: '' })}>
                      Effacer
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-5 flex items-center gap-3 rounded-2xl bg-white/95 p-2.5 shadow-lift ring-1 ring-mist-200 backdrop-blur lg:bottom-4">
            <button type="button" className={`${btn.base} ${btn.primary} shrink-0`} aria-label="Enregistrer le pointage" onClick={() => void save()} disabled={busy || changed.length === 0}>
              <Save className="size-4" aria-hidden="true" />
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <p className="min-w-0 text-sm leading-snug text-mist-600">{changed.length === 0 ? 'Tout est enregistré.' : `${changed.length} modification${changed.length > 1 ? 's' : ''} à enregistrer.`}</p>
          </div>
        </>
      )}
    </div>
  );
}
