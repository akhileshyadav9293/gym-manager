const fs = require('fs/promises');
const path = require('path');

const dataDirectory = path.resolve(
  __dirname,
  '..',
  process.env.LOCAL_DATA_DIR || '../local-data',
);
const dataFile = path.join(dataDirectory, 'gym-management.json');
let pending = Promise.resolve();

function emptyState() {
  return {
    version: 1,
    members: [],
    membershipPlans: [],
    dietPlans: [],
    memberDietPlans: [],
    trainers: [],
    staff: [],
    staffAttendance: [],
    staffLeaveRequests: [],
    staffPayroll: [],
    staffShifts: [],
    classes: [],
    equipment: [],
    attendance: [],
    subscriptions: [],
    membershipPayments: [],
    membershipPaymentLinks: [],
    expenses: [],
    memberAudit: [],
    settings: {},
  };
}

function withLock(action) {
  const result = pending.then(action, action);
  pending = result.then(() => undefined, () => undefined);
  return result;
}

async function readFile() {
  try {
    const contents = await fs.readFile(dataFile, 'utf8');
    const state = JSON.parse(contents);
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      throw new Error('Local data file must contain a JSON object');
    }
    return { ...emptyState(), ...state, settings: { ...emptyState().settings, ...state.settings } };
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw new Error(`Could not read local data file ${dataFile}: ${error.message}`);
  }
}

async function writeFile(state) {
  await fs.mkdir(dataDirectory, { recursive: true });
  const temporaryFile = `${dataFile}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await fs.rename(temporaryFile, dataFile);
  } catch (error) {
    await fs.rm(temporaryFile, { force: true });
    throw new Error(`Could not persist local data file ${dataFile}: ${error.message}`);
  }
}

function readState() {
  return withLock(readFile);
}

function updateState(updater) {
  return withLock(async () => {
    const state = await readFile();
    const result = await updater(state);
    await writeFile(state);
    return result;
  });
}

function initializeLocalData() {
  return withLock(async () => {
    const state = await readFile();
    await writeFile(state);
  });
}

module.exports = {
  dataDirectory,
  dataFile,
  initializeLocalData,
  readState,
  updateState,
};
