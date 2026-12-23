# Accounts

The finance part of the 3Vikram CRM: sale and purchase invoices, receipts, payments, credit notes, bank reconciliation, the ledger, and the reports built on them (P&L, Balance Sheet, GST).

It has two halves:

| Part | Where | What it is |
|---|---|---|
| Backend | `accounts/backend` | Express + TypeScript API on MongoDB, port **5002** |
| Frontend | `inventory/frontend/src/accounts` | React screens inside the Inventory app, served at **`/accounts`** |

The Inventory frontend forwards every `/api/accounts/*` request to the backend on port 5002 (`inventory/frontend/vite.config.ts` in development, `deploy/nginx-crm.conf` in production).

---

## Quick start

### 1. Start MongoDB as a replica set

Every posting runs in a database transaction, and MongoDB only allows transactions on a replica set. A single-node one is enough:

```bash
docker run -d --name crm-mongo -p 127.0.0.1:27017:27017 -v crm-mongo-data:/data/db mongo:8.0 --replSet rs0
docker exec crm-mongo mongosh --quiet --eval "rs.initiate()"
```

### 2. Configure the backend

```bash
cd accounts/backend
cp .env.example .env
npm install
```

Edit `.env`:

| Setting | Meaning |
|---|---|
| `PORT` | API port. Keep `5002`; the frontend proxy expects it. |
| `MONGO_URI` | Database, e.g. `mongodb://127.0.0.1:27017/crm_accounts?replicaSet=rs0` |
| `ACCOUNTS_AUTH_SECRET` | Signs login tokens (valid 8 hours). Required: the server won't start without it. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | The first administrator, created by `npm run seed` |
| `TEST_MONGO_URI` | Optional. Database for tests; its name must end in `_test` |

`.env` is git-ignored. Never commit it.

### 3. Load the starting data

```bash
npm run seed
```

This creates the two companies (3Vikram Technologies and SYNOV IT Services), financial years 2025-26 and 2026-27, the 21-account chart of accounts, and the first administrator. It is safe to run again.

### 4. Run it

From the project root, start everything (Inventory, Sales and Accounts):

```bash
npm run dev
```

Or just the Accounts API:

```bash
npm --prefix accounts/backend run dev
```

Open **http://localhost:3000/accounts/login** and sign in with the seed administrator.

---

## Backend commands

Run these inside `accounts/backend`:

