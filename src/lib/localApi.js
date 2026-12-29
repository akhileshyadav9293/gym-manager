import seedState from '../../local-data/gym-management.json';

const STORAGE_KEY = 'fitgm-local-state';
const AUTH_KEY = 'fitgm-local-auth';
const now = () => new Date().toISOString();

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    const initial = clone(seedState);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
  return JSON.parse(saved);
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function updateCollection(collection, operation) {
  const state = loadState();
  const result = operation(state[collection] || (state[collection] = []), state);
  saveState(state);
  return result;
}

function id() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function item(collection, recordId) {
  return loadState()[collection]?.find(record => record.id === recordId) || null;
}

function paginated(records, params = {}) {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.max(1, Number(params.pageSize) || 100);
  const start = (page - 1) * pageSize;
  return {
    data: records.slice(start, start + pageSize),
    pagination: { page, pageSize, total: records.length },
  };
}

export function localGetAuthStatus() {
  const auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
  const state = loadState();
  return Promise.resolve({
    isSetup: Boolean(auth || state.settings.app_pinHash || state.settings.app_pin),
    username: auth?.username || state.settings.app_username || 'Admin',
  });
}

export async function localSetupAuth(username, pin) {
  if (!username?.trim() || !/^\d{4}$/.test(pin)) throw new Error('Enter a username and 4-digit PIN.');
  const auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
  if (auth) throw new Error('The account is already set up.');
  const user = { username: username.trim(), displayName: username.trim(), role: 'Owner/Admin', token: `local-${id()}` };
  localStorage.setItem(AUTH_KEY, JSON.stringify({ ...user, pin }));
  return user;
}

export async function localLoginAuth(username, pin) {
  const auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
  const state = loadState();
  const configuredUsername = auth?.username || state.settings.app_username || 'Admin';
  const configuredPin = auth?.pin || '1234';
  if (String(username).trim().toLowerCase() !== configuredUsername.toLowerCase() || String(pin) !== configuredPin) {
    throw new Error('Incorrect username or PIN.');
  }
  return {
    username: configuredUsername,
    displayName: configuredUsername,
    role: 'Owner/Admin',
    token: `local-${id()}`,
  };
}

export function localLogoutAuth() {
  return Promise.resolve({ success: true });
}

export function localGetGymResource(resource) {
  const collections = { members: 'members', plans: 'membershipPlans', trainers: 'trainers', classes: 'classes', equipment: 'equipment' };
  const collection = collections[resource];
  if (!collection) return Promise.reject(new Error('Gym resource not found.'));
  return Promise.resolve(clone(loadState()[collection] || []));
}

