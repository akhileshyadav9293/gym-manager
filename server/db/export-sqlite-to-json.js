const fs = require('fs/promises');
const path = require('path');
const { pathToFileURL } = require('url');
const { createClient } = require('@libsql/client');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const dataDirectory = path.resolve(__dirname, '..', process.env.LOCAL_DATA_DIR || '../local-data');
const sqlitePath = path.join(dataDirectory, 'gym-manager.db');
const statePath = path.join(dataDirectory, 'gym-management.json');
const archivePath = path.join(dataDirectory, 'archive', 'legacy-sqlite-export.json');
const collectionMap = {
  gym_members: 'members',
  gym_plans: 'membershipPlans',
  gym_trainers: 'trainers',
  gym_classes: 'classes',
  gym_equipment: 'equipment',
  gym_attendance: 'attendance',
  gym_member_subscriptions: 'subscriptions',
  gym_member_audit: 'memberAudit',
};

async function exportDatabase() {
  const client = createClient({ url: pathToFileURL(sqlitePath).href });
  try {
    const tableResult = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    const tables = {};
    for (const { name } of tableResult.rows) {
      const result = await client.execute(`SELECT * FROM "${name.replace(/"/g, '""')}"`);
      tables[name] = result.rows;
    }

    await fs.mkdir(path.dirname(archivePath), { recursive: true });
    await fs.writeFile(archivePath, `${JSON.stringify({
      exportedAt: new Date().toISOString(),
      source: 'gym-manager.db',
      tables,
    }, null, 2)}\n`, 'utf8');

    const existingState = await fs.readFile(statePath, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (existingState) {
      throw new Error(`${statePath} already exists; refusing to overwrite local JSON data`);
    }

    const state = {
      version: 1,
      members: [],
      membershipPlans: [],
      trainers: [],
      classes: [],
      equipment: [],
      attendance: [],
      subscriptions: [],
      membershipPayments: [],
      membershipPaymentLinks: [],
      expenses: tables.expenses || [],
      memberAudit: [],
      settings: Object.fromEntries((tables.settings || []).map(({ key, value }) => [key, value])),
    };
    for (const [table, collection] of Object.entries(collectionMap)) {
      state[collection] = tables[table] || [];
    }
    const memberIds = new Set(state.members.map(member => member.id));
    state.membershipPayments = (tables.payments || []).filter(payment => memberIds.has(payment.customerId));
    state.membershipPaymentLinks = tables.gym_membership_payment_links || [];
    await fs.writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');

    console.log(`Exported ${Object.keys(tables).length} tables to ${archivePath}`);
    console.log(`Imported gym collections into ${statePath}`);
  } finally {
    await client.close();
  }
}

exportDatabase().catch(error => {
  console.error('SQLite export failed:', error.message);
  process.exitCode = 1;
});