| Command | Does |
|---|---|
| `npm run dev` | Start the API and restart it on every change |
| `npm start` | Start the API once |
| `npm run seed` | Create companies, financial years, chart of accounts and the first admin |
| `npm run user:create -- --email a@b.com --name "Jane Doe" --role accountant` | Add a user. Asks for the password, so it never lands in shell history |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run all tests (needs MongoDB, see [Tests](#tests)) |

---

## Users and roles

Each user has one role:

| Role | Can do |
|---|---|
| `administrator` | Everything, including locking periods and closing financial years |
| `accountant` | Create, post, cancel and reverse documents; manage the chart of accounts |
| `maker` | Create and edit drafts, mark payments cleared. Cannot post or cancel |
| `approver` | Approve vouchers when maker-checker is on |
| `auditor` | Read everything, including the activity log. Cannot change anything |
| `read_only_management` | Read everything, including the activity log |
| `migration_operator` | Create drafts while moving data in |

"Post" means the entry goes into the books. Only `administrator` and `accountant` can post, cancel or reverse.

---

## Screens

**Workspace**

| Screen | Path | Use it to |
|---|---|---|
| Dashboard | `/accounts` | See cash & bank, receivables, payables, profit, GST, aging charts and what needs attention. Every card is clickable |
| Sale Invoice | `/accounts/sale-invoice` | Make a new invoice: drop in the Excel file, check the preview, issue it |
| Sale Invoices | `/accounts/sale-invoices` | Find any issued invoice; view, print, record a receipt, raise a credit note or cancel it |
| Purchase Invoice | `/accounts/purchase-invoice` | Record vendor bills |
| Journal Register | `/accounts/journal-register` | Manual debit/credit entries (rent, salaries, adjustments) |
| Bank Payments | `/accounts/bank-payments` | Money paid out, optionally against a purchase invoice |
| Bank Reconciliation | `/accounts/bank-reconciliation` | Upload a bank statement (CSV/XLSX), auto-match it, mark items cleared |
| Receipts | `/accounts/receipts` | Money received, optionally against a sale invoice |
| Credit Notes | `/accounts/credit-notes` | Reduce what a customer owes (returns, discounts) |
| Ledger | `/accounts/ledger` | Every entry in one account with a running balance |
| P & L, Balance Sheet | `/accounts/profit-loss`, `/accounts/balance-sheet` | Financial statements |
| Reports, GST Summary | `/accounts/reports`, `/accounts/gst` | Charts; monthly output vs input GST with CSV export |

**Bulk Billing:** Bulk Invoices (`/accounts/bulk-invoice`) and Buyers (`/accounts/buyers`).

**Administration:** Chart of Accounts (`/accounts/chart-of-accounts`), Books & Periods (`/accounts/periods`) and Activity Log (`/accounts/activity`).

Handy everywhere:

- **Ctrl/Cmd + K** searches pages, invoices, payments, receipts, journal entries and buyers.
- List filters live in the page link, so a filtered view can be bookmarked or shared.
- In forms, **Ctrl/Cmd + Enter** saves a draft (it never posts) and **Esc** closes, asking first if there are unsaved changes.

---

## How the books work

- **Double entry.** Every document (sale invoice, purchase invoice, payment, receipt, credit note) creates a *voucher*: a set of debit and credit lines that must balance. Reports are built only from posted vouchers.
- **Posted entries never change.** To undo one, cancel the document or reverse the voucher. That posts an equal and opposite entry, and the original stays on record.
- **Exact money.** Amounts are stored as whole numbers of 1/10,000 rupee (`accounting/money.ts`), so totals never drift from rounding.
- **Automatic numbering.** Voucher numbers come from a counter per company, financial year and type (e.g. `JOURNAL-000012`). Document numbers (PI-, BP-, RC-, CN-) are suggested as the highest number used + 1, so they never repeat after a cancellation.
- **System accounts.** Posting code finds some accounts by name: Accounts Receivable, Accounts Payable, Sales Income, Input GST, Output GST, Other Income, Other Expenses, plus Cash and Main Bank. These are locked: they can't be renamed or deactivated.
- **Locks.** Nothing can be posted on or before a locked date (423) or into a closed financial year (422). Manage both in Books & Periods.
- **Audit trail.** Every change writes an activity-log entry that cannot be edited or deleted.
- **Outstanding on a sale invoice** = total − posted receipts − posted credit notes. A receipt or credit note can't exceed it. An invoice that has receipts or credit notes can't be cancelled until those are cancelled.

---

## API

Every route is under `/api/accounts` and needs `Authorization: Bearer <token>`, except login. Company routes start with `/companies/:companyId`.

| Area | Routes |
|---|---|
| Sign in | `POST /auth/login`, `GET /auth/me` |
| Companies & accounts | `GET /companies`, `GET` · `POST /companies/:id/ledgers`, `PUT …/ledgers/:id` |
| Sale invoices | `POST /invoices/compute`, `GET` · `POST /invoices`, `GET /invoices/:id`, `POST /invoices/:id/cancel`, `GET` · `PUT` · `DELETE /invoice-draft` |
| Purchase invoices | `GET` · `POST …/purchase-invoices`, `GET` · `PUT …/:id`, `POST …/:id/post`, `POST …/:id/cancel` |
| Bank payments | `GET` · `POST …/bank-payments`, `GET` · `PUT …/:id`, `POST …/:id/post`, `POST …/:id/cancel`, `PATCH …/:id/clearance` |
| Receipts | `GET` · `POST …/receipts`, `GET` · `PUT …/:id`, `POST …/:id/post`, `POST …/:id/cancel`, `PATCH …/:id/clearance` |
| Credit notes | `GET` · `POST …/credit-notes`, `GET` · `PUT …/:id`, `POST …/:id/post`, `POST …/:id/cancel` |
| Journal vouchers | `GET` · `POST …/vouchers`, `GET` · `PUT …/:id`, `POST …/:id/cancel`, `POST …/:id/post-direct`, `POST …/:id/reverse`; maker-checker steps `POST …/:id/submit`, `…/approve`, `…/post` |
| Bank reconciliation | `GET …/bank-reconciliation/book-items`, `POST …/bank-reconciliation/clear` |
| Reports | `GET …/reports/dashboard`, `trial-balance`, `ledger/:ledgerId`, `profit-loss`, `balance-sheet`, `gst-summary` |
| Periods | `GET …/periods`, `POST …/periods/lock`, `POST …/periods/reopen`, `POST …/financial-years/:id/close`, `POST …/financial-years/:id/reopen` |
| Activity log | `GET …/activity` |
| Buyers & sellers | `GET` · `POST /buyers`, `PUT` · `DELETE /buyers/:id`, `GET /entities` |

Errors come back as `{ "error": "message", "code": "CODE" }`. Status codes: 400 bad input, 401 not signed in, 403 role not allowed, 404 not found, 409 conflict (duplicate number, wrong state), 422 a business rule failed, 423 period locked.

---

## Code layout

```
accounts/backend/src
├── server.ts, app.ts        start-up, route mounting, error handling
├── models.ts                core MongoDB schemas (companies, ledgers, vouchers, invoices…)
├── seed.ts, seedData.ts     companies, financial years, chart of accounts
├── auth/                    login, tokens, passwords, roles
├── cli/createUser.ts        add a user from the command line
├── services/                invoice calculation, amount-in-words, tax helpers
├── shared/                  input schemas and calculations shared with the frontend
└── accounting/
    ├── service.ts           the only code that writes vouchers (posting, reversing, numbering, locks)
    ├── routes.ts            invoices, purchase invoices, payments, vouchers, reports
    ├── receipt*.ts, creditNote*.ts, bankReconciliation.ts, adminRoutes.ts, gstSummary.ts
    ├── reports.ts           trial balance, ledger, P&L, balance sheet, dashboard
    └── *.test.ts            tests

inventory/frontend/src/accounts
├── AccountsRoutes.tsx       routes and page layout
├── components/              sidebar (the nav list lives here), top bar, page-kit (tables, toolbars, modals), toasts
├── pages/                   one file per screen
└── lib/                     API calls (queries/), list filters, search, statement parser, bank matcher
```

The frontend imports the backend's `shared/` folder as `@accounts-shared`, so both sides compute totals the same way.

---

## Tests

Backend tests run against a real MongoDB replica set (transactions need one). They use `crm_accounts_test` by default and refuse any database whose name doesn't end in `_test`, because they wipe it between tests.

```bash
cd accounts/backend
npm test

# or against a different test database
TEST_MONGO_URI='mongodb://127.0.0.1:27017/my_accounts_test?replicaSet=rs0' npx vitest run
```

Frontend tests (pure helpers: filters, numbering, search, statement parsing, matching, GST):

```bash
cd inventory/frontend
npx vitest run src/accounts
```

---

## Deployment

- `ecosystem.config.js` (project root) runs the API under PM2 as `accounts-backend`.
- `deploy/nginx-crm.conf` sends `/api/accounts` to `127.0.0.1:5002`.
- `deploy/setup-ubuntu.sh` and `deploy/update.sh` set up and update the server. See `deploy/README.md`.

Production needs its own `accounts/backend/.env` with a strong `ACCOUNTS_AUTH_SECRET` and a replica-set `MONGO_URI`.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `Transaction numbers are only allowed on a replica set member` | MongoDB isn't a replica set. See [Quick start step 1](#1-start-mongodb-as-a-replica-set), and keep `?replicaSet=rs0` in `MONGO_URI` |
| Server exits with `Missing required ACCOUNTS_AUTH_SECRET` | Set it in `accounts/backend/.env` |
| Screens show "Could not load…" | Check the API is running on 5002: `curl http://localhost:5002/api/health` |
| `MAKER_CHECKER_REQUIRED` when posting | The company has maker-checker switched on; it is shown in Books & Periods |
| `PERIOD_LOCKED` / `FINANCIAL_YEAR_CLOSED` | The date is in a locked period or closed year. Reopen it in Books & Periods (administrator) |
| Tests refuse to run | The test database name must end in `_test` |

---

## Not done yet

- No approval screen for maker-checker. The API has the submit → approve → post steps, but the screens only do one-step posting, which is refused while maker-checker is switched on.
- No screen for opening balances. The backend supports opening vouchers.
- Credit notes can't be printed yet.
- The dashboard "Sales vs purchases" chart doesn't subtract credit notes.
- Bank statements with a single Amount column plus a Dr/Cr marker aren't supported; they need separate debit and credit columns.
- Users can only be added from the command line (`npm run user:create`).