export function localAddGymResource(resource, data) {
  const collections = { members: 'members', plans: 'membershipPlans', trainers: 'trainers', classes: 'classes', equipment: 'equipment' };
  const collection = collections[resource];
  if (!collection) return Promise.reject(new Error('Gym resource not found.'));
  const record = { ...data, id: id(), createdAt: now(), updatedAt: now() };
  updateCollection(collection, records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateGymResource(resource, data) {
  const collections = { members: 'members', plans: 'membershipPlans', trainers: 'trainers', classes: 'classes', equipment: 'equipment' };
  const collection = collections[resource];
  let updated = null;
  updateCollection(collection, records => {
    const index = records.findIndex(record => record.id === data.id);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localDeleteGymResource(resource, recordId) {
  const collections = { members: 'members', plans: 'membershipPlans', trainers: 'trainers', classes: 'classes', equipment: 'equipment' };
  const collection = collections[resource];
  updateCollection(collection, records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) records.splice(index, 1);
  });
  return Promise.resolve({ success: true });
}

export function localGetGymDashboard() {
  const state = loadState();
  const members = state.members || [];
  const activeMembers = members.filter(member => member.status === 'active').length;
  const nowDate = new Date();
  const dashboard = {
    activeMembers,
    totalMembers: members.length,
    inactiveMembers: members.length - activeMembers,
    todayVisits: 0,
    todayAttendance: 0,
    membersNotCheckedIn: activeMembers,
    activeTrainers: (state.trainers || []).filter(trainer => trainer.status !== 'inactive').length,
    classesScheduledToday: 0,
    monthlyCollections: 0,
    monthlyRevenue: 0,
    pendingPayments: 0,
    pendingPaymentCount: 0,
    monthlyExpenses: 0,
    netBalance: 0,
    netProfit: 0,
    previousRevenue: 0,
    previousExpenses: 0,
    previousNetProfit: 0,
    pendingSubscriptionCount: 0,
    newMembers: members.filter(member => String(member.createdAt || '').slice(0, 7) === nowDate.toISOString().slice(0, 7)).length,
    newMembersPrevious: 0,
    periodCheckIns: 0,
    periodUniqueMembers: 0,
    previousPeriodCheckIns: 0,
    previousPeriodUniqueMembers: 0,
    activePercentage: members.length ? Math.round(activeMembers / members.length * 100) : 0,
    totalMembersPrevious: 0,
    activeMembersPrevious: 0,
    recentTransactionsTotal: 0,
    period: { from: nowDate.toISOString().slice(0, 10), to: nowDate.toISOString().slice(0, 10), grouping: 'day' },
    gymName: 'FitGM',
    currency: 'INR',
    equipmentAlerts: { needsMaintenance: 0, damagedOrUnavailable: 0 },
    recentVisits: [],
    recentTransactions: [],
    upcomingMembershipExpiries: [],
    activity: [],
    statusBreakdown: [],
    planDistribution: [],
    expenseBreakdown: [],
    revenueTrend: [],
    attendanceTrend: [],
    membershipTrend: [],
  };
  return Promise.resolve(dashboard);
}

export function localGetGymMembers(params = {}) {
  let records = clone(loadState().members || []);
  if (params.search) {
    const search = String(params.search).toLowerCase();
    records = records.filter(record => [record.name, record.phone, record.memberCode]
      .some(value => String(value || '').toLowerCase().includes(search)));
  }
  if (params.status && params.status !== 'all') records = records.filter(record => record.status === params.status);
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.max(1, Number(params.pageSize) || 10);
  const start = (page - 1) * pageSize;
  return Promise.resolve({
    items: records.slice(start, start + pageSize),
    total: records.length,
    totalPages: Math.ceil(records.length / pageSize),
  });
}

export function localGetGymMemberStats() {
  const members = loadState().members || [];
  return Promise.resolve({
    totalMembers: members.length,
    activeMembers: members.filter(member => member.status === 'active').length,
    expiredMembers: members.filter(member => member.status === 'expired').length,
    suspendedMembers: members.filter(member => member.status === 'suspended').length,
  });
}

export function localGetGymMember(recordId) {
  const state = loadState();
  const member = item('members', recordId);
  if (!member) return Promise.resolve(null);
  const memberships = (state.subscriptions || []).filter(record => record.memberId === recordId);
  const payments = (state.membershipPayments || []).filter(record => record.memberId === recordId);
  const attendance = (state.attendance || []).filter(record => record.memberId === recordId);
  const audit = (state.memberAudit || []).filter(record => record.memberId === recordId);
  return Promise.resolve({ member, memberships, payments, attendance, audit });
}

export function localCreateGymMember(data) {
  const record = { ...data, id: id(), memberCode: `FITGM-${id().slice(0, 8).toUpperCase()}`, createdAt: now(), updatedAt: now() };
  updateCollection('members', records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateGymMember(recordId, data) {
  let updated = null;
  updateCollection('members', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localChangeGymMemberStatus(recordId, status) {
  return localUpdateGymMember(recordId, { status });
}

export function localArchiveGymMember(recordId) {
  updateCollection('members', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) records[index].deletedAt = now();
  });
  return Promise.resolve({ success: true });
}

export function localRenewGymMember(recordId, data) {
  return localUpdateGymMember(recordId, data);
}

export function localGetMembershipPlans(params = {}) {
  let records = clone(loadState().membershipPlans || []).filter(record => !record.deletedAt);
  if (params.search) {
    const search = String(params.search).toLowerCase();
    records = records.filter(record => String(record.name || '').toLowerCase().includes(search));
  }
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.max(1, Number(params.pageSize) || 10);
  const start = (page - 1) * pageSize;
  return Promise.resolve({
    items: records.slice(start, start + pageSize),
    total: records.length,
    page,
    pageSize,
    totalPages: Math.ceil(records.length / pageSize),
  });
}

export function localGetMembershipPlanStats() {
  const records = loadState().membershipPlans || [];
  const activePlans = records.filter(record => record.active && !record.deletedAt).length;
  return Promise.resolve({
    totalPlans: records.filter(record => !record.deletedAt).length,
    activePlans,
    inactivePlans: records.filter(record => !record.active && !record.deletedAt).length,
    membersWithActiveSubscriptions: (loadState().subscriptions || []).filter(record => record.status === 'active').length,
  });
}

export function localGetMembershipPlan(recordId) {
  const plan = item('membershipPlans', recordId);
  if (!plan) return Promise.resolve(null);
  const subscriptions = (loadState().subscriptions || []).filter(record => record.membershipPlanId === recordId);
  const assignedMembers = subscriptions.map(subscription => {
    const member = item('members', subscription.memberId);
    return member ? { ...member, subscription } : null;
  }).filter(Boolean);
  const subscriptionHistory = subscriptions.map(subscription => {
    const member = item('members', subscription.memberId) || {};
    return {
      ...subscription,
      memberName: member.name || 'Unknown member',
      memberCode: member.memberCode || '',
    };
  });
  const basePrice = Number(plan.basePrice ?? plan.price ?? 0);
  const discountValue = Number(plan.discountValue || 0);
  const discount = plan.discountType === 'percentage' ? basePrice * discountValue / 100 : discountValue;
  const finalPrice = Math.max(0, basePrice - discount);
  const taxRate = Number(plan.taxRate || 0);
  const taxAmount = plan.taxInclusive ? 0 : finalPrice * taxRate / 100;
  return Promise.resolve({
    plan,
    pricing: {
      baseAmount: basePrice,
      basePrice,
      discountAmount: discount,
      discount,
      finalAmount: finalPrice + taxAmount,
      finalPrice,
      taxRate,
      taxAmount,
      taxInclusive: Boolean(plan.taxInclusive),
    },
    assignedMembers: assignedMembers.length,
    subscriptionHistory,
  });
}

export function localCreateMembershipPlan(data) {
  const record = { ...data, id: id(), createdAt: now(), updatedAt: now() };
  updateCollection('membershipPlans', records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateMembershipPlan(recordId, data) {
  let updated = null;
  updateCollection('membershipPlans', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localChangeMembershipPlanStatus(recordId, status) {
  return localUpdateMembershipPlan(recordId, { active: status === 'active' });
}

export function localArchiveMembershipPlan(recordId) {
  return localUpdateMembershipPlan(recordId, { deletedAt: now() });
}

export function localDuplicateMembershipPlan(recordId, data = {}) {
  const source = item('membershipPlans', recordId);
  return localCreateMembershipPlan({ ...source, ...data, id: undefined, name: `${source?.name || 'Plan'} Copy` });
}

export function localGetMemberMemberships(memberId) {
  return Promise.resolve((loadState().subscriptions || []).filter(record => record.memberId === memberId));
}

export function localAssignMemberMembership(memberId, data) {
  const record = { ...data, id: id(), memberId, createdAt: now(), updatedAt: now() };
  updateCollection('subscriptions', records => records.push(record));
  return Promise.resolve(record);
}

export function localGetGymMembership(recordId) {
  return Promise.resolve(item('subscriptions', recordId));
}

export function localChangeGymMembershipStatus(recordId, status) {
  let updated = null;
  updateCollection('subscriptions', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], status, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localAddGymMembershipPayment(recordId, amount) {
  const record = { id: id(), membershipId: recordId, amount, date: now(), createdAt: now() };
  updateCollection('membershipPayments', records => records.push(record));
  return Promise.resolve(record);
}

export function localGetExpiringMemberships() {
  return Promise.resolve(clone(loadState().subscriptions || []).filter(record => record.status === 'active').slice(0, 10));
}

export function localGetMembershipBillingDues() {
  const state = loadState();
  const membersById = new Map((state.members || []).map(member => [member.id, member]));
  const items = clone(state.subscriptions || []).filter(record => record.status === 'active').map(record => {
    const member = membersById.get(record.memberId) || {};
    const billedAmount = Number(record.finalAmount ?? record.amount ?? 0);
    const paidAmount = Number(record.paidAmount || 0);
    return {
      ...record,
      memberId: record.memberId,
      memberName: member.name || 'Unknown member',
      memberCode: member.memberCode || '',
      memberPhone: member.phone || '',
      membershipPlanName: record.membershipPlanName || '',
      billedAmount,
      paidAmount,
      balance: Math.max(0, billedAmount - paidAmount),
    };
  });
  return Promise.resolve({ items, currency: 'INR' });
}

export function localGetDietPlans() {
  return Promise.resolve(clone(loadState().dietPlans || []));
}

export function localCreateDietPlan(data) {
  const record = { ...data, id: id(), createdAt: now(), updatedAt: now() };
  updateCollection('dietPlans', records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateDietPlan(recordId, data) {
  let updated = null;
  updateCollection('dietPlans', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localArchiveDietPlan(recordId) {
  updateCollection('dietPlans', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) records[index].deletedAt = now();
  });
  return Promise.resolve({ success: true });
}

export function localGetMemberDietPlans(memberId) {
  return Promise.resolve((loadState().memberDietPlans || []).filter(record => record.memberId === memberId));
}

export function localAssignMemberDietPlan(memberId, data) {
  const record = { ...data, id: id(), memberId, createdAt: now() };
  updateCollection('memberDietPlans', records => records.push(record));
  return Promise.resolve(record);
}

export function localGetAttendance(date) {
  return Promise.resolve((loadState().attendance || []).filter(record => !date || String(record.date).startsWith(date)));
}

export function localGetAttendanceStats(date) {
  const records = (loadState().attendance || []).filter(record => !date || String(record.date).startsWith(date));
  return Promise.resolve({ totalCheckIns: records.length, uniqueMembers: new Set(records.map(record => record.memberId)).size });
}

export function localGetTodayAttendance(params = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const records = (loadState().attendance || []).filter(record => String(record.date || '').startsWith(today));
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.max(1, Number(params.pageSize) || 10);
  const start = (page - 1) * pageSize;
  return Promise.resolve({
    items: records.slice(start, start + pageSize),
    total: records.length,
    page,
    pageSize,
    totalPages: Math.ceil(records.length / pageSize),
  });
}

export function localGetAttendanceHistory(params = {}) {
  const records = loadState().attendance || [];
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.max(1, Number(params.pageSize) || 25);
  const start = (page - 1) * pageSize;
  return Promise.resolve({
    items: records.slice(start, start + pageSize),
    total: records.length,
    page,
    pageSize,
    totalPages: Math.ceil(records.length / pageSize),
  });
}

export function localGetAttendanceReports(params = {}) {
  const records = loadState().attendance || [];
  const daily = new Map();
  records.forEach(record => {
    const date = String(record.date || '').slice(0, 10);
    daily.set(date, (daily.get(date) || 0) + 1);
  });
  const dailyVisits = [...daily.entries()].map(([date, visits]) => ({ date, visits }));
  const peakHours = [];
  const hourCounts = new Map();
  records.forEach(record => {
    const hour = new Date(record.date).getHours();
    hourCounts.set(hour, (hourCounts.get(hour) || 0) + 1);
  });
  hourCounts.forEach((visits, hour) => peakHours.push({ hour, visits }));
  peakHours.sort((left, right) => right.visits - left.visits);
  return Promise.resolve({
    totalVisits: records.length,
    averageDailyVisits: dailyVisits.length ? records.length / dailyVisits.length : 0,
    peakHours,
    dailyVisits,
    mostFrequentVisitors: [],
    lowAttendance: [],
    notVisitedRecently: [],
    from: params.from || '',
    to: params.to || '',
  });
}

export function localGetMemberAttendance(memberId) {
  return Promise.resolve((loadState().attendance || []).filter(record => record.memberId === memberId));
}

export function localCheckInMember(memberId) {
  const record = { id: id(), memberId, date: now(), status: 'checked-in', createdAt: now() };
  updateCollection('attendance', records => records.push(record));
  return Promise.resolve(record);
}

export function localCheckOutMember(recordId) {
  let updated = null;
  updateCollection('attendance', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], status: 'checked-out', checkedOutAt: now() };
  });
  return Promise.resolve(updated);
}

export function localScanMemberQr(qrToken) {
  const member = (loadState().members || []).find(record => record.qrToken === qrToken);
  if (!member) return Promise.reject(new Error('Invalid QR code.'));
  return localCheckInMember(member.id);
}

export function localGenerateMemberQr(recordId) {
  const member = item('members', recordId);
  if (!member) return Promise.reject(new Error('Member not found.'));
  return Promise.resolve({ qrToken: member.qrToken || id() });
}

export function localGetAttendanceCsv(params = {}) {
  const records = loadState().attendance || [];
  const csv = ['id,memberId,date,status', ...records.map(record => `${record.id},${record.memberId},${record.date},${record.status}`)].join('\n');
  return Promise.resolve({ blob: new Blob([csv], { type: 'text/csv' }), filename: 'attendance.csv' });
}

export function localDownloadAttendanceCsv(params = {}) {
  return localGetAttendanceCsv(params).then(({ blob, filename }) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

export function localGetStaff() {
  return Promise.resolve(clone(loadState().staff || []));
}

export function localGetStaffRoles() {
  return Promise.resolve([
    { name: 'Owner/Admin', suggestedAccess: ['Dashboard', 'Members', 'Attendance', 'Plans', 'Billing', 'Payments', 'Expenses', 'Reports', 'Staff'] },
    { name: 'Manager', suggestedAccess: ['Members', 'Attendance', 'Plans', 'Billing', 'Payments', 'Reports', 'Staff'] },
    { name: 'Front Desk', suggestedAccess: ['Members', 'Attendance', 'Plans', 'Billing', 'Payments'] },
    { name: 'Trainer', suggestedAccess: ['Assigned members', 'Attendance', 'Diet plans', 'Assigned classes'] },
    { name: 'Accountant', suggestedAccess: ['Billing', 'Payments', 'Expenses', 'Payroll', 'Reports'] },
  ]);
}

export function localSeedRoleDemoAccounts() {
  return Promise.resolve({ success: true });
}

export function localCreateStaff(data) {
  const record = { ...data, id: id(), createdAt: now(), updatedAt: now() };
  updateCollection('staff', records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateStaff(recordId, data) {
  let updated = null;
  updateCollection('staff', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localDeleteStaff(recordId) {
  updateCollection('staff', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) records.splice(index, 1);
  });
  return Promise.resolve({ success: true });
}

export function localSendStaffCredentialEmail() {
  return Promise.resolve({ success: true, delivered: false, message: 'Email is unavailable in frontend-only mode.' });
}

const staffCollectionMethods = {
  attendance: 'staffAttendance',
  'leave-requests': 'staffLeaveRequests',
  payroll: 'staffPayroll',
  shifts: 'staffShifts',
};

export function localGetStaffCollection(name) {
  return Promise.resolve(clone(loadState()[staffCollectionMethods[name]] || []));
}

export function localCreateStaffCollection(name, data) {
  const record = { ...data, id: id(), createdAt: now(), updatedAt: now() };
  updateCollection(staffCollectionMethods[name], records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateStaffCollection(name, recordId, data) {
  let updated = null;
  updateCollection(staffCollectionMethods[name], records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localDeleteStaffCollection(name, recordId) {
  updateCollection(staffCollectionMethods[name], records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) records.splice(index, 1);
  });
  return Promise.resolve({ success: true });
}

export function localGetCustomers() {
  return Promise.resolve(paginated(loadState().members || [], { pageSize: 1000 }));
}

export function localGetCustomerById(recordId) {
  return Promise.resolve(item('members', recordId));
}

export function localQueryCustomers(params = {}) {
  return localGetCustomers().then(result => ({ ...result, data: result.data.filter(record => {
    const search = String(params.search || '').toLowerCase();
    return !search || [record.name, record.phone].some(value => String(value || '').toLowerCase().includes(search));
  }) }));
}

export function localGetCustomerStats() {
  return localGetGymMemberStats();
}

export function localAddCustomer(data) {
  return localCreateGymMember(data);
}

export function localUpdateCustomer(data) {
  return localUpdateGymMember(data.id, data);
}

export function localDeleteCustomer(recordId) {
  return localArchiveGymMember(recordId);
}

export function localToggleCustomerStatus(recordId) {
  const member = item('members', recordId);
  return localChangeGymMemberStatus(recordId, member?.status === 'active' ? 'paused' : 'active');
}

export function localGetDeliveriesByDate(date) {
  const state = loadState();
  return Promise.resolve(state.deliveries?.[date] || {});
}

export function localSaveDeliveriesByDate(date, deliveries) {
  const state = loadState();
  state.deliveries ||= {};
  state.deliveries[date] = deliveries;
  saveState(state);
  return Promise.resolve(deliveries);
}

export function localGetDeliveriesForMonth(prefix) {
  const deliveries = loadState().deliveries || {};
  return Promise.resolve(Object.fromEntries(Object.entries(deliveries).filter(([date]) => date.startsWith(prefix))));
}

export function localGetExpenses() {
  return Promise.resolve(clone(loadState().expenses || []));
}

export function localAddExpense(data) {
  const record = { ...data, id: id(), createdAt: now() };
  updateCollection('expenses', records => records.push(record));
  return Promise.resolve(record);
}

export function localUpdateExpense(recordId, data) {
  let updated = null;
  updateCollection('expenses', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) updated = records[index] = { ...records[index], ...data, updatedAt: now() };
  });
  return Promise.resolve(updated);
}

export function localDeleteExpense(recordId) {
  updateCollection('expenses', records => {
    const index = records.findIndex(record => record.id === recordId);
    if (index >= 0) records.splice(index, 1);
  });
  return Promise.resolve({ success: true });
}

export function localGetPayments() {
  return Promise.resolve(clone(loadState().membershipPayments || []));
}

export function localGetPaymentsByCustomer(recordId) {
  return Promise.resolve((loadState().membershipPayments || []).filter(record => record.memberId === recordId));
}

export function localAddPayment(data) {
  const record = { ...data, id: id(), createdAt: now() };
  updateCollection('membershipPayments', records => records.push(record));
  return Promise.resolve(record);
}

export function localGetSmsConfig() {
  return Promise.resolve({ configured: false, keyConfigured: false });
}

export function localSaveSmsConfig() {
  return Promise.resolve({ success: true });
}

export function localSendDirectSms() {
  return Promise.resolve({ success: false, message: 'SMS is unavailable in frontend-only mode.' });
}
