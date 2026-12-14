import { describe, expect, it } from 'vitest';
import { dayPay, monthRange, parseDaysInput, parseEmployeeInput, parsePaymentInput, paySummary, shiftDay, shiftMonth, todayMorocco } from '@/lib/employees/employee';
import { describeAdminAction } from '@/lib/server/admin-log';
import { addPayment, createEmployee, dayBoard, deleteEmployee, deletePayment, employeeMonth, listEmployees, setDays, updateEmployee } from '@/lib/server/employees';
import { testDb } from './helpers/d1-sqlite';

const person = (over: Record<string, unknown> = {}) => {
  const p = parseEmployeeInput({ name: 'Youssef', role: 'Technicien', phone: '06 00 00 00 00', dailyRate: '250', ...over });
  if (!p.ok) throw new Error(JSON.stringify(p.errors));
  return p.value;
};

describe('employee input', () => {
  it('reads a card, the daily pay in centimes', () => {
    expect(person({ dailyRate: '250,50' })).toEqual({ name: 'Youssef', role: 'Technicien', phone: '06 00 00 00 00', dailyRate: 25050, active: true, notes: '' });
    expect(person({ dailyRate: '' }).dailyRate).toBe(0);
    expect(person({ active: false }).active).toBe(false);
  });
  it('refuses a card without a name or with a wrong amount', () => {
    const r = parseEmployeeInput({ name: ' ', dailyRate: 'abc' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['dailyRate', 'name']);
    expect(parseEmployeeInput({ name: 'A', dailyRate: '-5' }).ok).toBe(false);
    expect(parseEmployeeInput({ name: 'A', dailyRate: '200000' }).ok).toBe(false);
  });
  it('reads a day and refuses bad entries', () => {
    expect(parseDaysInput({ day: '2026-12-01', entries: [{ employeeId: 1, status: 'half', note: ' Atlas ' }, { employeeId: 2, status: null }] })).toEqual({
      ok: true,
      value: { day: '2026-12-01', entries: [{ employeeId: 1, status: 'half', note: 'Atlas' }, { employeeId: 2, status: null, note: '' }] },
    });
    expect(parseDaysInput({ day: '2026-02-30', entries: [{ employeeId: 1, status: 'full' }] }).ok).toBe(false);
    expect(parseDaysInput({ day: '2026-12-01', entries: [{ employeeId: 1, status: 'overtime' }] }).ok).toBe(false);
    expect(parseDaysInput({ day: '2026-12-01', entries: [] }).ok).toBe(false);
    expect(parseDaysInput({ day: '2026-12-01', entries: [{ employeeId: -1, status: 'full' }] }).ok).toBe(false);
  });
  it('reads a payment', () => {
    expect(parsePaymentInput({ day: '2026-12-05', amount: '500', kind: 'advance', note: '' })).toEqual({ ok: true, value: { day: '2026-12-05', amount: 50000, kind: 'advance', note: '' } });
    expect(parsePaymentInput({ day: '2026-12-05', amount: '0', kind: 'pay' }).ok).toBe(false);
    expect(parsePaymentInput({ day: '2026-12-05', amount: '10', kind: 'bonus' }).ok).toBe(false);
  });
});

describe('pay arithmetic', () => {
  it('full day = daily pay, half = half rounded, absent = 0', () => {
    expect(dayPay('full', 25000)).toBe(25000);
    expect(dayPay('half', 25001)).toBe(12501);
    expect(dayPay('absent', 25000)).toBe(0);
  });
  it('sums days and money given', () => {
    const s = paySummary(
      [
        { status: 'full', rate: 25000 },
        { status: 'full', rate: 30000 },
        { status: 'half', rate: 25000 },
        { status: 'absent', rate: 25000 },
      ],
      [{ amount: 20000 }],
    );
    expect(s).toEqual({ days: 2.5, full: 2, half: 1, absent: 1, earned: 67500, paid: 20000, owed: 47500 });
  });
  it('dates: months, days, Morocco today', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')?.to).toBe('2028-02-29');
    expect(monthRange('2026-13')).toBeNull();
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(todayMorocco(new Date('2026-07-14T23:30:00Z'))).toBe('2026-07-15');
  });
});

