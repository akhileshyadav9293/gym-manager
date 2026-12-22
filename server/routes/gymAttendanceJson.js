const express = require('express');
const { randomBytes, randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');
const { getMembershipStatus, isValidDate, today } = require('../lib/gymJsonLogic');
const { canAccessMember, scopeMembers } = require('../lib/memberAccess');

const router = express.Router();
const now = () => new Date().toISOString();
const pageSizeLimit = 100;
const qrRequests = new Map();

function localDate(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function getDateRange(query) {
  const currentDate = localDate(new Date());
  const from = String(query.from || `${currentDate.slice(0, 7)}-01`);
  const to = String(query.to || currentDate);
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return { error: 'A valid date range with from on or before to is required' };
  }
  return { from, to };
}

function getPage(query) {
  const page = Number(query.page || 1);
  const pageSize = Number(query.pageSize || 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > pageSizeLimit) {
    return { error: `Page must be positive and pageSize must be between 1 and ${pageSizeLimit}` };
  }
  return { page, pageSize };
}

function qrRateLimit(req, res, next) {
  const timestamp = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const limit = qrRequests.get(key);
  if (!limit || timestamp >= limit.resetAt) qrRequests.set(key, { count: 1, resetAt: timestamp + 60_000 });
  else if (limit.count >= 30) return res.status(429).json({ error: 'Too many QR requests. Please wait a minute and try again.' });
  else limit.count += 1;
  if (qrRequests.size > 5000) {
    for (const [address, entry] of qrRequests) if (timestamp >= entry.resetAt) qrRequests.delete(address);
  }
  return next();
}

function getMember(state, memberId) {
  return state.members.find(member => member.id === memberId && !member.deletedAt);
}

function publicMember(state, member) {
  if (!member) return null;
  const plan = state.membershipPlans.find(item => item.id === member.membershipPlanId);
  const result = {
    ...member,
    membershipPlanName: plan?.name || '',
    effectiveMembershipStatus: getMembershipStatus(member, state.subscriptions),
  };
  delete result.qrToken;
  return result;
}

function withAttendanceDetails(state, record) {
  const member = state.members.find(item => item.id === record.memberId);
  if (!member) return null;
  const plan = state.membershipPlans.find(item => item.id === member.membershipPlanId);
  return {
    ...record,
    memberName: member.name,
    memberPhone: member.phone,
    memberCode: member.memberCode || member.id,
    membershipPlanName: plan?.name || '',
  };
}

function checkIn(state, memberId, method = 'manual', user = null) {
  const member = getMember(state, memberId);
  if (!member) return { error: 'Member not found', status: 404 };
  if (!canAccessMember(user, member)) return { error: 'Member not found', status: 404 };
  const membershipStatus = getMembershipStatus(member, state.subscriptions, today());
  if (membershipStatus !== 'active') {
    const message = membershipStatus === 'suspended'
      ? 'This member is suspended'
      : membershipStatus === 'pending'
        ? `Membership starts on ${member.startDate || 'a future date'}`
        : `Membership expired on ${member.endDate || 'an earlier date'}`;
    return { error: message, status: 409 };
  }
  if (state.attendance.some(item => item.memberId === memberId && item.status === 'checked_in' && !item.checkOut)) {
    return { error: 'Member already has an active check-in', status: 409 };
  }
  const checkInAt = now();
  const attendance = {
    id: randomUUID(),
    memberId,
    date: localDate(new Date(checkInAt)),
    checkIn: checkInAt,
    checkOut: null,
    durationMinutes: null,
    attendanceMethod: method,
    status: 'checked_in',
    createdAt: checkInAt,
    updatedAt: checkInAt,
  };
  state.attendance.push(attendance);
  return { attendance: withAttendanceDetails(state, attendance), member: publicMember(state, member) };
}

function checkOut(state, attendanceId, user = null) {
  const attendance = state.attendance.find(item => item.id === attendanceId);
  if (!attendance) return { error: 'Attendance record not found', status: 404 };
  const member = getMember(state, attendance.memberId);
  if (!member || !canAccessMember(user, member)) return { error: 'Attendance record not found', status: 404 };
  if (attendance.status !== 'checked_in' || attendance.checkOut) {
    return { error: 'This attendance record has already been checked out', status: 409 };
  }
  const checkedInAt = Date.parse(attendance.checkIn);
  const checkedOutAt = Date.parse(now());
  if (!Number.isFinite(checkedInAt) || !Number.isFinite(checkedOutAt)) {
    return { error: 'Attendance timestamps are invalid', status: 409 };
  }
  attendance.checkOut = new Date(checkedOutAt).toISOString();
  attendance.durationMinutes = Math.max(0, Math.floor((checkedOutAt - checkedInAt) / 60_000));
  attendance.status = 'checked_out';
  attendance.updatedAt = attendance.checkOut;
  return { attendance: withAttendanceDetails(state, attendance) };
}

function filterAttendance(state, query, dateRange, user = null) {
  const search = String(query.search || '').trim().toLowerCase();
  const status = String(query.status || '');
  if (status && !['checked_in', 'checked_out'].includes(status)) return { error: 'Attendance status must be checked_in or checked_out' };
  const method = String(query.method || '');
  if (method && !['manual', 'qr'].includes(method)) return { error: 'Attendance method must be manual or qr' };
  if (query.date !== undefined && !dateRange && !isValidDate(String(query.date))) return { error: 'Date must be a valid YYYY-MM-DD date' };
  const rows = state.attendance.filter(record => {
    const member = getMember(state, record.memberId);
    if (!member || !canAccessMember(user, member)) return false;
    return (!dateRange || (record.date >= dateRange.from && record.date <= dateRange.to))
      && (dateRange || query.date === undefined || record.date === String(query.date))
      && (!query.memberId || record.memberId === String(query.memberId))
      && (!status || record.status === status)
      && (!method || record.attendanceMethod === method)
      && (!search || [member.name, member.phone, member.memberCode]
        .some(value => String(value || '').toLowerCase().includes(search)));
  });
  const sortBy = String(query.sortBy || 'checkIn');
  const sortOrder = String(query.sortOrder || 'desc').toLowerCase();
  const allowed = ['date', 'checkIn', 'memberName', 'duration', 'status'];
  if (!allowed.includes(sortBy) || !['asc', 'desc'].includes(sortOrder)) return { error: 'Sort field or direction is invalid' };
  const value = (record) => {
    if (sortBy === 'memberName') return String(getMember(state, record.memberId)?.name || '').toLowerCase();
    if (sortBy === 'duration') return Number(record.durationMinutes || 0);
    return String(record[sortBy] || '');
  };
  rows.sort((left, right) => {
    const a = value(left);
    const b = value(right);
    const comparison = typeof a === 'number' ? a - b : a.localeCompare(b);
    return (sortOrder === 'asc' ? comparison : -comparison) || String(left.id).localeCompare(String(right.id));
  });
  return { rows: rows.map(record => withAttendanceDetails(state, record)).filter(Boolean) };
}

function paginatedResult(rows, query) {
  const pageData = getPage(query);
  if (pageData.error) return pageData;
  const total = rows.length;
  return {
    items: rows.slice((pageData.page - 1) * pageData.pageSize, pageData.page * pageData.pageSize),
    total,
    page: pageData.page,
    pageSize: pageData.pageSize,
    totalPages: Math.ceil(total / pageData.pageSize),
  };
}

async function qrMember(req, res, mode) {
  const qrToken = String(req.body.qrToken || '');
  if (!qrToken || qrToken.length > 256) return res.status(400).json({ error: 'A valid member QR token is required' });
  try {
    const result = await updateState(state => {
      const member = state.members.find(item => item.qrToken === qrToken && !item.deletedAt);
      if (!member) return { error: 'Member QR code not recognized', status: 404 };
      if (!canAccessMember(req.auth, member)) return { error: 'Member not found', status: 404 };
      const active = state.attendance.find(item => item.memberId === member.id && item.status === 'checked_in' && !item.checkOut);
      if (mode === 'check-out' || (mode === 'scan' && active)) {
        if (!active) return { error: 'This member has no active check-in', status: 409 };
        const checkedOut = checkOut(state, active.id, req.auth);
        return checkedOut.error ? checkedOut : { ...checkedOut, member: publicMember(state, member), action: 'checked_out' };
      }
      const checkedIn = checkIn(state, member.id, 'qr', req.auth);
      return checkedIn.error ? checkedIn : { ...checkedIn, action: 'checked_in' };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(result.action === 'checked_in' ? 201 : 200).json(result);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

router.get('/stats', async (req, res) => {
  const date = String(req.query.date || today());
  if (!isValidDate(date)) return res.status(400).json({ error: 'Date must be a valid YYYY-MM-DD date' });
  try {
    const state = await readState();
    const members = scopeMembers(req.auth, state.members.filter(member => !member.deletedAt));
    const visibleMemberIds = new Set(members.map(member => member.id));
    const activeMembers = members.filter(member => getMembershipStatus(member, state.subscriptions, date) === 'active');
    const todayRows = state.attendance.filter(record => record.date === date && visibleMemberIds.has(record.memberId));
    const checkedInIds = new Set(todayRows.map(record => record.memberId));
    res.json({
      date,
      todaysCheckIns: todayRows.length,
      currentlyInside: state.attendance.filter(record => visibleMemberIds.has(record.memberId) && record.status === 'checked_in' && !record.checkOut).length,
      membersNotCheckedIn: activeMembers.filter(member => !checkedInIds.has(member.id)).length,
      totalVisitsThisMonth: state.attendance.filter(record => visibleMemberIds.has(record.memberId) && String(record.date).startsWith(date.slice(0, 7))).length,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/today', async (req, res) => {
  const date = String(req.query.date || today());
  if (!isValidDate(date)) return res.status(400).json({ error: 'Date must be a valid YYYY-MM-DD date' });
  try {
    const state = await readState();
    const filtered = filterAttendance(state, req.query, { from: date, to: date }, req.auth);
    if (filtered.error) return res.status(400).json({ error: filtered.error });
    const result = paginatedResult(filtered.rows, req.query);
    if (result.error) return res.status(400).json({ error: result.error });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/history/export', async (req, res) => {
  const dateRange = getDateRange(req.query);
  if (dateRange.error) return res.status(400).json({ error: dateRange.error });
  try {
    const state = await readState();
    const filtered = filterAttendance(state, req.query, dateRange, req.auth);
    if (filtered.error) return res.status(400).json({ error: filtered.error });
    const columns = [
      ['Member ID', 'memberCode'], ['Member Name', 'memberName'], ['Mobile Number', 'memberPhone'],
      ['Date', 'date'], ['Check-in', 'checkIn'], ['Check-out', 'checkOut'],
      ['Duration Minutes', 'durationMinutes'], ['Method', 'attendanceMethod'], ['Status', 'status'],
    ];
    const csvValue = value => {
      const text = String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      columns.map(([label]) => csvValue(label)).join(','),
      ...filtered.rows.map(item => columns.map(([, key]) => csvValue(item[key])).join(',')),
    ].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${dateRange.from}-${dateRange.to}.csv"`);
    res.send(`\uFEFF${csv}`);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/history', async (req, res) => {
  const dateRange = getDateRange(req.query);
  if (dateRange.error) return res.status(400).json({ error: dateRange.error });
  try {
    const state = await readState();
    const filtered = filterAttendance(state, req.query, dateRange, req.auth);
    if (filtered.error) return res.status(400).json({ error: filtered.error });
    const result = paginatedResult(filtered.rows, req.query);
    if (result.error) return res.status(400).json({ error: result.error });
    res.json({ ...result, from: dateRange.from, to: dateRange.to });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/reports', async (req, res) => {
  const dateRange = getDateRange(req.query);
  if (dateRange.error) return res.status(400).json({ error: dateRange.error });
  const lowAttendanceThreshold = Number(req.query.lowAttendanceThreshold || 2);
  const inactiveDays = Number(req.query.inactiveDays || 30);
  const timezoneOffsetMinutes = Number(req.query.timezoneOffsetMinutes || 0);
  if (!Number.isInteger(lowAttendanceThreshold) || lowAttendanceThreshold < 0 || lowAttendanceThreshold > 100) {
    return res.status(400).json({ error: 'Low attendance threshold must be between 0 and 100' });
  }
  if (!Number.isInteger(inactiveDays) || inactiveDays < 1 || inactiveDays > 365) {
    return res.status(400).json({ error: 'Inactive days must be between 1 and 365' });
  }
  if (!Number.isInteger(timezoneOffsetMinutes) || timezoneOffsetMinutes < -840 || timezoneOffsetMinutes > 840) {
    return res.status(400).json({ error: 'Timezone offset must be between -840 and 840 minutes' });
  }
  try {
    const state = await readState();
    const members = scopeMembers(req.auth, state.members.filter(member => !member.deletedAt));
    const visibleMemberIds = new Set(members.map(member => member.id));
    const attendance = state.attendance.filter(record => visibleMemberIds.has(record.memberId)
      && record.date >= dateRange.from && record.date <= dateRange.to);
    const visitsByDate = new Map();
    const visitsByMember = new Map();
    const lastVisitByMember = new Map();
    const peakVisitsByHour = new Map();
    for (const record of state.attendance.filter(item => visibleMemberIds.has(item.memberId))) {
      const latest = lastVisitByMember.get(record.memberId);
      if (!latest || record.date > latest) lastVisitByMember.set(record.memberId, record.date);
    }
    for (const record of attendance) {
      visitsByDate.set(record.date, (visitsByDate.get(record.date) || 0) + 1);
      visitsByMember.set(record.memberId, (visitsByMember.get(record.memberId) || 0) + 1);
      const timestamp = Date.parse(record.checkIn);
      if (Number.isFinite(timestamp)) {
        const hour = new Date(timestamp - timezoneOffsetMinutes * 60_000).getUTCHours();
        peakVisitsByHour.set(hour, (peakVisitsByHour.get(hour) || 0) + 1);
      }
    }
    const dailyVisits = [...visitsByDate.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([date, visits]) => ({ date, visits }));
    const totalVisits = attendance.length;
    const dayCount = Math.floor((Date.parse(`${dateRange.to}T00:00:00.000Z`) - Date.parse(`${dateRange.from}T00:00:00.000Z`)) / 86_400_000) + 1;
    const activeMembers = members.filter(member => getMembershipStatus(member, state.subscriptions) === 'active');
    const allVisibleMembers = new Map(members.map(member => [member.id, member]));
    const mostFrequentVisitors = [...visitsByMember.entries()]
      .map(([memberId, visits]) => {
        const member = allVisibleMembers.get(memberId) || {};
        return { id: memberId, name: member.name || '', phone: member.phone || '', memberCode: member.memberCode || memberId, visits };
      })
      .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name))
      .slice(0, 10);
    const lowAttendance = activeMembers.map(member => ({
      id: member.id, name: member.name, phone: member.phone, memberCode: member.memberCode || member.id,
      visits: visitsByMember.get(member.id) || 0,
    })).filter(member => member.visits <= lowAttendanceThreshold)
      .sort((a, b) => a.visits - b.visits || a.name.localeCompare(b.name)).slice(0, 20);
    const cutoff = new Date(`${dateRange.to}T00:00:00.000Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - inactiveDays);
    const cutoffDate = cutoff.toISOString().slice(0, 10);
    const notVisitedRecently = activeMembers.map(member => ({
      id: member.id, name: member.name, phone: member.phone, memberCode: member.memberCode || member.id,
      lastVisitDate: lastVisitByMember.get(member.id) || null,
    })).filter(member => !member.lastVisitDate || member.lastVisitDate <= cutoffDate)
      .sort((a, b) => String(a.lastVisitDate || '').localeCompare(String(b.lastVisitDate || ''))).slice(0, 20);
    const peakHours = [...peakVisitsByHour.entries()].map(([hour, visits]) => ({ hour, visits }))
      .sort((a, b) => b.visits - a.visits || a.hour - b.hour).slice(0, 5);
    res.json({
      from: dateRange.from, to: dateRange.to, totalVisits,
      averageDailyVisits: dayCount ? Math.round(totalVisits / dayCount * 100) / 100 : 0,
      dailyVisits, mostFrequentVisitors, lowAttendance, notVisitedRecently, peakHours,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/member/:memberId', async (req, res) => {
  const pageData = getPage(req.query);
  if (pageData.error) return res.status(400).json({ error: pageData.error });
  try {
    const state = await readState();
    const member = getMember(state, req.params.memberId);
    if (!member || !canAccessMember(req.auth, member)) return res.status(404).json({ error: 'Member not found' });
    const rows = state.attendance.filter(record => record.memberId === member.id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.checkIn).localeCompare(String(a.checkIn)))
      .map(record => withAttendanceDetails(state, record));
    res.json(paginatedResult(rows, req.query));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/check-in', async (req, res) => {
  const memberId = String(req.body.memberId || '');
  if (!memberId) return res.status(400).json({ error: 'Member is required' });
  try {
    const result = await updateState(state => checkIn(state, memberId, 'manual', req.auth));
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/check-out', async (req, res) => {
  const attendanceId = String(req.body.attendanceId || '');
  if (!attendanceId) return res.status(400).json({ error: 'Attendance record is required' });
  try {
    const result = await updateState(state => checkOut(state, attendanceId, req.auth));
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/qr/generate', qrRateLimit, async (req, res) => {
  const memberId = String(req.body.memberId || '');
  if (!memberId) return res.status(400).json({ error: 'Member is required' });
  try {
    const result = await updateState(state => {
      const member = getMember(state, memberId);
      if (!member) return null;
      member.qrToken = randomBytes(32).toString('hex');
      member.updatedAt = now();
      return member.qrToken;
    });
    if (!result) return res.status(404).json({ error: 'Member not found' });
    res.status(201).json({ qrToken: result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/qr/check-in', qrRateLimit, (req, res) => qrMember(req, res, 'check-in'));
router.post('/qr/check-out', qrRateLimit, (req, res) => qrMember(req, res, 'check-out'));
router.post('/qr/scan', qrRateLimit, (req, res) => qrMember(req, res, 'scan'));

router.get('/', async (req, res) => {
  if (!req.query.date) return res.status(400).json({ error: 'A date in YYYY-MM-DD format is required' });
  try {
    const state = await readState();
    const filtered = filterAttendance(state, req.query, null, req.auth);
    if (filtered.error) return res.status(400).json({ error: filtered.error });
    res.json(filtered.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const memberId = String(req.body.memberId || '');
  if (!memberId) return res.status(400).json({ error: 'Member is required' });
  try {
    const result = await updateState(state => checkIn(state, memberId, 'manual', req.auth));
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.attendance);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/scan', qrRateLimit, (req, res) => qrMember(req, res, 'scan'));

router.patch('/:id/checkout', async (req, res) => {
  try {
    const result = await updateState(state => checkOut(state, req.params.id, req.auth));
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result.attendance);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
