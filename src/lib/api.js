/**
 * api.js — Central HTTP client for the gym management backend.
 *
 * All fetch calls go through here. The base URL is /api (Vite proxies
 * this to http://localhost:3001 in development).
 *
 * This module mirrors the store.js public API 1-to-1 so that store.js
 * only needs to swap its implementations — no other files change.
 */

const BASE = '/api';
const IS_DEV = Boolean(import.meta.env?.DEV);

function clearExpiredSession() {
  localStorage.removeItem('auth_token');
  localStorage.removeItem('app_role');
  localStorage.removeItem('app_display_name');
  localStorage.removeItem('is_authenticated');
  sessionStorage.removeItem('is_authenticated');
  if (typeof window !== 'undefined') window.location.assign('/');
}

function createApiError(status, body) {
  const err = body && typeof body === 'object' ? body : {};
  const message = status === 502
    ? IS_DEV
      ? 'The local gym API is not responding. Run `npm run dev` to start the frontend and API together.'
      : 'The gym service is temporarily unavailable. Please try again.'
    : err.error || `HTTP ${status}`;
  const error = new Error(message);
  error.status = status;
  error.code = err.code;
  return error;
}

async function request(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  const token = localStorage.getItem('auth_token');
  if (token) opts.headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) opts.body = JSON.stringify(body);

  let res;
  try {
    res = await fetch(`${BASE}${path}`, opts);
  } catch (error) {
    if (error instanceof TypeError && IS_DEV) {
      throw new Error('Cannot reach the local gym API. Run `npm run dev` to start the frontend and API together.');
    }
    throw error;
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith('/auth/')) clearExpiredSession();
    throw createApiError(res.status, body);
  }
  return res.json();
}

const get  = (path)        => request('GET', path);
const post = (path, body)  => request('POST', path, body);
const put  = (path, body)  => request('PUT', path, body);
const patch = (path, body) => request('PATCH', path, body);
const del  = (path)        => request('DELETE', path);

// ─── Gym management ──────────────────────────────────────────────────────────

export const apiGetGymResource = (resource) =>
  get(`/gym/${encodeURIComponent(resource)}`);

const dashboardNumberFields = [
  'activeMembers',
  'totalMembers',
  'inactiveMembers',
  'todayVisits',
  'todayAttendance',
  'membersNotCheckedIn',
  'activeTrainers',
  'classesScheduledToday',
  'monthlyCollections',
  'monthlyRevenue',
  'pendingPayments',
  'pendingPaymentCount',
  'monthlyExpenses',
  'netBalance',
  'netProfit',
  'previousRevenue',
  'previousExpenses',
  'previousNetProfit',
  'pendingSubscriptionCount',
  'newMembers',
  'newMembersPrevious',
  'periodCheckIns',
  'periodUniqueMembers',
  'previousPeriodCheckIns',
  'previousPeriodUniqueMembers',
  'activePercentage',
  'totalMembersPrevious',
  'activeMembersPrevious',
  'recentTransactionsTotal',
];

