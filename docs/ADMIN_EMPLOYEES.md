# Admin › Employés (pointage and pay)

For the director: who worked which day, and how much is owed to each person.
Free: everything is stored in the same Cloudflare D1 database as the rest of
the site (tables `employees`, `employee_days`, `employee_payments`, created by
`migrations/0010_employees.sql`, applied automatically by the deploy). A full
year for 10 people is about 3 650 day rows — far below the D1 free limits
(500 MB per database, 100 000 rows written per day).

## Pages

| Page | What it does |
| --- | --- |
| `/admin/employees` | List of the people with, for the chosen month: days worked, pay earned, money given, and what is **left to pay since the start**. Add / edit / delete a person. Arrows to change month. |
| `/admin/employees/pointage` | The day's attendance (opens on today, Morocco time). For each active person: **Journée**, **½ journée** or **Absent**, and a note (chantier). « Tout le monde présent » fills everyone with a full day; « Effacer » removes a day entered by mistake. Nothing is saved until **Enregistrer le pointage**. Arrows to go back to earlier days (not to the future). |
| `/admin/employees/<id>` | One person's month: calendar (J / ½ / A, touch a day to correct it), totals, the detail day by day, **Avances et paie** (add or delete), and a **WhatsApp recap** to the employee's phone (days, pay, already received, left). |

## How the pay is computed

- Each person has a **salaire d’une journée** (DH). When a day is recorded,
  that amount is **copied into the day**. So a raise only counts for the days
  recorded afterwards; past days keep the pay they were recorded with.
  (Correcting an existing day — e.g. full → half — keeps its recorded pay.)
- Full day = the daily pay; half day = half of it (rounded to the centime);
  absent = 0. A day not recorded counts nothing.
- **Avance** (money given during the month) and **Paie** (settlement) are both
  "money given". **Left to pay = pay earned − money given.** A negative value is
  shown as « Payé en avance ».
- The month view shows that month only; « Depuis le début » adds up every month.

## Deactivate or delete

- A person who no longer works for the company: **Modifier** → untick
  « Travaille actuellement chez nous ». The history stays; the person no longer
  appears in the daily pointage (except on days where they were recorded).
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
