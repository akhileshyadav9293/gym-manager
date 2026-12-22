# FitGM

FitGM is a gym membership and operations manager for members, plans, attendance, trainers, classes, equipment, payments, and expenses.

## Run locally

1. Install frontend dependencies with `npm install`.
2. Install backend dependencies with `cd server`, `npm install`, then return to the project root.
3. Run `npm run dev` or `npm run dev:frontend` to start/reuse the local API and Vite frontend, then open the Vite URL. If the API already running contains older server code, the dev runner will ask you to stop it and start `npm run dev` again.
   Use `npm run server` for an API-only process, or `npm run dev:frontend-only` only when the API is already running separately.

## Local data

The backend uses JSON files under `local-data/`; it does not initialize or query a SQL database. Gym records and settings are persisted in `local-data/gym-management.json`. Set `LOCAL_DATA_DIR` in `server/.env` to move this folder. Keep this folder backed up; the files are excluded from Git.

Existing SQLite records were exported to `local-data/archive/legacy-sqlite-export.json`. Gym records and settings were copied into the active JSON file. The old database file is retained as a backup and is not used by the app.

## Gym features

- Member profiles, membership plans, renewals, payment history, and audit history.
- Manual and QR attendance, history, reports, and CSV export.
- Trainers, group classes, and equipment tracking.
- Date-filtered dashboard analytics for revenue, attendance, memberships, renewals, transactions, and activity.
- Membership payments, expenses, and reports.
- Staff accounts with role-based access, attendance, leave, shifts, and payroll.
- Admin-managed role demo accounts for Trainer, Manager, Accountant, and Front Desk.
- Admin PIN and optional SMS settings.

## Accounts and roles

On first launch, create the Owner/Admin account with a username and 4-digit PIN. Owner/Admin users can add staff accounts under Staff Management; each account needs a unique username, 4-digit PIN, Indian mobile number, and email address. New Trainer staff accounts automatically receive a linked trainer profile. Staff sign in with their account username and PIN, and their role is displayed in the profile menu. A staff profile with no sign-in credentials can be enabled by editing it and assigning a username, PIN, mobile number, and email.

Owner/Admin users can use **Replace role demo accounts** in Staff Management to create sample Trainer, Manager, Accountant, and Front Desk accounts. The action replaces only accounts created by that demo feature and preserves real staff and gym records. Generated PINs are shown to the Admin once and stored only as hashes. Admins can permanently delete staff accounts of any role; deletion also removes their attendance, leave, shift, and payroll records.

When a staff account is added with a PIN, FitGM sends the username and 4-digit PIN by SMS and email. SMS delivery uses the configured Fast2SMS integration. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASSWORD` in `server/.env` for email delivery; `SMTP_FROM` is optional (defaults to `SMTP_USER`) and `SMTP_SECURE` is optional (defaults to secure for port 465). If either delivery channel fails, the page reports the result separately and allows retrying the failed channel.

Role permissions are checked in both the frontend and API. Trainers can view assigned members and their attendance, look up membership plans, manage diet plans they create, view their assigned group classes, track their own staff attendance, and send SMS messages only to their assigned members. Shared diet plans remain read-only for Trainers. SMS delivery uses the configured Fast2SMS key; non-English characters are sent using the gateway's Unicode mode. Front Desk users handle member and billing workflows with read-only trainer lookup; Managers handle daily operations; Accountants have finance and payroll access. Sessions expire after 12 hours or when the local API restarts.

The frontend uses relative `/api` requests. Vercel forwards them to the Render service declared in `render.yaml`; the Express backend also serves the built frontend when deployed directly. Check `GET /api/health` to verify that the backend is running. Redeploy both frontend and backend after deployment-related changes.

## Build and test

- `npm run test:members`
- `npm run lint`
- `npm run build`
