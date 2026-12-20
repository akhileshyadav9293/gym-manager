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

async function request(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);

  const res = await fetch(`${BASE}${path}`, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `HTTP ${res.status}`);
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
export const apiGetGymDashboard = (date) =>
  get(`/gym/dashboard?date=${encodeURIComponent(date)}`);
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
  const query = new URLSearchParams(params);
  const response = await fetch(`${BASE}/gym/attendance/history/export?${query}`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }
  const blob = await response.blob();
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'attendance.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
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
export const apiDeleteExpense  = (id)    => del(`/expenses/${id}`);

// ─── Payments ─────────────────────────────────────────────────────────────────

export const apiGetPayments           = ()           => get('/payments');
export const apiGetPaymentsByCustomer = (customerId) => get(`/payments/customer/${customerId}`);
export const apiAddPayment            = (data)       => post('/payments', data);

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const apiGetAuthStatus = ()             => get('/auth/status');
export const apiSetupAuth     = (username, pin) => post('/auth/setup', { username, pin });
export const apiLoginAuth     = (pin)           => post('/auth/login', { pin });
export const apiResetAuth     = ()             => post('/auth/reset', {});

// ─── SMS (Fast2SMS) ───────────────────────────────────────────────────────────

export const apiGetSmsConfig   = ()               => get('/sms/config');
export const apiSaveSmsConfig  = (apiKey)         => post('/sms/config', { apiKey });
export const apiSendDirectSms  = (phone, message) => post('/sms/send', { phone, message });