describe('employees in the database', () => {
  it('records days, keeps the old pay on old days, and computes what is owed', async () => {
    const { d1 } = testDb();
    const a = await createEmployee(d1, person());
    const b = await createEmployee(d1, person({ name: 'Karim', dailyRate: '200' }));
    await setDays(d1, '2026-12-01', [
      { employeeId: a.id, status: 'full', note: 'Atlas' },
      { employeeId: b.id, status: 'half', note: '' },
    ]);
    await setDays(d1, '2026-11-30', [{ employeeId: a.id, status: 'full', note: '' }]);
    // A raise: new days use it, the 1st keeps 250.
    await updateEmployee(d1, a.id, person({ dailyRate: '300' }));
    await setDays(d1, '2026-12-02', [{ employeeId: a.id, status: 'full', note: '' }]);
    await setDays(d1, '2026-12-01', [{ employeeId: a.id, status: 'full', note: 'Atlas (fin)' }]);
    await addPayment(d1, a.id, { day: '2026-12-03', amount: 10000, kind: 'advance', note: '' });

    const list = await listEmployees(d1, '2026-12');
    const ra = list.find((r) => r.id === a.id)!;
    expect(ra.month).toMatchObject({ days: 2, earned: 55000, paid: 10000, owed: 45000 });
    expect(ra.owedTotal).toBe(25000 + 55000 - 10000);
    const rb = list.find((r) => r.id === b.id)!;
    expect(rb.month).toMatchObject({ days: 0.5, half: 1, earned: 10000 });

    const m = await employeeMonth(d1, a.id, '2026-12');
    expect(m.days.map((d) => [d.day, d.rate, d.note])).toEqual([
      ['2026-12-01', 25000, 'Atlas (fin)'],
      ['2026-12-02', 30000, ''],
    ]);
    expect(m.summary.owed).toBe(45000);

    // Clearing a day removes it.
    await setDays(d1, '2026-12-02', [{ employeeId: a.id, status: null, note: '' }]);
    expect((await employeeMonth(d1, a.id, '2026-12')).days).toHaveLength(1);
  });

  it('half-day pay in SQL matches dayPay() for odd amounts', async () => {
    const { d1 } = testDb();
    const a = await createEmployee(d1, person({ dailyRate: '250,01' }));
    await setDays(d1, '2026-12-01', [{ employeeId: a.id, status: 'half', note: '' }]);
    const [row] = await listEmployees(d1, '2026-12');
    expect(row!.owedTotal).toBe(dayPay('half', 25001));
    expect(row!.month.earned).toBe(dayPay('half', 25001));
  });

  it('day board shows active people, and inactive people only if recorded that day', async () => {
    const { d1 } = testDb();
    const a = await createEmployee(d1, person());
    const gone = await createEmployee(d1, person({ name: 'Ancien', active: false }));
    expect((await dayBoard(d1, '2026-12-01')).map((r) => r.employee.id)).toEqual([a.id]);
    await setDays(d1, '2026-12-01', [{ employeeId: gone.id, status: 'full', note: '' }]);
    expect((await dayBoard(d1, '2026-12-01')).map((r) => [r.employee.name, r.status])).toEqual([
      ['Ancien', 'full'],
      ['Youssef', null],
    ]);
  });

  it('refuses unknown people and deletes everything of a person', async () => {
    const { d1, raw } = testDb();
    const a = await createEmployee(d1, person());
    await expect(setDays(d1, '2026-12-01', [{ employeeId: 999, status: 'full', note: '' }])).rejects.toMatchObject({ status: 404 });
    await expect(addPayment(d1, 999, { day: '2026-12-01', amount: 100, kind: 'pay', note: '' })).rejects.toMatchObject({ status: 404 });
    await setDays(d1, '2026-12-01', [{ employeeId: a.id, status: 'full', note: '' }]);
    const p = await addPayment(d1, a.id, { day: '2026-12-01', amount: 100, kind: 'pay', note: '' });
    await expect(deletePayment(d1, a.id + 1, p.id)).rejects.toMatchObject({ status: 404 });
    await deletePayment(d1, a.id, p.id);
    await addPayment(d1, a.id, { day: '2026-12-01', amount: 100, kind: 'pay', note: '' });
    await deleteEmployee(d1, a.id);
    const count = (t: string) => (raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    expect([count('employees'), count('employee_days'), count('employee_payments')]).toEqual([0, 0, 0]);
    await expect(deleteEmployee(d1, a.id)).rejects.toMatchObject({ status: 404 });
  });

  it('refuses a bad month', async () => {
    const { d1 } = testDb();
    await expect(listEmployees(d1, '2026-13')).rejects.toMatchObject({ status: 400 });
  });

  it('labels every change in the admin log', () => {
    expect(describeAdminAction('POST', '/api/admin/employees')).toBe('Employé ajouté');
    expect(describeAdminAction('PUT', '/api/admin/employees/3')).toBe('Employé modifié (n° 3)');
    expect(describeAdminAction('DELETE', '/api/admin/employees/3')).toBe('Employé supprimé (n° 3)');
    expect(describeAdminAction('PUT', '/api/admin/employees/days')).toBe('Pointage des employés enregistré');
    expect(describeAdminAction('POST', '/api/admin/employees/3/payments')).toBe('Avance ou paie enregistrée (n° 3)');
    expect(describeAdminAction('DELETE', '/api/admin/employees/3/payments/9')).toBe('Avance ou paie supprimée (n° 3)');
  });
});
