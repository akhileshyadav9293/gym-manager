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
      id               TEXT PRIMARY KEY,
      memberId         TEXT NOT NULL,
      date             TEXT NOT NULL,
      checkIn          TEXT NOT NULL,
      checkOut         TEXT,
      durationMinutes  INTEGER,
      attendanceMethod TEXT NOT NULL DEFAULT 'manual',
      status           TEXT NOT NULL DEFAULT 'checked_in',
      createdAt        TEXT NOT NULL,
      updatedAt        TEXT NOT NULL,
      FOREIGN KEY (memberId) REFERENCES gym_members(id)
    )`,
    `CREATE TABLE IF NOT EXISTS gym_member_subscriptions (
      id                 TEXT PRIMARY KEY,
      memberId           TEXT NOT NULL,
      membershipPlanId   TEXT DEFAULT '',
      membershipPlanName TEXT DEFAULT '',
      startDate          TEXT NOT NULL,
      endDate            TEXT NOT NULL,
      amount             REAL DEFAULT 0,
      discount           REAL DEFAULT 0,
      status             TEXT DEFAULT 'active',
      createdAt          TEXT NOT NULL,
      updatedAt          TEXT NOT NULL,
      FOREIGN KEY (memberId) REFERENCES gym_members(id)
    )`,
    `CREATE TABLE IF NOT EXISTS gym_member_audit (
      id        TEXT PRIMARY KEY,
      memberId  TEXT NOT NULL,
      action    TEXT NOT NULL,
      changes   TEXT DEFAULT '{}',
      createdAt TEXT NOT NULL,
      FOREIGN KEY (memberId) REFERENCES gym_members(id)
    )`,

    // Seed default settings
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('app_pin', '')`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('app_username', '')`,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('fast2sms_api_key', '')`,
    `CREATE INDEX IF NOT EXISTS gym_members_status_idx ON gym_members(status)`,
  ];

  for (const sql of statements) {
    await db.execute(sql);
  }

  const attendanceColumnsResult = await db.execute('PRAGMA table_info(gym_attendance)');
  const attendanceColumns = new Set(attendanceColumnsResult.rows.map(column => column.name));
  const attendanceSchemaResult = await db.execute(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'gym_attendance'",
  );
  const attendanceSchema = String(attendanceSchemaResult.rows[0]?.sql || '');
  const hasLegacyUniqueConstraint = /UNIQUE\s*\(\s*"?memberId"?\s*,\s*"?date"?\s*\)/i.test(attendanceSchema);
  const hasAttendanceColumns = [
    'durationMinutes',
    'attendanceMethod',
    'createdAt',
    'updatedAt',
  ].every(column => attendanceColumns.has(column));

  if (hasLegacyUniqueConstraint || !hasAttendanceColumns) {
    const checkoutExpression = attendanceColumns.has('checkOut')
      ? "NULLIF(checkOut, '')"
      : 'NULL';
    const checkinExpression = attendanceColumns.has('checkIn') ? 'checkIn' : 'checkInAt';
    const methodExpression = attendanceColumns.has('attendanceMethod')
      ? "COALESCE(NULLIF(attendanceMethod, ''), 'manual')"
      : "'manual'";
    const durationExpression = attendanceColumns.has('durationMinutes')
      ? 'durationMinutes'
      : `CASE WHEN ${checkoutExpression} IS NULL THEN NULL
          ELSE MAX(0, CAST((julianday(${checkoutExpression}) - julianday(${checkinExpression})) * 1440 AS INTEGER))
        END`;
    const createdExpression = attendanceColumns.has('createdAt') ? "COALESCE(NULLIF(createdAt, ''), checkIn)" : 'checkIn';
    const updatedExpression = attendanceColumns.has('updatedAt')
      ? `COALESCE(NULLIF(updatedAt, ''), ${checkoutExpression}, checkIn)`
      : `COALESCE(${checkoutExpression}, checkIn)`;
    await db.batch([
      { sql: 'DROP TABLE IF EXISTS gym_attendance_migrating' },
      {
        sql: `CREATE TABLE gym_attendance_migrating (
          id               TEXT PRIMARY KEY,
          memberId         TEXT NOT NULL,
          date             TEXT NOT NULL,
          checkIn          TEXT NOT NULL,
          checkOut         TEXT,
          durationMinutes  INTEGER,
          attendanceMethod TEXT NOT NULL DEFAULT 'manual',
          status           TEXT NOT NULL DEFAULT 'checked_in',
          createdAt        TEXT NOT NULL,
          updatedAt        TEXT NOT NULL,
          FOREIGN KEY (memberId) REFERENCES gym_members(id)
        )`,
      },
      {
        sql: `INSERT INTO gym_attendance_migrating
          (id, memberId, date, checkIn, checkOut, durationMinutes, attendanceMethod, status, createdAt, updatedAt)
          SELECT id, memberId, date, ${checkinExpression}, ${checkoutExpression}, ${durationExpression},
            ${methodExpression},
            CASE WHEN ${checkoutExpression} IS NULL THEN 'checked_in' ELSE 'checked_out' END,
            ${createdExpression}, ${updatedExpression}
          FROM gym_attendance`,
      },
      { sql: 'DROP TABLE gym_attendance' },
      { sql: 'ALTER TABLE gym_attendance_migrating RENAME TO gym_attendance' },
    ], 'write');
  }
  await db.execute(`
    UPDATE gym_attendance
    SET status = 'checked_out'
    WHERE status = 'checked_in' AND checkOut IS NULL
      AND EXISTS (
        SELECT 1 FROM gym_attendance AS newer
        WHERE newer.memberId = gym_attendance.memberId
          AND newer.status = 'checked_in' AND newer.checkOut IS NULL
          AND (newer.checkIn > gym_attendance.checkIn
            OR (newer.checkIn = gym_attendance.checkIn AND newer.id > gym_attendance.id))
      )
  `);
  await db.execute('CREATE INDEX IF NOT EXISTS gym_attendance_date_idx ON gym_attendance(date, checkIn DESC)');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_attendance_member_history_idx ON gym_attendance(memberId, date DESC, checkIn DESC)');
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS gym_attendance_one_active_idx
    ON gym_attendance(memberId)
    WHERE status = 'checked_in' AND checkOut IS NULL
  `);

  const memberColumns = await db.execute('PRAGMA table_info(gym_members)');
  const existingMemberColumns = new Set(memberColumns.rows.map(column => column.name));
  const memberColumnMigrations = {
    qrToken: "TEXT DEFAULT ''",
    memberCode: "TEXT DEFAULT ''",
    profilePhoto: "TEXT DEFAULT ''",
    gender: "TEXT DEFAULT ''",
    dateOfBirth: "TEXT DEFAULT ''",
    emergencyContactName: "TEXT DEFAULT ''",
    emergencyContactNumber: "TEXT DEFAULT ''",
    address: "TEXT DEFAULT ''",
    medicalNotes: "TEXT DEFAULT ''",
    internalRemarks: "TEXT DEFAULT ''",
    joiningDate: "TEXT DEFAULT ''",
    deletedAt: 'TEXT',
  };
  for (const [column, definition] of Object.entries(memberColumnMigrations)) {
    if (!existingMemberColumns.has(column)) {
      await db.execute(`ALTER TABLE gym_members ADD COLUMN ${column} ${definition}`);
    }
  }
  const membersWithoutQr = await db.execute("SELECT id FROM gym_members WHERE qrToken IS NULL OR qrToken = ''");
  for (const member of membersWithoutQr.rows) {
    await db.execute({
      sql: "UPDATE gym_members SET qrToken = ? WHERE id = ?",
      args: [randomUUID(), member.id],
    });
  }
  const membersWithoutCode = await db.execute("SELECT id FROM gym_members WHERE memberCode IS NULL OR memberCode = ''");
  for (const member of membersWithoutCode.rows) {
    await db.execute({
      sql: 'UPDATE gym_members SET memberCode = ? WHERE id = ?',
      args: [`GYM-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`, member.id],
    });
  }
  await db.execute(`
    UPDATE gym_members
    SET emergencyContactNumber = emergencyContact
    WHERE emergencyContactNumber = '' AND emergencyContact <> ''
  `);
  await db.execute(`
    UPDATE gym_members
    SET joiningDate = substr(createdAt, 1, 10)
    WHERE joiningDate = '' AND createdAt IS NOT NULL AND createdAt <> ''
  `);
  const migrationNow = new Date().toISOString();
  await db.execute({
    sql: `
    INSERT INTO gym_member_subscriptions
      (id, memberId, membershipPlanId, membershipPlanName, startDate, endDate, amount, discount, status, createdAt, updatedAt)
    SELECT lower(hex(randomblob(16))), m.id, m.membershipPlanId, COALESCE(p.name, ''),
      COALESCE(NULLIF(m.startDate, ''), substr(COALESCE(m.createdAt, ''), 1, 10)),
      m.endDate, COALESCE(p.price, 0), 0, m.status,
      COALESCE(NULLIF(m.createdAt, ''), ?), COALESCE(NULLIF(m.updatedAt, ''), ?)
    FROM gym_members m
    LEFT JOIN gym_plans p ON p.id = m.membershipPlanId
    WHERE (m.membershipPlanId <> '' OR m.startDate <> '' OR m.endDate <> '')
      AND NOT EXISTS (
        SELECT 1 FROM gym_member_subscriptions s WHERE s.memberId = m.id
      )
    `,
    args: [migrationNow, migrationNow],
  });
  await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS gym_members_code_idx ON gym_members(memberCode) WHERE memberCode <> \'\'');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_members_deleted_idx ON gym_members(deletedAt)');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_member_subscriptions_member_idx ON gym_member_subscriptions(memberId, startDate DESC)');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_member_audit_member_idx ON gym_member_audit(memberId, createdAt DESC)');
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
