/**
 * migrate-to-turso.js — One-time migration: local rasoi.db → Turso cloud
 *
 * Usage:
 *   node server/db/migrate-to-turso.js
 *
 * Requires:
 *   - TURSO_DATABASE_URL and TURSO_AUTH_TOKEN set in server/.env
 *   - server/data/rasoi.db to exist (local SQLite file)
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const BetterSQLite = require('better-sqlite3');
const { createClient } = require('@libsql/client');
const path = require('path');
const fs   = require('fs');

const LOCAL_DB = path.join(__dirname, '..', 'data', 'rasoi.db');

if (!fs.existsSync(LOCAL_DB)) {
  console.error('❌ Local rasoi.db not found at:', LOCAL_DB);
  process.exit(1);
}

if (!process.env.TURSO_DATABASE_URL) {
  console.error('❌ TURSO_DATABASE_URL not set in server/.env');
  process.exit(1);
}

const local  = new BetterSQLite(LOCAL_DB);
const turso  = createClient({
  url:       process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function migrate() {
  console.log('🚀 Starting migration: rasoi.db → Turso...\n');

  // ── Customers ──────────────────────────────────────────────────────────────
  const customers = local.prepare('SELECT * FROM customers').all();
  console.log(`👥 Migrating ${customers.length} customers...`);
  for (const c of customers) {
    await turso.execute({
      sql: `INSERT OR IGNORE INTO customers
              (id, name, phone, address, plan, serviceType, tiffinRate, monthlyAmount,
               monthlyPrice, discount, advance, skippedDays, adjustmentAmount, status, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        c.id, c.name, c.phone, c.address, c.plan, c.serviceType,
        c.tiffinRate, c.monthlyAmount, c.monthlyPrice, c.discount,
        c.advance, c.skippedDays, c.adjustmentAmount, c.status, c.createdAt, c.updatedAt,
      ],
    });
  }
  console.log(`   ✅ ${customers.length} customers done`);

  // ── Deliveries ─────────────────────────────────────────────────────────────
  const deliveries = local.prepare('SELECT * FROM deliveries').all();
  console.log(`🛵 Migrating ${deliveries.length} delivery records...`);
  for (const d of deliveries) {
    await turso.execute({
      sql:  'INSERT OR IGNORE INTO deliveries (date, customerId, lunch, dinner) VALUES (?, ?, ?, ?)',
      args: [d.date, d.customerId, d.lunch, d.dinner],
    });
  }
  console.log(`   ✅ ${deliveries.length} deliveries done`);

  // ── Expenses ───────────────────────────────────────────────────────────────
  const expenses = local.prepare('SELECT * FROM expenses').all();
  console.log(`💸 Migrating ${expenses.length} expenses...`);
  for (const e of expenses) {
    await turso.execute({
      sql:  'INSERT OR IGNORE INTO expenses (id, amount, category, description, date, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      args: [e.id, e.amount, e.category, e.description, e.date, e.createdAt],
    });
  }
  console.log(`   ✅ ${expenses.length} expenses done`);

  // ── Payments ───────────────────────────────────────────────────────────────
  const payments = local.prepare('SELECT * FROM payments').all();
  console.log(`💳 Migrating ${payments.length} payments...`);
  for (const p of payments) {
    await turso.execute({
      sql:  'INSERT OR IGNORE INTO payments (id, customerId, amount, date, description, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      args: [p.id, p.customerId, p.amount, p.date, p.description, p.createdAt],
    });
  }
  console.log(`   ✅ ${payments.length} payments done`);

  // ── Settings ───────────────────────────────────────────────────────────────
  const settings = local.prepare('SELECT * FROM settings').all();
  console.log(`⚙️  Migrating ${settings.length} settings...`);
  for (const s of settings) {
    await turso.execute({
      sql:  `INSERT INTO settings (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      args: [s.key, s.value],
    });
  }
  console.log(`   ✅ ${settings.length} settings done`);

  console.log('\n🎉 Migration complete! Your data is now in Turso cloud.');
  local.close();
}

migrate().catch(err => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
