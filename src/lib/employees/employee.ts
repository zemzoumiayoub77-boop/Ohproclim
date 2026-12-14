/**
 * Employees (admin › Employés): validation and pay arithmetic. Pure module,
 * shared by the admin pages and the server.
 *
 * Pay = for each recorded day, the day's pay (copied when the day was
 * recorded): full day = the daily pay, half day = half of it (rounded to the
 * centime), absent = 0. What is still owed = earned − money given (advances
 * and pay).
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';
import { isValidDate, toCentimes } from '@/lib/invoices/invoice';

export type DayStatus = 'full' | 'half' | 'absent';
export const DAY_STATUSES: readonly DayStatus[] = ['full', 'half', 'absent'];
export const DAY_LABEL: Record<DayStatus, string> = { full: 'Journée', half: '½ journée', absent: 'Absent' };
export const DAY_UNITS: Record<DayStatus, number> = { full: 1, half: 0.5, absent: 0 };

export type PaymentKind = 'advance' | 'pay';
export const PAYMENT_LABEL: Record<PaymentKind, string> = { advance: 'Avance', pay: 'Paie' };

export const EMPLOYEE_LIMITS = { name: 120, role: 60, phone: 30, notes: 1000, dayNote: 200, maxRate: 100_000_00, maxPayment: 1_000_000_00, dayBatch: 100 } as const;

export type Errors = Record<string, string>;
type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Errors };

export interface EmployeeInput {
  name: string;
  role: string;
  phone: string;
  /** Pay for one full day, centimes. */
  dailyRate: number;
  active: boolean;
  notes: string;
}

export function parseEmployeeInput(raw: unknown): Parsed<EmployeeInput> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: Errors = {};
  const line = (k: string, max: number) => {
    const v = cleanLine(r[k]);
    if (v.length > max) errors[k] = `${max} caractères maximum.`;
    return v;
  };
  const name = line('name', EMPLOYEE_LIMITS.name);
  if (!name) errors['name'] = 'Indiquez le nom.';
  const role = line('role', EMPLOYEE_LIMITS.role);
  const phone = line('phone', EMPLOYEE_LIMITS.phone);
  const notes = cleanText(r['notes']);
  if (notes.length > EMPLOYEE_LIMITS.notes) errors['notes'] = `${EMPLOYEE_LIMITS.notes} caractères maximum.`;
  const rateRaw = r['dailyRate'];
  const dailyRate = rateRaw === '' || rateRaw === undefined || rateRaw === null ? 0 : toCentimes(rateRaw);
  if (dailyRate === null || dailyRate < 0 || dailyRate > EMPLOYEE_LIMITS.maxRate) errors['dailyRate'] = 'Montant non valide (ex. : 250 ou 250,50).';
  const active = r['active'] === undefined ? true : r['active'] === true || r['active'] === 'true' || r['active'] === 1;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, role, phone, dailyRate: dailyRate!, active, notes } };
}

export interface DayEntry {
  employeeId: number;
  /** null = remove what was recorded for that day. */
  status: DayStatus | null;
  note: string;
}

/** { day, entries: [{ employeeId, status, note }] } — one day, one or more people. */
export function parseDaysInput(raw: unknown): Parsed<{ day: string; entries: DayEntry[] }> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: Errors = {};
  const day = typeof r['day'] === 'string' ? r['day'] : '';
  if (!isValidDate(day)) errors['day'] = 'Date non valide.';
  const list = Array.isArray(r['entries']) ? r['entries'] : [];
  if (!list.length || list.length > EMPLOYEE_LIMITS.dayBatch) errors['entries'] = 'Rien à enregistrer.';
  const entries: DayEntry[] = [];
  for (const e of list.slice(0, EMPLOYEE_LIMITS.dayBatch)) {
    const o = e && typeof e === 'object' ? (e as Record<string, unknown>) : {};
    const employeeId = Number(o['employeeId']);
    const status = o['status'] === null || o['status'] === '' ? null : (o['status'] as DayStatus);
    const note = cleanLine(o['note']);
    if (!Number.isInteger(employeeId) || employeeId <= 0 || (status !== null && !DAY_STATUSES.includes(status)) || note.length > EMPLOYEE_LIMITS.dayNote) {
      errors['entries'] = 'Pointage non valide.';
      break;
    }
    entries.push({ employeeId, status, note });
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { day, entries } };
}

export interface PaymentInput {
  day: string;
  amount: number;
  kind: PaymentKind;
  note: string;
}

export function parsePaymentInput(raw: unknown): Parsed<PaymentInput> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: Errors = {};
  const day = typeof r['day'] === 'string' ? r['day'] : '';
  if (!isValidDate(day)) errors['day'] = 'Date non valide.';
  const amount = toCentimes(r['amount']);
  if (amount === null || amount <= 0 || amount > EMPLOYEE_LIMITS.maxPayment) errors['amount'] = 'Indiquez le montant (ex. : 500).';
  const kind = r['kind'] === 'pay' ? 'pay' : r['kind'] === 'advance' ? 'advance' : null;
  if (!kind) errors['kind'] = 'Choisissez Avance ou Paie.';
  const note = cleanLine(r['note']);
  if (note.length > EMPLOYEE_LIMITS.dayNote) errors['note'] = `${EMPLOYEE_LIMITS.dayNote} caractères maximum.`;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { day, amount: amount!, kind: kind!, note } };
}

/** Sunday is the day off: it is not counted automatically. */
export const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

/** Days written automatically at most this far back (date of entry in the company). */
export const MAX_BACKFILL_DAYS = 400;

/**
 * Date of entry of a new employee (optional, today by default): from that
 * day on, Monday to Saturday count as worked automatically.
 */
export function parseStartDate(raw: unknown, today: string): { ok: true; value: string } | { ok: false; errors: Errors } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: today };
  const day = typeof raw === 'string' ? raw : '';
  if (!isValidDate(day) || day > today || day < shiftDay(today, -MAX_BACKFILL_DAYS)) {
    return { ok: false, errors: { startDate: `Date non valide (au plus tard aujourd’hui, au plus tôt il y a ${MAX_BACKFILL_DAYS} jours).` } };
  }
  return { ok: true, value: day };
}

/** Pay of one recorded day, centimes. */
export function dayPay(status: DayStatus, rate: number): number {
  return status === 'full' ? rate : status === 'half' ? Math.round(rate / 2) : 0;
}

export interface PaySummary {
  /** Days worked (a half day counts 0.5). */
  days: number;
  full: number;
  half: number;
  absent: number;
  earned: number;
  paid: number;
  /** earned − paid (negative = paid in advance). */
  owed: number;
}

export function paySummary(days: readonly { status: DayStatus; rate: number }[], payments: readonly { amount: number }[]): PaySummary {
  const s = { days: 0, full: 0, half: 0, absent: 0, earned: 0, paid: 0, owed: 0 };
  for (const d of days) {
    s[d.status]++;
    s.days += DAY_UNITS[d.status];
    s.earned += dayPay(d.status, d.rate);
  }
  for (const p of payments) s.paid += p.amount;
  s.owed = s.earned - s.paid;
  return s;
}

/** "2026-12" → first and last day. */
export function monthRange(month: string): { from: string; to: string } | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const [y, m] = month.split('-').map(Number) as [number, number];
  if (m < 1 || m > 12 || y < 2000 || y > 2100) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

/** Today in Morocco ("YYYY-MM-DD"). */
export function todayMorocco(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(now);
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "12,5" days, French style. */
export const formatDays = (n: number) => String(n).replace('.', ',');
