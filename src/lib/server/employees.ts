/**
 * Employees, their attendance and the money given to them (admin › Employés,
 * migration 0010). Amounts in centimes.
 */
import { dayPay, MAX_BACKFILL_DAYS, monthRange, paySummary, shiftDay, todayMorocco, type DayEntry, type DayStatus, type EmployeeInput, type PaymentInput, type PaymentKind, type PaySummary } from '@/lib/employees/employee';
import { AdminError, type Db } from '@/lib/server/admin-projects';

export interface Employee extends EmployeeInput {
  id: number;
  createdAt: string;
  /** Last day written automatically (see fillDays). */
  filledUntil: string;
}

/** An employee in the list, with the month's figures and the overall balance. */
export interface EmployeeRow extends Employee {
  month: PaySummary;
  /** Everything earned minus everything given, since the first day recorded. */
  owedTotal: number;
}

export interface WorkDay {
  day: string;
  status: DayStatus;
  rate: number;
  note: string;
}

export interface Payment extends PaymentInput {
  id: number;
}

interface Row {
  id: number;
  name: string;
  role: string;
  phone: string;
  daily_rate: number;
  active: number;
  notes: string;
  created_at: string;
  filled_until: string;
}

const toEmployee = (r: Row): Employee => ({ id: r.id, name: r.name, role: r.role, phone: r.phone, dailyRate: r.daily_rate, active: r.active === 1, notes: r.notes, createdAt: r.created_at, filledUntil: r.filled_until });


/** Today in Morocco; replaceable in tests. */
let clock = (): string => todayMorocco();
export function setEmployeesClock(fn: (() => string) | null): void {
  clock = fn ?? (() => todayMorocco());
}

/**
 * Automatic attendance: for each active person, every day from the last one
 * written (filled_until) to today counts as a full day ("Journée", at the
 * current daily pay), except Sundays (day off). A day the admin already set
 * is kept as it is (INSERT OR IGNORE), and a day written once is never
 * written again, so a day cleared by the admin stays cleared.
 * Runs before every read or change of the Employés data: no scheduled job.
 */
export async function fillDays(db: Db, today = clock()): Promise<void> {
  const oldest = shiftDay(today, -MAX_BACKFILL_DAYS);
  await db.batch([
    db
      .prepare(
        `WITH RECURSIVE d(employee_id, rate, day) AS (
           SELECT id, daily_rate, date(max(filled_until, ?2), '+1 day') FROM employees WHERE active = 1 AND filled_until < ?1
           UNION ALL
           SELECT employee_id, rate, date(day, '+1 day') FROM d WHERE day < ?1
         )
         INSERT OR IGNORE INTO employee_days (employee_id, day, status, rate, note)
         SELECT employee_id, day, 'full', rate, '' FROM d WHERE strftime('%w', day) <> '0'`,
      )
      .bind(today, oldest),
    db.prepare('UPDATE employees SET filled_until = ?1 WHERE active = 1 AND filled_until < ?1').bind(today),
  ]);
}

export async function getEmployee(db: Db, id: number): Promise<Employee | null> {
  const r = await db.prepare('SELECT * FROM employees WHERE id = ?1').bind(id).first<Row>();
  return r ? toEmployee(r) : null;
}

async function mustGet(db: Db, id: number): Promise<Employee> {
  const e = await getEmployee(db, id);
  if (!e) throw new AdminError(404, 'Cet employé n’existe pas ou a été supprimé.');
  return e;
}

