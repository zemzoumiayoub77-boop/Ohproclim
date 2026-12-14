# Admin › Employés (pointage and pay)

For the director: who worked which day, and how much is owed to each person.
Free: everything is stored in the same Cloudflare D1 database as the rest of
the site (tables `employees`, `employee_days`, `employee_payments`, created by
`migrations/0010_employees.sql` and `0011_employees_auto_days.sql`, applied
automatically by the deploy). A full
year for 10 people is about 3 650 day rows — far below the D1 free limits
(500 MB per database, 100 000 rows written per day).

## Automatic attendance

- **Monday to Saturday, every active person counts a full day (« Journée »)
  automatically.** Nothing to do on a normal day.
- **Sunday is the day off**: nobody is counted. If someone worked on a Sunday,
  mark it in the pointage.
- The admin only marks the **exceptions**: « Absent », « ½ journée », or
  « Effacer » (the day does not count at all).
- Counting starts on the **date of entry** given when the person is added
  (today by default; up to 400 days back to enter past days).
- How it works: there is no scheduled job. Each time an Employés page (or its
  API) is opened, the days missing since the last visit, up to today, are
  written as « Journée » (`fillDays()` in `src/lib/server/employees.ts`;
  `employees.filled_until` = last day written). A day already set by the admin
  is never overwritten, and a day written once is never written again (so a
  cleared day stays cleared). Inactive people are not counted; set back to
  active, they are counted again from that day.
- People already in the database when migration 0011 runs are counted
  automatically from that day on; their past days stay as entered.

## Pages

| Page | What it does |
| --- | --- |
| `/admin/employees` | List of the people with, for the chosen month: days worked, pay earned, money given, and what is **left to pay since the start**. Add / edit / delete a person. Arrows to change month. |
| `/admin/employees/pointage` | The day's attendance (opens on today, Morocco time). Everyone is already on **Journée** (Monday–Saturday); change only who was **Absent** or worked a **½ journée**, and add a note (chantier) if useful. On a Sunday a notice says it is the day off. « Effacer » removes the day. Nothing is saved until **Enregistrer**. Arrows to go back to earlier days (not to the future). |
| `/admin/employees/<id>` | One person's month: calendar (J / ½ / A, touch a day to correct it), totals, the detail day by day, **Avances et paie** (add or delete), and a **WhatsApp recap** to the employee's phone (days, pay, already received, left). |

## How the pay is computed

- Each person has a **salaire d’une journée** (DH). When a day is recorded,
  that amount is **copied into the day**. A raise counts from the next day:
  before saving it, the days up to today are written at the old pay.
  (Correcting an existing day — e.g. full → half — keeps its recorded pay.)
- Full day = the daily pay; half day = half of it (rounded to the centime);
  absent = 0. A day not recorded counts nothing.
- **Avance** (money given during the month) and **Paie** (settlement) are both
  "money given". **Left to pay = pay earned − money given.** A negative value is
  shown as « Payé en avance ».
- The month view shows that month only; « Depuis le début » adds up every month.

## Deactivate or delete

- A person who no longer works for the company: **Modifier** → untick
  « Travaille actuellement chez nous ». The history stays; the person is no
  longer counted automatically and no longer appears in the daily pointage
  (except on days where they were recorded).
- **Supprimer** deletes the person **with all their days and payments**
  (confirmation asked). Use it only for a card created by mistake or test data.

## Safety and backups

- The pages and the API (`/api/admin/employees…`) are behind Cloudflare Access
  like the rest of the admin; every change is written in the admin log
  (« Employé ajouté », « Pointage des employés enregistré », « Avance ou paie
  enregistrée », …).
- The three tables are in the weekly backup and the manual backup download
  (`src/lib/server/backup.ts`) and are restored by `scripts/restore-db.mjs`.
- No employee data is sent in push notifications.

## For a developer

- Pure rules (validation, pay, dates): `src/lib/employees/employee.ts`.
- Database: `src/lib/server/employees.ts` (amounts in centimes; the SQL
  half-day `(rate + 1) / 2` equals `Math.round(rate / 2)` in `dayPay()`).
- API: `src/pages/api/admin/employees/` — `index.ts` (GET ?month, POST),
  `days.ts` (GET ?day, PUT batch), `[id]/index.ts` (GET ?month, PUT, DELETE),
  `[id]/payments/index.ts` (POST), `[id]/payments/[pid].ts` (DELETE).
- Screens: `src/components/admin/EmployeesAdmin.tsx`, `EmployeesDay.tsx`,
  `EmployeeMonth.tsx`; pages in `src/pages/admin/employees/`.
- Tests: `tests/employees.test.ts` (unit + database), `e2e/employees.cjs`
  (`npm run test:e2e -- employees`).
