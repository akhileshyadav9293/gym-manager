/**
 * database.js — Local or Turso SQLite setup using @libsql/client
 *
 * Uses Turso when TURSO_DATABASE_URL is set; otherwise reads DB_PATH.
 *
 * Exports:
 *   db       — libSQL client instance
 *   initDB() — creates all tables (call once at server start)
 */

const { createClient } = require('@libsql/client');
const { randomUUID } = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let url = process.env.TURSO_DATABASE_URL;
if (!url) {
  const dbPath = path.resolve(__dirname, '..', process.env.DB_PATH || 'data/rasoi.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  url = pathToFileURL(dbPath).href;
}

const db = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

// ─── Create Tables ────────────────────────────────────────────────────────────
async function initDB() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS customers (
      id               TEXT PRIMARY KEY,
      name             TEXT NOT NULL DEFAULT '',
      phone            TEXT DEFAULT '',
      address          TEXT DEFAULT '',
      plan             TEXT DEFAULT 'both',
      serviceType      TEXT DEFAULT 'monthly',
      tiffinRate       REAL DEFAULT 0,
      monthlyAmount    REAL DEFAULT 0,
      monthlyPrice     REAL DEFAULT 0,
      discount         REAL DEFAULT 0,
      advance          REAL DEFAULT 0,
      skippedDays      INTEGER DEFAULT 0,
      adjustmentAmount REAL DEFAULT 0,
      status           TEXT DEFAULT 'active',
      createdAt        TEXT,
      updatedAt        TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS deliveries (
      date       TEXT NOT NULL,
      customerId TEXT NOT NULL,
      lunch      INTEGER DEFAULT 0,
      dinner     INTEGER DEFAULT 0,
      PRIMARY KEY (date, customerId)
    )`,

    `CREATE TABLE IF NOT EXISTS expenses (
      id          TEXT PRIMARY KEY,
      amount      REAL DEFAULT 0,
      category    TEXT DEFAULT 'other',
      description TEXT DEFAULT '',
      date        TEXT,
      createdAt   TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS payments (
      id          TEXT PRIMARY KEY,
      customerId  TEXT DEFAULT '',
      amount      REAL DEFAULT 0,
      date        TEXT,
      description TEXT DEFAULT '',
      createdAt   TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT DEFAULT ''
    )`,

    `CREATE TABLE IF NOT EXISTS gym_members (
      id                 TEXT PRIMARY KEY,
      name               TEXT NOT NULL,
      phone              TEXT DEFAULT '',
      email              TEXT DEFAULT '',
      membershipPlanId   TEXT DEFAULT '',
      startDate          TEXT DEFAULT '',
      endDate            TEXT DEFAULT '',
      status             TEXT DEFAULT 'active',
      trainerId          TEXT DEFAULT '',
      emergencyContact   TEXT DEFAULT '',
      notes              TEXT DEFAULT '',
      qrToken            TEXT DEFAULT '',
      createdAt          TEXT,
      updatedAt          TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS gym_plans (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      durationDays INTEGER DEFAULT 30,
      price        REAL DEFAULT 0,
      description  TEXT DEFAULT '',
      active       INTEGER DEFAULT 1,
      createdAt    TEXT,
      updatedAt    TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS gym_trainers (
      id             TEXT PRIMARY KEY,
      name           TEXT NOT NULL,
      phone          TEXT DEFAULT '',
      email          TEXT DEFAULT '',
      specialization TEXT DEFAULT '',
      status         TEXT DEFAULT 'active',
      notes          TEXT DEFAULT '',
      createdAt      TEXT,
      updatedAt      TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS gym_classes (
      id        TEXT PRIMARY KEY,
      name      TEXT NOT NULL,
      trainerId TEXT DEFAULT '',
      schedule  TEXT DEFAULT '',
      capacity  INTEGER DEFAULT 0,
      room      TEXT DEFAULT '',
      status    TEXT DEFAULT 'active',
      createdAt TEXT,
      updatedAt TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS gym_equipment (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      category     TEXT DEFAULT 'other',
      quantity     INTEGER DEFAULT 1,
      condition    TEXT DEFAULT 'good',
      purchaseDate TEXT DEFAULT '',
      notes        TEXT DEFAULT '',
      createdAt    TEXT,
      updatedAt    TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS gym_attendance (
      id       TEXT PRIMARY KEY,
      memberId TEXT NOT NULL,
      date     TEXT NOT NULL,
      checkIn  TEXT NOT NULL,
      checkOut TEXT DEFAULT '',
      status   TEXT DEFAULT 'present',
      UNIQUE(memberId, date)
    )`,

    // Seed default settings
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('app_pin', '')`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('app_username', '')`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('fast2sms_api_key', '')`,
    `CREATE INDEX IF NOT EXISTS gym_attendance_date_idx ON gym_attendance(date)`,
    `CREATE INDEX IF NOT EXISTS gym_members_status_idx ON gym_members(status)`,
  ];

  for (const sql of statements) {
    await db.execute(sql);
  }

  const memberColumns = await db.execute('PRAGMA table_info(gym_members)');
  if (!memberColumns.rows.some(column => column.name === 'qrToken')) {
    await db.execute("ALTER TABLE gym_members ADD COLUMN qrToken TEXT DEFAULT ''");
  }
  const membersWithoutQr = await db.execute("SELECT id FROM gym_members WHERE qrToken IS NULL OR qrToken = ''");
  for (const member of membersWithoutQr.rows) {
    await db.execute({
      sql: "UPDATE gym_members SET qrToken = ? WHERE id = ?",
      args: [randomUUID(), member.id],
    });
  }
  await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS gym_members_qr_token_idx ON gym_members(qrToken)');

  console.log('✅ Gym database initialized');
}

// Helper: convert libSQL Row → plain JS object
function toObj(row) {
  if (!row) return null;
  const obj = {};
  for (const key of Object.keys(row)) {
    obj[key] = row[key];
  }
  return obj;
}

function toArr(rows) {
  return rows.map(toObj);
}

module.exports = { db, initDB, toObj, toArr };