/** Everyone (active first, then by name), with the figures of `month` ("YYYY-MM"). */
export async function listEmployees(db: Db, month: string): Promise<EmployeeRow[]> {
  const range = monthRange(month);
  if (!range) throw new AdminError(400, 'Mois non valide.');
  await fillDays(db);
  const [people, days, paid, totals] = await Promise.all([
    db.prepare('SELECT * FROM employees ORDER BY active DESC, name COLLATE NOCASE, id').all<Row>(),
    db.prepare('SELECT employee_id, day, status, rate FROM employee_days WHERE day BETWEEN ?1 AND ?2').bind(range.from, range.to).all<{ employee_id: number; status: DayStatus; rate: number }>(),
    db.prepare('SELECT employee_id, amount FROM employee_payments WHERE day BETWEEN ?1 AND ?2').bind(range.from, range.to).all<{ employee_id: number; amount: number }>(),
    db
      .prepare(
        // Half a day = half the day's pay, rounded to the centime (as dayPay()).
        `SELECT e.id,
                (SELECT SUM(CASE d.status WHEN 'full' THEN d.rate WHEN 'half' THEN (d.rate + 1) / 2 ELSE 0 END) FROM employee_days d WHERE d.employee_id = e.id) AS earned,
                (SELECT SUM(p.amount) FROM employee_payments p WHERE p.employee_id = e.id) AS paid
           FROM employees e`,
      )
      .all<{ id: number; earned: number | null; paid: number | null }>(),
  ]);
  return people.results.map((r) => {
    const t = totals.results.find((x) => x.id === r.id);
    return {
      ...toEmployee(r),
      month: paySummary(
        days.results.filter((d) => d.employee_id === r.id),
        paid.results.filter((p) => p.employee_id === r.id),
      ),
      owedTotal: (t?.earned ?? 0) - (t?.paid ?? 0),
    };
  });
}

/** startDate: first day counted automatically (date of entry, today by default). */
export async function createEmployee(db: Db, v: EmployeeInput, startDate = clock()): Promise<Employee> {
  const r = await db
    .prepare('INSERT INTO employees (name, role, phone, daily_rate, active, notes, filled_until) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id')
    .bind(v.name, v.role, v.phone, v.dailyRate, v.active ? 1 : 0, v.notes, shiftDay(startDate, -1))
    .first<{ id: number }>();
  if (!r) throw new AdminError(500, 'L’employé n’a pas pu être enregistré.');
  await fillDays(db);
  return (await getEmployee(db, r.id))!;
}

/**
 * A new daily pay applies to the days from tomorrow on; the days up to today
 * are written first at the old pay. Someone set back to active is counted
 * again from today (the days while inactive are not counted).
 */
export async function updateEmployee(db: Db, id: number, v: EmployeeInput): Promise<Employee> {
  const today = clock();
  await fillDays(db, today);
  const before = await mustGet(db, id);
  await db
    .prepare(
      `UPDATE employees SET name = ?2, role = ?3, phone = ?4, daily_rate = ?5, active = ?6, notes = ?7,
              filled_until = CASE WHEN ?8 THEN max(filled_until, ?9) ELSE filled_until END,
              updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?1`,
    )
    .bind(id, v.name, v.role, v.phone, v.dailyRate, v.active ? 1 : 0, v.notes, !before.active && v.active ? 1 : 0, shiftDay(today, -1))
    .run();
  await fillDays(db, today);
  return (await getEmployee(db, id))!;
}

/** Deletes the card with all its days and payments. */
export async function deleteEmployee(db: Db, id: number): Promise<void> {
  await mustGet(db, id);
  await db.batch([
    db.prepare('DELETE FROM employee_days WHERE employee_id = ?1').bind(id),
    db.prepare('DELETE FROM employee_payments WHERE employee_id = ?1').bind(id),
    db.prepare('DELETE FROM employees WHERE id = ?1').bind(id),
  ]);
}

/**
 * Records one day for one or more people. A new day takes the person's
 * current daily pay; changing an existing day keeps the pay it was recorded
 * with. status null = the day is cleared.
 */
