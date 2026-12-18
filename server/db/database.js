/**
 * database.js — Turso (cloud SQLite) setup using @libsql/client
 *
 * Reads TURSO_DATABASE_URL and TURSO_AUTH_TOKEN from environment.
 * For local dev, set these in server/.env
 *
 * Exports:
 *   db       — libSQL client instance
 *   initDB() — creates all tables (call once at server start)
 */

const { createClient } = require('@libsql/client');

if (!process.env.TURSO_DATABASE_URL) {
  console.error('❌ TURSO_DATABASE_URL is not set. Add it to server/.env');
  process.exit(1);
}

const db = createClient({
  url:       process.env.TURSO_DATABASE_URL,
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

    // Seed default settings
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('app_pin', '')`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('app_username', '')`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('fast2sms_api_key', '')`,
  ];

  for (const sql of statements) {
    await db.execute(sql);
  }

  console.log('✅ Turso DB initialized');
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