function validateGymDashboard(data) {
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!isRecord(data)
    || dashboardNumberFields.some(field => !Number.isFinite(data[field]))
    || !isRecord(data.period)
    || typeof data.period.from !== 'string'
    || typeof data.period.to !== 'string'
    || !['day', 'week', 'month'].includes(data.period.grouping)
    || typeof data.gymName !== 'string'
    || typeof data.currency !== 'string'
    || !isRecord(data.equipmentAlerts)
    || !Number.isFinite(data.equipmentAlerts.needsMaintenance)
    || !Number.isFinite(data.equipmentAlerts.damagedOrUnavailable)
    || !Array.isArray(data.recentVisits)
    || data.recentVisits.some(visit => !isRecord(visit)
      || typeof visit.id !== 'string'
      || typeof visit.memberName !== 'string'
      || typeof visit.memberCode !== 'string')
    || !Array.isArray(data.recentTransactions)
    || data.recentTransactions.some(transaction => !isRecord(transaction)
      || typeof transaction.id !== 'string'
      || typeof transaction.memberCode !== 'string'
      || transaction.type !== 'membership_payment'
      || typeof transaction.date !== 'string'
      || !Number.isFinite(transaction.amount)
      || typeof transaction.method !== 'string'
      || typeof transaction.paymentType !== 'string'
      || typeof transaction.status !== 'string'
      || typeof transaction.memberName !== 'string')
    || !Array.isArray(data.upcomingMembershipExpiries)
    || !Array.isArray(data.activity)
    || !Array.isArray(data.statusBreakdown)
    || !Array.isArray(data.planDistribution)
    || !Array.isArray(data.expenseBreakdown)
    || !Array.isArray(data.revenueTrend)
    || !Array.isArray(data.attendanceTrend)
    || !Array.isArray(data.membershipTrend)) {
    throw new Error('Dashboard data is incomplete or invalid. Please try again.');
  }
  if (data.upcomingMembershipExpiries.some(expiry => !isRecord(expiry)
    || typeof expiry.id !== 'string'
    || typeof expiry.memberName !== 'string'
    || typeof expiry.memberCode !== 'string'
    || typeof expiry.endDate !== 'string'
    || !Number.isFinite(expiry.daysRemaining))) {
    throw new Error('Dashboard data is incomplete or invalid. Please try again.');
  }
  if (data.revenueTrend.some(point => !isRecord(point)
    || typeof point.label !== 'string'
    || !Number.isFinite(point.revenue)
    || !Number.isFinite(point.previousRevenue))
    || data.attendanceTrend.some(point => !isRecord(point)
      || typeof point.label !== 'string'
      || !Number.isFinite(point.checkIns)
      || !Number.isFinite(point.uniqueMembers))
    || data.membershipTrend.some(point => !isRecord(point)
      || typeof point.label !== 'string'
      || !Number.isFinite(point.newMembers)
      || !Number.isFinite(point.renewals)
      || !Number.isFinite(point.activeMembers)
      || !Number.isFinite(point.expiredMembers))) {
    throw new Error('Dashboard analytics are incomplete or invalid. Please try again.');
  }
  return data;
}

export async function apiGetGymDashboard(filters) {
  try {
    const query = typeof filters === 'string' ? { date: filters } : filters || {};
    const params = new URLSearchParams(Object.entries(query)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value)]));
    return validateGymDashboard(await get(`/gym/dashboard?${params}`));
  } catch (error) {
    if (error.status === 404) {
      throw new Error('The dashboard API is unavailable. Please retry or contact your administrator.');
    }
    if (error.status === 429 || error.status >= 500) {
      throw new Error('The gym service is temporarily unavailable. Please try again.');
    }
    if (error instanceof TypeError) {
      throw new Error('Unable to connect to the gym service. Check your connection and try again.');
    }
    if (error instanceof SyntaxError) {
      throw new Error('The gym service returned an invalid response. Please try again.');
    }
    throw error;
  }
}
export const apiAddGymResource = (resource, data) =>
  post(`/gym/${encodeURIComponent(resource)}`, data);
export const apiUpdateGymResource = (resource, data) =>
  put(`/gym/${encodeURIComponent(resource)}/${encodeURIComponent(data.id)}`, data);
export const apiDeleteGymResource = (resource, id) =>
  del(`/gym/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`);
export const apiGetGymMembers = (params) =>
  get(`/gym/members?${new URLSearchParams(params)}`);
export const apiGetGymMemberStats = () =>
  get('/gym/members/stats');
export const apiGetGymMember = (id) =>
  get(`/gym/members/${encodeURIComponent(id)}`);
export const apiGetGymDietPlans = () =>
  get('/gym/diet-plans');
export const apiCreateGymDietPlan = (data) =>
  post('/gym/diet-plans', data);
export const apiUpdateGymDietPlan = (id, data) =>
  patch(`/gym/diet-plans/${encodeURIComponent(id)}`, data);
export const apiArchiveGymDietPlan = (id) =>
  del(`/gym/diet-plans/${encodeURIComponent(id)}`);
export const apiGetMemberDietPlans = (memberId) =>
  get(`/gym/members/${encodeURIComponent(memberId)}/diet-plans`);
export const apiAssignMemberDietPlan = (memberId, data) =>
  post(`/gym/members/${encodeURIComponent(memberId)}/diet-plans`, data);
export const apiGetStaff = () =>
  get('/gym/staff');
export const apiGetStaffRoles = () =>
  get('/gym/staff/roles');
export const apiSeedRoleDemoAccounts = () =>
  post('/gym/staff/demo-seed', {});
export const apiCreateStaff = (data) =>
  post('/gym/staff', data);
export const apiUpdateStaff = (id, data) =>
  patch(`/gym/staff/${encodeURIComponent(id)}`, data);
