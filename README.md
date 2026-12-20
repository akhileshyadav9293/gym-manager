# Gym Management System

## Run locally

1. Install the frontend dependencies from the project root with `npm install`.
2. In a second terminal, run `cd server`, then `npm install`, then `cd ..`.
3. In the first terminal, start the API with `npm run server`.
4. In another terminal at the project root, run `npm run dev` and open the URL Vite prints (usually `http://localhost:5173`).

The app manages members, membership plans, QR check-ins, trainers, group classes, equipment, payments, and expenses. A member's QR card is available from the Members page; staff scan it on the Attendance page. Camera access requires localhost or HTTPS.

## Gym dashboard

The dashboard loads its statistics from `GET /api/gym/dashboard?date=YYYY-MM-DD`. The endpoint calculates member status, check-ins, trainer and class counts, equipment alerts, recent visits, and month-to-date collections and expenses from the existing database tables. The response includes the net balance and up to five recent visits with member IDs and attendance status.

## Gym members

The Members page supports server-side search, status/plan/date filters, pagination, registration, profile editing, member history, status changes, archiving, and membership renewal. Renewals preserve prior membership records and atomically create the related payment in the existing payments table. Membership status is calculated by the API using the membership dates; suspended, pending, expired, and archived members cannot check in.

The member API is mounted under `/api/gym/members`:

- `GET /` lists members; supplying `page` enables the paginated `{ items, total, page, pageSize, totalPages }` response. Search and filters can be combined.
- `GET /stats` returns membership counts.
- `POST /` creates a member and initial membership.
- `GET /:id` returns profile, membership, payment, attendance, and audit history.
- `PATCH /:id` updates profile/contact fields without changing membership history.
- `PATCH /:id/status` activates, suspends, or marks a member pending.
- `DELETE /:id` archives a member without deleting history.
- `GET /:id/memberships`, `GET /:id/payments`, and `GET /:id/attendance` return the related histories.
- `POST /:id/renew` creates a membership history entry and a payment record.

Run the isolated member API workflow test with `npm run test:members`.

This repository uses a shared-PIN, single-organization Express/SQLite architecture. It does not provide JWT authentication, organization isolation, RBAC, Swagger, or authorized discount controls; this module does not claim or implement those SaaS security features. Member profile images currently accept secure HTTPS image URLs, not uploaded files.

The backend reads `server/.env`. Without Turso credentials, it uses the local SQLite database configured by `DB_PATH` and creates it automatically. To use Turso, set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `server/.env`.

## Production

Run `npm run build` and then `npm start`. The backend serves the generated frontend from `dist`.