export async function setDays(db: Db, day: string, entries: DayEntry[]): Promise<void> {
  if (day > clock()) throw new AdminError(400, 'On ne peut pas pointer un jour qui n’est pas encore arrivé.');
  await fillDays(db);
  const ids = [...new Set(entries.map((e) => e.employeeId))];
  const { results } = await db.prepare(`SELECT id, daily_rate FROM employees WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids)).all<{ id: number; daily_rate: number }>();
  if (results.length !== ids.length) throw new AdminError(404, 'Un des employés n’existe plus. Rechargez la page.');
  const rate = new Map(results.map((r) => [r.id, r.daily_rate]));
  await db.batch(
    entries.map((e) =>
      e.status === null
        ? db.prepare('DELETE FROM employee_days WHERE employee_id = ?1 AND day = ?2').bind(e.employeeId, day)
        : db
            .prepare(
              `INSERT INTO employee_days (employee_id, day, status, rate, note) VALUES (?1, ?2, ?3, ?4, ?5)
               ON CONFLICT(employee_id, day) DO UPDATE SET status = excluded.status, note = excluded.note,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
            )
            .bind(e.employeeId, day, e.status, rate.get(e.employeeId) ?? 0, e.note),
    ),
  );
}

/** The day's attendance of everyone active (and of inactive people recorded that day). */
export async function dayBoard(db: Db, day: string): Promise<{ employee: Employee; status: DayStatus | null; note: string }[]> {
  await fillDays(db);
  const { results } = await db
    .prepare(
      `SELECT e.*, d.status AS d_status, d.note AS d_note FROM employees e
         LEFT JOIN employee_days d ON d.employee_id = e.id AND d.day = ?1
        WHERE e.active = 1 OR d.status IS NOT NULL
        ORDER BY e.name COLLATE NOCASE, e.id`,
    )
    .bind(day)
    .all<Row & { d_status: DayStatus | null; d_note: string | null }>();
  return results.map((r) => ({ employee: toEmployee(r), status: r.d_status, note: r.d_note ?? '' }));
}

/** One person's month: each recorded day, each payment, and the totals. */
export async function employeeMonth(db: Db, id: number, month: string): Promise<{ employee: Employee; days: WorkDay[]; payments: Payment[]; summary: PaySummary; owedTotal: number }> {
  const range = monthRange(month);
  if (!range) throw new AdminError(400, 'Mois non valide.');
  await fillDays(db);
  const employee = await mustGet(db, id);
  const [days, payments, totals] = await Promise.all([
    db.prepare('SELECT day, status, rate, note FROM employee_days WHERE employee_id = ?1 AND day BETWEEN ?2 AND ?3 ORDER BY day').bind(id, range.from, range.to).all<WorkDay>(),
    db
      .prepare('SELECT id, day, amount, kind, note FROM employee_payments WHERE employee_id = ?1 AND day BETWEEN ?2 AND ?3 ORDER BY day, id')
      .bind(id, range.from, range.to)
      .all<{ id: number; day: string; amount: number; kind: PaymentKind; note: string }>(),
    db
      .prepare(`SELECT (SELECT SUM(CASE d.status WHEN 'full' THEN d.rate WHEN 'half' THEN (d.rate + 1) / 2 ELSE 0 END) FROM employee_days d WHERE d.employee_id = ?1) AS earned, (SELECT SUM(amount) FROM employee_payments WHERE employee_id = ?1) AS paid`)
      .bind(id)
      .first<{ earned: number | null; paid: number | null }>(),
  ]);
  return {
    employee,
    days: days.results,
    payments: payments.results,
    summary: paySummary(days.results, payments.results),
    owedTotal: (totals?.earned ?? 0) - (totals?.paid ?? 0),
  };
}

export async function addPayment(db: Db, employeeId: number, v: PaymentInput): Promise<Payment> {
  await mustGet(db, employeeId);
  const r = await db
    .prepare('INSERT INTO employee_payments (employee_id, day, amount, kind, note) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id, day, amount, kind, note')
    .bind(employeeId, v.day, v.amount, v.kind, v.note)
    .first<Payment>();
  if (!r) throw new AdminError(500, 'Le paiement n’a pas pu être enregistré.');
  return r;
}

export async function deletePayment(db: Db, employeeId: number, paymentId: number): Promise<void> {
  const r = await db.prepare('DELETE FROM employee_payments WHERE id = ?1 AND employee_id = ?2').bind(paymentId, employeeId).run();
  if (!((r as { meta?: { changes?: number } }).meta?.changes ?? 0)) throw new AdminError(404, 'Ce paiement n’existe plus.');
}

export { dayPay };