export const apiDeleteStaff = (id) =>
  del(`/gym/staff/${encodeURIComponent(id)}`);
export const apiSendStaffCredentialEmail = (id, pin, signInUrl) =>
  post(`/gym/staff/${encodeURIComponent(id)}/credentials-email`, { pin, signInUrl });
export const apiGetStaffAttendance = (params = {}) =>
  get(`/gym/staff/attendance?${new URLSearchParams(params)}`);
export const apiCheckInStaff = (staffId) =>
  post('/gym/staff/attendance/check-in', { staffId });
export const apiCheckOutStaff = (attendanceId) =>
  post('/gym/staff/attendance/check-out', { attendanceId });
export const apiGetStaffLeaveRequests = () =>
  get('/gym/staff/leave-requests');
export const apiCreateStaffLeaveRequest = (data) =>
  post('/gym/staff/leave-requests', data);
export const apiReviewStaffLeaveRequest = (id, status) =>
  patch(`/gym/staff/leave-requests/${encodeURIComponent(id)}`, { status });
export const apiGetStaffPayroll = () =>
  get('/gym/staff/payroll');
export const apiCreateStaffPayroll = (data) =>
  post('/gym/staff/payroll', data);
export const apiMarkStaffPayrollPaid = (id) =>
  patch(`/gym/staff/payroll/${encodeURIComponent(id)}/pay`, {});
export const apiGetStaffShifts = () =>
  get('/gym/staff/shifts');
export const apiCreateStaffShift = (data) =>
  post('/gym/staff/shifts', data);
export const apiDeleteStaffShift = (id) =>
  del(`/gym/staff/shifts/${encodeURIComponent(id)}`);
export const apiCreateGymMember = (data) =>
  post('/gym/members', data);
export const apiUpdateGymMember = (id, data) =>
  patch(`/gym/members/${encodeURIComponent(id)}`, data);
export const apiChangeGymMemberStatus = (id, status) =>
  patch(`/gym/members/${encodeURIComponent(id)}/status`, { status });
export const apiArchiveGymMember = (id) =>
  del(`/gym/members/${encodeURIComponent(id)}`);
export const apiRenewGymMember = (id, data) =>
  post(`/gym/members/${encodeURIComponent(id)}/memberships/renew`, data);
export const apiGetMembershipPlans = (params = {}) =>
  get(`/gym/membership-plans?${new URLSearchParams(params)}`);
export const apiGetMembershipPlanStats = () =>
  get('/gym/membership-plans/stats');
export const apiGetMembershipBillingDues = () =>
  get('/gym/memberships/billing');
export const apiGetMembershipPlan = (id) =>
  get(`/gym/membership-plans/${encodeURIComponent(id)}`);
export const apiCreateMembershipPlan = (data) =>
  post('/gym/membership-plans', data);
export const apiUpdateMembershipPlan = (id, data) =>
  patch(`/gym/membership-plans/${encodeURIComponent(id)}`, data);
export const apiDuplicateMembershipPlan = (id, data = {}) =>
  post(`/gym/membership-plans/${encodeURIComponent(id)}/duplicate`, data);
export const apiChangeMembershipPlanStatus = (id, status) =>
  patch(`/gym/membership-plans/${encodeURIComponent(id)}/status`, { status });
export const apiArchiveMembershipPlan = (id) =>
  del(`/gym/membership-plans/${encodeURIComponent(id)}`);
export const apiGetMemberMemberships = (memberId) =>
  get(`/gym/members/${encodeURIComponent(memberId)}/memberships`);
export const apiAssignMemberMembership = (memberId, data) =>
  post(`/gym/members/${encodeURIComponent(memberId)}/memberships`, data);
export const apiGetGymMembership = (id) =>
  get(`/gym/memberships/${encodeURIComponent(id)}`);
export const apiChangeGymMembershipStatus = (id, status) =>
  patch(`/gym/memberships/${encodeURIComponent(id)}/status`, { status });
export const apiAddGymMembershipPayment = (id, amount) =>
  post(`/gym/memberships/${encodeURIComponent(id)}/payments`, { amount });
export const apiGetExpiringMemberships = (days = 7) =>
  get(`/gym/memberships/expiring?days=${encodeURIComponent(days)}`);
export const apiGetAttendance = (date) =>
  get(`/gym/attendance?date=${encodeURIComponent(date)}`);
