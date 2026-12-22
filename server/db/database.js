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

const databaseProvider = process.env.DB_PROVIDER
  || (process.env.TURSO_DATABASE_URL ? 'turso' : 'local');
if (!['local', 'turso'].includes(databaseProvider)) {
  throw new Error(`Unsupported DB_PROVIDER: ${databaseProvider}`);
}

let url;
if (databaseProvider === 'turso') {
  if (!process.env.TURSO_DATABASE_URL) {
    throw new Error('TURSO_DATABASE_URL is required when DB_PROVIDER=turso');
  }
  url = process.env.TURSO_DATABASE_URL;
} else {
  const defaultDbPath = path.resolve(__dirname, '..', '..', 'local-data', 'gym-manager.db');
  const dbPath = process.env.DB_PATH
    ? path.resolve(__dirname, '..', process.env.DB_PATH)
    : defaultDbPath;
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
      basePrice    REAL NOT NULL DEFAULT 0,
      description  TEXT DEFAULT '',
      active       INTEGER DEFAULT 1,
      code         TEXT DEFAULT '',
      category     TEXT DEFAULT '',
      imageUrl     TEXT DEFAULT '',
      durationType TEXT NOT NULL DEFAULT 'days',
      durationValue INTEGER NOT NULL DEFAULT 30,
      discountType TEXT NOT NULL DEFAULT 'none',
      discountValue REAL NOT NULL DEFAULT 0,
      taxRate      REAL NOT NULL DEFAULT 0,
      taxInclusive INTEGER NOT NULL DEFAULT 1,
      benefits     TEXT NOT NULL DEFAULT '[]',
      maxMembers   INTEGER,
      allowRenewal INTEGER NOT NULL DEFAULT 1,
      allowAutoRenewal INTEGER NOT NULL DEFAULT 0,
      gracePeriodDays INTEGER NOT NULL DEFAULT 0,
      activationPolicy TEXT NOT NULL DEFAULT 'immediate',
      deletedAt    TEXT,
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
      baseAmount         REAL NOT NULL DEFAULT 0,
      discountAmount     REAL NOT NULL DEFAULT 0,
      taxAmount          REAL NOT NULL DEFAULT 0,
      finalAmount        REAL NOT NULL DEFAULT 0,
      paidAmount         REAL NOT NULL DEFAULT 0,
      paymentStatus      TEXT NOT NULL DEFAULT 'unpaid',
      subscriptionStatus TEXT NOT NULL DEFAULT 'active',
      pendingReason      TEXT NOT NULL DEFAULT '',
      taxRate            REAL NOT NULL DEFAULT 0,
      taxInclusive       INTEGER NOT NULL DEFAULT 1,
      activationPolicy   TEXT NOT NULL DEFAULT 'immediate',
      gracePeriodDays    INTEGER NOT NULL DEFAULT 0,
      planSnapshot       TEXT NOT NULL DEFAULT '{}',
      paymentId          TEXT DEFAULT '',
      createdAt          TEXT NOT NULL,
      updatedAt          TEXT NOT NULL,
      FOREIGN KEY (memberId) REFERENCES gym_members(id)
    )`,
    `CREATE TABLE IF NOT EXISTS gym_membership_payment_links (
      id             TEXT PRIMARY KEY,
      subscriptionId TEXT NOT NULL,
      paymentId      TEXT NOT NULL UNIQUE,
      createdAt      TEXT NOT NULL,
      FOREIGN KEY (subscriptionId) REFERENCES gym_member_subscriptions(id),
      FOREIGN KEY (paymentId) REFERENCES payments(id)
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

  const planColumnsResult = await db.execute('PRAGMA table_info(gym_plans)');
  const planColumns = new Set(planColumnsResult.rows.map(column => column.name));
  const planColumnMigrations = {
    code: "TEXT DEFAULT ''",
    imageUrl: "TEXT DEFAULT ''",
    basePrice: 'REAL NOT NULL DEFAULT 0',
    category: "TEXT DEFAULT ''",
    durationType: "TEXT NOT NULL DEFAULT 'days'",
    durationValue: 'INTEGER NOT NULL DEFAULT 30',
    discountType: "TEXT NOT NULL DEFAULT 'none'",
    discountValue: 'REAL NOT NULL DEFAULT 0',
    taxRate: 'REAL NOT NULL DEFAULT 0',
    taxInclusive: 'INTEGER NOT NULL DEFAULT 1',
    benefits: "TEXT NOT NULL DEFAULT '[]'",
    maxMembers: 'INTEGER',
    allowRenewal: 'INTEGER NOT NULL DEFAULT 1',
    allowAutoRenewal: 'INTEGER NOT NULL DEFAULT 0',
    gracePeriodDays: 'INTEGER NOT NULL DEFAULT 0',
    activationPolicy: "TEXT NOT NULL DEFAULT 'immediate'",
    deletedAt: 'TEXT',
  };
  for (const [column, definition] of Object.entries(planColumnMigrations)) {
    if (!planColumns.has(column)) {
      await db.execute(`ALTER TABLE gym_plans ADD COLUMN ${column} ${definition}`);
    }
  }
  await db.execute(`
    UPDATE gym_plans
    SET basePrice = price
    WHERE basePrice = 0 AND price > 0
  `);
  await db.execute(`
    UPDATE gym_plans
    SET durationType = 'days',
        durationValue = CASE WHEN durationDays > 0 THEN durationDays ELSE 30 END
    WHERE durationType = '' OR durationValue IS NULL OR durationValue <= 0
  `);
  const subscriptionColumnsResult = await db.execute('PRAGMA table_info(gym_member_subscriptions)');
  const subscriptionColumns = new Set(subscriptionColumnsResult.rows.map(column => column.name));
  const subscriptionColumnMigrations = {
    baseAmount: 'REAL NOT NULL DEFAULT 0',
    discountAmount: 'REAL NOT NULL DEFAULT 0',
    taxAmount: 'REAL NOT NULL DEFAULT 0',
    finalAmount: 'REAL NOT NULL DEFAULT 0',
    paidAmount: 'REAL NOT NULL DEFAULT 0',
    paymentStatus: "TEXT NOT NULL DEFAULT 'unpaid'",
    subscriptionStatus: "TEXT NOT NULL DEFAULT 'active'",
    pendingReason: "TEXT NOT NULL DEFAULT ''",
    taxRate: 'REAL NOT NULL DEFAULT 0',
    taxInclusive: 'INTEGER NOT NULL DEFAULT 1',
    activationPolicy: "TEXT NOT NULL DEFAULT 'immediate'",
    gracePeriodDays: 'INTEGER NOT NULL DEFAULT 0',
    planSnapshot: "TEXT NOT NULL DEFAULT '{}'",
    paymentId: "TEXT DEFAULT ''",
  };
  for (const [column, definition] of Object.entries(subscriptionColumnMigrations)) {
    if (!subscriptionColumns.has(column)) {
      await db.execute(`ALTER TABLE gym_member_subscriptions ADD COLUMN ${column} ${definition}`);
    }
  }
  await db.execute(`
    UPDATE gym_member_subscriptions
    SET baseAmount = CASE WHEN baseAmount = 0 AND amount > 0 THEN amount ELSE baseAmount END,
        discountAmount = CASE WHEN discountAmount = 0 AND discount > 0 THEN discount ELSE discountAmount END,
        finalAmount = CASE WHEN finalAmount = 0 AND amount > 0 THEN MAX(0, amount - discount) ELSE finalAmount END
    WHERE amount > 0 OR discount > 0
  `);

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
  await db.execute(`
    UPDATE gym_member_subscriptions
    SET baseAmount = amount,
        discountAmount = discount,
        finalAmount = MAX(0, amount - discount),
        planSnapshot = CASE WHEN planSnapshot = '{}' THEN json_object(
          'name', membershipPlanName, 'durationDays', MAX(1, CAST(julianday(endDate) - julianday(startDate) + 1 AS INTEGER)),
          'price', amount
        ) ELSE planSnapshot END
    WHERE baseAmount = 0 AND finalAmount = 0
  `);
  await db.execute(`
    UPDATE gym_member_subscriptions
    SET paidAmount = COALESCE((
          SELECT SUM(p.amount) FROM payments p
          WHERE p.customerId = gym_member_subscriptions.memberId
            AND p.createdAt = gym_member_subscriptions.createdAt
            AND p.description LIKE 'Membership renewal:%'
        ), 0),
        paymentStatus = CASE
          WHEN COALESCE((
            SELECT SUM(p.amount) FROM payments p
            WHERE p.customerId = gym_member_subscriptions.memberId
              AND p.createdAt = gym_member_subscriptions.createdAt
              AND p.description LIKE 'Membership renewal:%'
          ), 0) >= MAX(0, amount - discount) THEN 'paid'
          WHEN COALESCE((
            SELECT SUM(p.amount) FROM payments p
            WHERE p.customerId = gym_member_subscriptions.memberId
              AND p.createdAt = gym_member_subscriptions.createdAt
              AND p.description LIKE 'Membership renewal:%'
          ), 0) > 0 THEN 'partial'
          ELSE 'unpaid'
        END
    WHERE paidAmount = 0 AND paymentStatus = 'unpaid'
  `);
  await db.execute(`
    UPDATE gym_member_subscriptions
    SET subscriptionStatus = CASE
          WHEN LOWER(status) IN ('suspended', 'paused') THEN 'suspended'
          WHEN LOWER(status) = 'cancelled' THEN 'cancelled'
          WHEN DATE(endDate, '+' || COALESCE(gracePeriodDays, 0) || ' days') < DATE('now') THEN 'expired'
          WHEN startDate > DATE('now') THEN 'pending'
          WHEN pendingReason = 'manual' OR (LOWER(status) = 'pending' AND pendingReason = '') THEN 'pending'
          WHEN activationPolicy = 'paid_only' AND paymentStatus <> 'paid' THEN 'pending'
          ELSE 'active'
        END,
        pendingReason = CASE
          WHEN pendingReason <> '' THEN pendingReason
          WHEN startDate > DATE('now') THEN 'scheduled'
          WHEN activationPolicy = 'paid_only' AND paymentStatus <> 'paid' THEN 'payment'
          WHEN LOWER(status) = 'pending' THEN 'manual'
          ELSE ''
        END
  `);
  await db.execute(`
    UPDATE gym_plans SET basePrice = price WHERE basePrice = 0 AND price <> 0
  `);
  await db.execute('CREATE UNIQUE INDEX IF NOT EXISTS gym_plans_code_idx ON gym_plans(code COLLATE NOCASE) WHERE code <> \'\' AND deletedAt IS NULL');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_member_subscriptions_member_idx ON gym_member_subscriptions(memberId, startDate DESC)');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_member_subscriptions_expiry_idx ON gym_member_subscriptions(subscriptionStatus, endDate)');
  await db.execute('CREATE INDEX IF NOT EXISTS gym_membership_payment_links_subscription_idx ON gym_membership_payment_links(subscriptionId, createdAt DESC)');
  await db.execute(`
    INSERT OR IGNORE INTO gym_membership_payment_links (id, subscriptionId, paymentId, createdAt)
    SELECT lower(hex(randomblob(16))), s.id, p.id, p.createdAt
    FROM gym_member_subscriptions s JOIN payments p
      ON p.customerId = s.memberId AND p.createdAt = s.createdAt
      AND p.description LIKE 'Membership renewal:%'
  `);
  await db.execute(`
    UPDATE gym_member_subscriptions
    SET subscriptionStatus = 'expired', status = 'expired'
    WHERE subscriptionStatus = 'active'
      AND id NOT IN (
        SELECT MAX(id) FROM gym_member_subscriptions
        WHERE subscriptionStatus = 'active' GROUP BY memberId
      )
  `);
  await db.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS gym_member_subscriptions_one_active_idx
    ON gym_member_subscriptions(memberId)
    WHERE subscriptionStatus = 'active'
  `);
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
