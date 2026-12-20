# Gym Management System

## Run locally

1. Install the frontend dependencies from the project root with `npm install`.
2. In a second terminal, run `cd server`, then `npm install`, then `cd ..`.
3. In the first terminal, start the API with `npm run server`.
4. In another terminal at the project root, run `npm run dev` and open the URL Vite prints (usually `http://localhost:5173`).

The app manages members, membership plans, QR check-ins, trainers, group classes, equipment, payments, and expenses. Generate a member QR card from the member profile and scan it on the Attendance page. Scanning toggles check-in/check-out after validating the member token and membership. Camera access requires localhost or HTTPS.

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

## Attendance management

The Attendance page uses server timestamps for manual and QR check-in/check-out. Checkout stores the visit duration; an active-visit unique index prevents concurrent duplicate check-ins. Attendance history supports date ranges, member/status/method filters, server-side pagination, sorting, reporting, and CSV export. QR tokens are random, revocable, not returned in member list/profile APIs, and QR operations are rate-limited per client IP.

The API is mounted at `/api/gym/attendance`:

- `GET /stats` and `GET /today` return database-backed daily statistics and paginated visits.
- `GET /history`, `GET /history/export`, and `GET /member/:memberId` provide filtered history, CSV export, and member history.
- `GET /reports` returns daily totals, averages, frequent and low-attendance members, recent inactivity, and peak hours.
- `POST /check-in` and `POST /check-out` record manual attendance.
- `POST /qr/generate` rotates a member QR token; `/qr/check-in`, `/qr/check-out`, and `/qr/scan` handle QR visits.

Attendance schema upgrades run additively during `initDB()`. Existing visit timestamps are preserved; older open records are normalized so only the most recent open visit per member remains active. Run `npm run test:members` for the isolated member and attendance API workflows.

## Membership plans and subscriptions

The Membership Plans page supports searchable, filtered, sortable, paginated plans; create/edit, duplicate, activate/deactivate, soft archive, configurable duration, pricing, discount, tax, capacity, renewal policy, activation policy, grace period, and structured benefits. Plan edits do not rewrite subscription snapshots. Member profiles support assignment, renewal, partial/full payment collection, and preserved subscription/payment history. Subscription payments are recorded in the existing `payments` table and linked to subscriptions; unpaid balances remain unpaid.

The plan API is mounted at `/api/gym/membership-plans`:

- `GET /` lists plans; filters include `search`, `status`, `durationType`, `sortBy`, `sortOrder`, `page`, and `pageSize`.
- `GET /stats` returns plan and active-subscriber counts.
- `GET /:id` returns plan pricing, benefits, assigned-member count, and subscription history.
- `POST /` creates a validated plan; `PATCH /:id` updates it.
- `POST /:id/duplicate` creates a new plan without copying subscription history.
- `PATCH /:id/status` activates or deactivates; `DELETE /:id` archives without deleting history.

Subscription routes include `GET|POST /api/gym/members/:memberId/memberships`, `POST /api/gym/members/:memberId/memberships/renew`, `GET /api/gym/memberships/:subscriptionId`, `PATCH /api/gym/memberships/:subscriptionId/status`, `POST /api/gym/memberships/:subscriptionId/payments`, `GET /api/gym/memberships/expiring`, and `GET /api/gym/memberships/reports`. Renewal defaults to the day after the currently covered period (including grace), rejects overlapping dates, and retains earlier subscriptions. Attendance and member/dashboard status calculations now consult subscription eligibility and activation/payment policy.

Membership schema upgrades run additively during `initDB()`. Legacy plan price/duration and subscription/payment records are retained; new subscription rows snapshot the purchased terms and use a payment-link table. `GET /memberships/expiring` supports reminder workflows, but this repository has no background job or email/WhatsApp notification scheduler, so automated reminders are not sent.

This repository uses a shared-PIN, single-organization Express/SQLite architecture. It does not provide JWT authentication, organization isolation, RBAC, or Swagger; these SaaS security and documentation features cannot be claimed here. The QR rate limiter is process-local and does not replace authenticated staff authorization. Member profile images currently accept secure HTTPS image URLs, not uploaded files.

The backend reads `server/.env`. Without Turso credentials, it uses the local SQLite database configured by `DB_PATH` and creates it automatically. To use Turso, set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `server/.env`.

## Production

Run `npm run build` and then `npm start`. The backend serves the generated frontend from `dist`.
