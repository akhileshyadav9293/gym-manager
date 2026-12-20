# Gym Management System

## Run locally

1. Install the frontend dependencies from the project root with `npm install`.
2. In a second terminal, run `cd server`, then `npm install`, then `cd ..`.
3. In the first terminal, start the API with `npm run server`.
4. In another terminal at the project root, run `npm run dev` and open the URL Vite prints (usually `http://localhost:5173`).

The app manages members, membership plans, QR check-ins, trainers, group classes, equipment, payments, and expenses. A member's QR card is available from the Members page; staff scan it on the Attendance page. Camera access requires localhost or HTTPS.

The backend reads `server/.env`. Without Turso credentials, it uses the local SQLite database configured by `DB_PATH` and creates it automatically. To use Turso, set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `server/.env`.

## Production

Run `npm run build` and then `npm start`. The backend serves the generated frontend from `dist`.
