# Accounts backend

The Accounts API stores employees in the `AccountsEmployee` MongoDB collection and uses a separate employee session token format from Sales and Inventory. Employee management requires the authenticated CRM Admin session.

## Configuration

Copy `.env.example` to `.env` and set:

- `ACCOUNTS_MONGO_URI` to the Accounts database URI. `MONGO_URI` is accepted as a fallback.
- `ACCOUNTS_AUTH_SECRET` to a unique random value of at least 32 characters.
- `CRM_ADMIN_SESSION_URL` if the Sales API's `/api/auth/admin-session` endpoint is not at its default local URL.
- `PORT` if the default local Accounts API port (`5002`) is unavailable.

Do not commit `.env`.

## Run and test

From the repository root, `npm run accounts:dev` starts this API and the standalone Accounts frontend. The combined CRM `npm run dev` also starts this API; its Accounts page is served by the combined Inventory frontend.

Run API tests with `npm --prefix Accounts\\Backend test`.

The API exposes `POST /api/accounts/auth/login`, `GET /api/accounts/auth/session`, and CRM-Admin-only employee list/create/update/deactivate routes under `/api/accounts/employees`.