export const apiGetAttendanceStats = (date) =>
  get(`/gym/attendance/stats?date=${encodeURIComponent(date)}`);
export const apiGetTodayAttendance = (params) =>
  get(`/gym/attendance/today?${new URLSearchParams(params)}`);
export const apiGetAttendanceHistory = (params) =>
  get(`/gym/attendance/history?${new URLSearchParams(params)}`);
export const apiGetAttendanceReports = (params) =>
  get(`/gym/attendance/reports?${new URLSearchParams(params)}`);
export const apiGetMemberAttendance = (memberId, params = {}) =>
  get(`/gym/attendance/member/${encodeURIComponent(memberId)}?${new URLSearchParams(params)}`);
export const apiCheckInMember = (memberId) =>
  post('/gym/attendance/check-in', { memberId });
export const apiCheckOutMember = (attendanceId) =>
  post('/gym/attendance/check-out', { attendanceId });
export const apiScanMemberQr = (qrToken) =>
  post('/gym/attendance/qr/scan', { qrToken });
export const apiGenerateMemberQr = (memberId) =>
  post('/gym/attendance/qr/generate', { memberId });
export async function apiDownloadAttendanceCsv(params) {
  const { blob, filename } = await apiGetAttendanceCsv(params);
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

export async function apiGetAttendanceCsv(params) {
  const query = new URLSearchParams(params);
  const headers = {};
  const token = localStorage.getItem('auth_token');
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${BASE}/gym/attendance/history/export?${query}`, { headers });
  } catch (error) {
    if (error instanceof TypeError && IS_DEV) {
      throw new Error('Cannot reach the local gym API. Run `npm run dev` to start the frontend and API together.');
    }
    throw error;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    if (response.status === 401) clearExpiredSession();
    throw createApiError(response.status, body);
  }
  const blob = await response.blob();
  const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'attendance.csv';
  return { blob, filename };
}

// ─── Customers ────────────────────────────────────────────────────────────────

export const apiGetCustomers         = ()        => get('/customers?pageSize=1000');
export const apiGetCustomerById      = (id)      => get(`/customers/${id}`);
export const apiQueryCustomers       = (params)  => get(`/customers?${new URLSearchParams(params)}`);
export const apiGetCustomerStats     = ()        => get('/customers/stats');
export const apiAddCustomer          = (data)    => post('/customers', data);
export const apiUpdateCustomer       = (data)    => put(`/customers/${data.id}`, data);
export const apiDeleteCustomer       = (id)      => del(`/customers/${id}`);
export const apiToggleCustomerStatus = (id)      => patch(`/customers/${id}/toggle-status`);

// ─── Deliveries ───────────────────────────────────────────────────────────────

export const apiGetDeliveriesByDate      = (date)        => get(`/deliveries/${date}`);
export const apiSaveDeliveriesByDate     = (date, map)   => put(`/deliveries/${date}`, map);
export const apiGetDeliveriesForMonth    = (prefix)      => get(`/deliveries/month/${prefix}`);

// ─── Expenses ─────────────────────────────────────────────────────────────────

export const apiGetExpenses    = ()      => get('/expenses');
export const apiAddExpense     = (data)  => post('/expenses', data);
export const apiUpdateExpense  = (id, data) => put(`/expenses/${encodeURIComponent(id)}`, data);
export const apiDeleteExpense  = (id)    => del(`/expenses/${id}`);

// ─── Payments ─────────────────────────────────────────────────────────────────

export const apiGetPayments           = ()           => get('/payments');
export const apiGetPaymentsByCustomer = (customerId) => get(`/payments/customer/${customerId}`);
export const apiAddPayment            = (data)       => post('/payments', data);

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const apiGetAuthStatus = ()             => get('/auth/status');
export const apiSetupAuth     = (username, pin) => post('/auth/setup', { username, pin });
export const apiLoginAuth     = (username, pin) => post('/auth/login', { username, pin });
export const apiLogoutAuth    = ()             => post('/auth/logout', {});
export const apiResetAuth     = (pin)          => post('/auth/reset', { pin });

// ─── SMS (Fast2SMS) ───────────────────────────────────────────────────────────

export const apiGetSmsConfig   = ()               => get('/sms/config');
export const apiSaveSmsConfig  = (apiKey)         => post('/sms/config', { apiKey });
export const apiSendDirectSms  = (phone, message) => post('/sms/send', { phone, message });


