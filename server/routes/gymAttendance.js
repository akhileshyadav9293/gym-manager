const express = require('express');
const { randomBytes, randomUUID } = require('crypto');
const { db, toArr } = require('../db/database');
const { getMembershipStatus } = require('../lib/gymMembers');

const router = express.Router();
const now = () => new Date().toISOString();
const localDate = date => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
].join('-');
const today = () => localDate(new Date());
const qrRequests = new Map();
const pageSizeLimit = 100;
const attendanceSelect = `SELECT a.*,
    m.name AS memberName,
    m.phone AS memberPhone,
    COALESCE(NULLIF(m.memberCode, ''), m.id) AS memberCode,
    p.name AS membershipPlanName
  FROM gym_attendance a
  JOIN gym_members m ON m.id = a.memberId
  LEFT JOIN gym_plans p ON p.id = m.membershipPlanId`;

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function getDateRange(query) {
  const currentDate = today();
  const startOfMonth = `${currentDate.slice(0, 7)}-01`;
  const from = String(query.from || startOfMonth);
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
  if (!limit || timestamp >= limit.resetAt) {
    qrRequests.set(key, { count: 1, resetAt: timestamp + 60_000 });
  } else if (limit.count >= 30) {
    return res.status(429).json({ error: 'Too many QR requests. Please wait a minute and try again.' });
  } else {
    limit.count += 1;
  }

  if (qrRequests.size > 5000) {
    for (const [address, entry] of qrRequests) {
      if (timestamp >= entry.resetAt) qrRequests.delete(address);
    }
  }
  return next();
}

async function findMember(memberId) {
  const result = await db.execute({
    sql: `SELECT m.id, m.name, m.phone, m.memberCode, m.status, m.startDate, m.endDate,
            m.membershipPlanId, m.deletedAt, p.name AS membershipPlanName
          FROM gym_members m
          LEFT JOIN gym_plans p ON p.id = m.membershipPlanId
          WHERE m.id = ? AND m.deletedAt IS NULL`,
    args: [memberId],
  });
  return toArr(result.rows)[0];
}

async function findMemberByQrToken(qrToken) {
  const result = await db.execute({
    sql: 'SELECT id FROM gym_members WHERE qrToken = ? AND deletedAt IS NULL',
    args: [qrToken],
  });
  return toArr(result.rows)[0];
}

async function findActiveAttendance(memberId) {
  const result = await db.execute({
    sql: `${attendanceSelect}
          WHERE a.memberId = ? AND a.status = 'checked_in' AND a.checkOut IS NULL
          ORDER BY a.checkIn DESC LIMIT 1`,
    args: [memberId],
  });
  return toArr(result.rows)[0];
}

async function findAttendance(attendanceId) {
  const result = await db.execute({
    sql: `${attendanceSelect} WHERE a.id = ?`,
    args: [attendanceId],
  });
  return toArr(result.rows)[0];
}

async function checkIn(memberId, method = 'manual') {
  const member = await findMember(memberId);
  if (!member) return { error: 'Member not found', status: 404 };

  const membershipStatus = getMembershipStatus(member, today());
  if (membershipStatus !== 'active') {
    const message = membershipStatus === 'suspended'
      ? 'This member is suspended'
      : membershipStatus === 'pending'
        ? `Membership starts on ${member.startDate || 'a future date'}`
        : `Membership expired on ${member.endDate || 'an earlier date'}`;
    return { error: message, status: 409 };
  }

  const checkInAt = now();
  const checkInDate = localDate(new Date(checkInAt));
  const attendanceId = randomUUID();
  try {
    const inserted = await db.execute({
      sql: `INSERT INTO gym_attendance
              (id, memberId, date, checkIn, attendanceMethod, status, createdAt, updatedAt)
            SELECT ?, m.id, ?, ?, ?, 'checked_in', ?, ?
            FROM gym_members m
            WHERE m.id = ? AND m.deletedAt IS NULL
              AND COALESCE(LOWER(m.status), 'active') NOT IN ('suspended', 'paused', 'pending')
              AND (COALESCE(m.startDate, '') = '' OR m.startDate <= ?)
              AND (COALESCE(m.endDate, '') = '' OR m.endDate >= ?)`,
      args: [
        attendanceId,
        checkInDate,
        checkInAt,
        method,
        checkInAt,
        checkInAt,
        member.id,
        checkInDate,
        checkInDate,
      ],
    });
    if (!inserted.rowsAffected) {
      const currentMember = await findMember(member.id);
      if (!currentMember) return { error: 'Member not found', status: 404 };
      const currentStatus = getMembershipStatus(currentMember, checkInDate);
      const message = currentStatus === 'suspended'
        ? 'This member is suspended'
        : currentStatus === 'pending'
          ? `Membership starts on ${currentMember.startDate || 'a future date'}`
          : currentStatus === 'expired'
            ? `Membership expired on ${currentMember.endDate || 'an earlier date'}`
            : 'Membership eligibility changed. Please try again.';
      return { error: message, status: 409 };
    }
  } catch (err) {
    const activeAttendance = await findActiveAttendance(member.id);
    if (activeAttendance) return { error: 'Member already has an active check-in', status: 409 };
    throw err;
  }

  const attendance = await findAttendance(attendanceId);
  return { attendance, member: { ...member, membershipStatus } };
}

async function checkOut(attendanceId) {
  const checkOutAt = now();
  const existing = await findAttendance(attendanceId);
  if (!existing) return { error: 'Attendance record not found', status: 404 };
  if (existing.status !== 'checked_in' || existing.checkOut !== null) {
    return { error: 'This attendance record has already been checked out', status: 409 };
  }

  const checkInTime = Date.parse(existing.checkIn);
  const checkOutTime = Date.parse(checkOutAt);
  if (!Number.isFinite(checkInTime) || !Number.isFinite(checkOutTime)) {
    return { error: 'Attendance timestamps are invalid', status: 409 };
  }
  const durationMinutes = Math.max(0, Math.floor((checkOutTime - checkInTime) / 60_000));
  const updated = await db.execute({
    sql: `UPDATE gym_attendance
          SET checkOut = ?, durationMinutes = ?, status = 'checked_out', updatedAt = ?
          WHERE id = ? AND status = 'checked_in' AND checkOut IS NULL`,
    args: [checkOutAt, durationMinutes, checkOutAt, attendanceId],
  });
  if (!updated.rowsAffected) {
    const current = await findAttendance(attendanceId);
    if (!current) return { error: 'Attendance record not found', status: 404 };
    return { error: 'This attendance record has already been checked out', status: 409 };
  }
  return { attendance: await findAttendance(attendanceId) };
}

function buildFilters(query, dateRange) {
  const conditions = ['m.deletedAt IS NULL'];
  const args = [];
  if (dateRange) {
    conditions.push('a.date >= ?', 'a.date <= ?');
    args.push(dateRange.from, dateRange.to);
  } else if (query.date !== undefined) {
    const date = String(query.date);
    if (!isValidDate(date)) return { error: 'Date must be a valid YYYY-MM-DD date' };
    conditions.push('a.date = ?');
    args.push(date);
  }

  const search = String(query.search || '').trim();
  if (search) {
    conditions.push('(m.name LIKE ? OR m.phone LIKE ? OR m.memberCode LIKE ?)');
    const pattern = `%${search}%`;
    args.push(pattern, pattern, pattern);
  }
  if (query.memberId) {
    conditions.push('a.memberId = ?');
    args.push(String(query.memberId));
  }
  const status = String(query.status || '');
  if (status && !['checked_in', 'checked_out'].includes(status)) {
    return { error: 'Attendance status must be checked_in or checked_out' };
  }
  if (status) {
    conditions.push('a.status = ?');
    args.push(status);
  }
  const method = String(query.method || '');
  if (method && !['manual', 'qr'].includes(method)) {
    return { error: 'Attendance method must be manual or qr' };
  }
  if (method) {
    conditions.push('a.attendanceMethod = ?');
    args.push(method);
  }
  const sortColumns = {
    date: 'a.date',
    checkIn: 'a.checkIn',
    memberName: 'LOWER(m.name)',
    duration: 'COALESCE(a.durationMinutes, 0)',
    status: 'a.status',
  };
  const sortBy = String(query.sortBy || 'checkIn');
  const sortOrder = String(query.sortOrder || 'desc').toLowerCase();
  if (!sortColumns[sortBy] || !['asc', 'desc'].includes(sortOrder)) {
    return { error: 'Sort field or direction is invalid' };
  }
  return { where: conditions.join(' AND '), args, orderBy: `${sortColumns[sortBy]} ${sortOrder}, a.id ASC` };
}

async function listAttendance(query, dateRange, pagination = true) {
  const filters = buildFilters(query, dateRange);
  if (filters.error) return { error: filters.error };
  const countResult = await db.execute({
    sql: `SELECT COUNT(*) AS total FROM gym_attendance a
          JOIN gym_members m ON m.id = a.memberId
          WHERE ${filters.where}`,
    args: filters.args,
  });
  if (!pagination) {
    const result = await db.execute({
      sql: `${attendanceSelect} WHERE ${filters.where} ORDER BY ${filters.orderBy}`,
      args: filters.args,
    });
    return { items: toArr(result.rows), total: Number(countResult.rows[0].total) };
  }

  const pageData = getPage(query);
  if (pageData.error) return { error: pageData.error };
  const result = await db.execute({
    sql: `${attendanceSelect} WHERE ${filters.where}
          ORDER BY ${filters.orderBy} LIMIT ? OFFSET ?`,
    args: [...filters.args, pageData.pageSize, (pageData.page - 1) * pageData.pageSize],
  });
  const total = Number(countResult.rows[0].total);
  return {
    items: toArr(result.rows),
    total,
    page: pageData.page,
    pageSize: pageData.pageSize,
    totalPages: Math.ceil(total / pageData.pageSize),
  };
}

async function sendQrCheckIn(req, res, method = 'qr') {
  const qrToken = String(req.body.qrToken || '');
  if (!qrToken || qrToken.length > 256) {
    return res.status(400).json({ error: 'A valid member QR token is required' });
  }
  try {
    const member = await findMemberByQrToken(qrToken);
    if (!member) return res.status(404).json({ error: 'Member QR code not recognized' });
    const result = await checkIn(member.id, method);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(201).json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

async function sendQrCheckOut(req, res) {
  const qrToken = String(req.body.qrToken || '');
  if (!qrToken || qrToken.length > 256) {
    return res.status(400).json({ error: 'A valid member QR token is required' });
  }
  try {
    const member = await findMemberByQrToken(qrToken);
    if (!member) return res.status(404).json({ error: 'Member QR code not recognized' });
    const attendance = await findActiveAttendance(member.id);
    if (!attendance) return res.status(409).json({ error: 'This member has no active check-in' });
    const result = await checkOut(attendance.id);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json({ ...result, memberId: member.id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

router.get('/stats', async (req, res) => {
  const date = String(req.query.date || today());
  if (!isValidDate(date)) return res.status(400).json({ error: 'Date must be a valid YYYY-MM-DD date' });
  try {
    const month = date.slice(0, 7);
    const [membersResult, todayResult, insideResult, monthResult] = await Promise.all([
      db.execute('SELECT id, status, startDate, endDate FROM gym_members WHERE deletedAt IS NULL'),
      db.execute({
        sql: 'SELECT memberId FROM gym_attendance WHERE date = ?',
        args: [date],
      }),
      db.execute("SELECT COUNT(*) AS total FROM gym_attendance WHERE status = 'checked_in' AND checkOut IS NULL"),
      db.execute({
        sql: "SELECT COUNT(*) AS total FROM gym_attendance WHERE substr(date, 1, 7) = ?",
        args: [month],
      }),
    ]);
    const activeMembers = toArr(membersResult.rows)
      .filter(member => getMembershipStatus(member, date) === 'active');
    const activeMemberIds = new Set(activeMembers.map(member => member.id));
    const checkedInIds = new Set(toArr(todayResult.rows).map(row => row.memberId));
    const visitorsWithActiveMembership = [...activeMemberIds].filter(id => checkedInIds.has(id)).length;
    res.json({
      date,
      todaysCheckIns: toArr(todayResult.rows).length,
      currentlyInside: Number(insideResult.rows[0].total || 0),
      membersNotCheckedIn: activeMembers.length - visitorsWithActiveMembership,
      totalVisitsThisMonth: Number(monthResult.rows[0].total || 0),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/today', async (req, res) => {
  const date = String(req.query.date || today());
  if (!isValidDate(date)) return res.status(400).json({ error: 'Date must be a valid YYYY-MM-DD date' });
  try {
    const result = await listAttendance(req.query, { from: date, to: date });
    if (result.error) return res.status(400).json({ error: result.error });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/history/export', async (req, res) => {
  const dateRange = getDateRange(req.query);
  if (dateRange.error) return res.status(400).json({ error: dateRange.error });
  try {
    const result = await listAttendance(req.query, dateRange, false);
    if (result.error) return res.status(400).json({ error: result.error });
    const columns = [
      ['Member ID', 'memberCode'],
      ['Member Name', 'memberName'],
      ['Mobile Number', 'memberPhone'],
      ['Date', 'date'],
      ['Check-in', 'checkIn'],
      ['Check-out', 'checkOut'],
      ['Duration Minutes', 'durationMinutes'],
      ['Method', 'attendanceMethod'],
      ['Status', 'status'],
    ];
    const csvValue = value => {
      const text = String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      columns.map(([label]) => csvValue(label)).join(','),
      ...result.items.map(item => columns.map(([, key]) => csvValue(item[key])).join(',')),
    ].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${dateRange.from}-${dateRange.to}.csv"`);
    res.send(`\uFEFF${csv}`);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/history', async (req, res) => {
  const dateRange = getDateRange(req.query);
  if (dateRange.error) return res.status(400).json({ error: dateRange.error });
  try {
    const result = await listAttendance(req.query, dateRange);
    if (result.error) return res.status(400).json({ error: result.error });
    res.json({ ...result, from: dateRange.from, to: dateRange.to });
  } catch (err) {
    res.status(500).json({ error: err.message });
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
    const [dailyResult, frequentResult, visitCountResult, memberResult, latestResult, peakResult] = await Promise.all([
      db.execute({
        sql: `SELECT date, COUNT(*) AS visits FROM gym_attendance
              WHERE date >= ? AND date <= ? GROUP BY date ORDER BY date`,
        args: [dateRange.from, dateRange.to],
      }),
      db.execute({
        sql: `SELECT m.id, m.name, m.phone, COALESCE(NULLIF(m.memberCode, ''), m.id) AS memberCode,
                COUNT(*) AS visits
              FROM gym_attendance a JOIN gym_members m ON m.id = a.memberId
              WHERE a.date >= ? AND a.date <= ? AND m.deletedAt IS NULL
              GROUP BY m.id, m.name, m.phone, m.memberCode
              ORDER BY visits DESC, LOWER(m.name) ASC LIMIT 10`,
        args: [dateRange.from, dateRange.to],
      }),
      db.execute({
        sql: `SELECT memberId, COUNT(*) AS visits FROM gym_attendance
              WHERE date >= ? AND date <= ? GROUP BY memberId`,
        args: [dateRange.from, dateRange.to],
      }),
      db.execute('SELECT id, name, phone, memberCode, status, startDate, endDate FROM gym_members WHERE deletedAt IS NULL'),
      db.execute('SELECT memberId, MAX(date) AS lastVisitDate FROM gym_attendance GROUP BY memberId'),
      db.execute({
        sql: 'SELECT checkIn FROM gym_attendance WHERE date >= ? AND date <= ?',
        args: [dateRange.from, dateRange.to],
      }),
    ]);
    const dailyVisits = toArr(dailyResult.rows).map(row => ({ date: row.date, visits: Number(row.visits) }));
    const totalVisits = dailyVisits.reduce((sum, row) => sum + row.visits, 0);
    const dayCount = Math.floor(
      (Date.parse(`${dateRange.to}T00:00:00.000Z`) - Date.parse(`${dateRange.from}T00:00:00.000Z`)) / 86_400_000,
    ) + 1;
    const lastVisitByMember = new Map(toArr(latestResult.rows).map(row => [row.memberId, row.lastVisitDate]));
    const members = toArr(memberResult.rows)
      .filter(member => getMembershipStatus(member, today()) === 'active');
    const visitCounts = new Map(toArr(visitCountResult.rows).map(row => [row.memberId, Number(row.visits)]));
    const lowAttendance = members
      .map(member => ({ ...member, visits: visitCounts.get(member.id) || 0 }))
      .filter(member => member.visits <= lowAttendanceThreshold)
      .sort((left, right) => left.visits - right.visits || left.name.localeCompare(right.name))
      .slice(0, 20);
    const inactiveCutoff = new Date(`${dateRange.to}T00:00:00.000Z`);
    inactiveCutoff.setUTCDate(inactiveCutoff.getUTCDate() - inactiveDays);
    const cutoffDate = inactiveCutoff.toISOString().slice(0, 10);
    const peakVisitsByHour = new Map();
    for (const visit of toArr(peakResult.rows)) {
      const timestamp = Date.parse(visit.checkIn);
      if (!Number.isFinite(timestamp)) continue;
      const hour = new Date(timestamp - timezoneOffsetMinutes * 60_000).getUTCHours();
      peakVisitsByHour.set(hour, (peakVisitsByHour.get(hour) || 0) + 1);
    }
    const peakHours = [...peakVisitsByHour.entries()]
      .map(([hour, visits]) => ({ hour, visits }))
      .sort((left, right) => right.visits - left.visits || left.hour - right.hour)
      .slice(0, 5);
    const notVisitedRecently = members
      .map(member => ({ ...member, lastVisitDate: lastVisitByMember.get(member.id) || null }))
      .filter(member => !member.lastVisitDate || member.lastVisitDate <= cutoffDate)
      .sort((left, right) => String(left.lastVisitDate || '').localeCompare(String(right.lastVisitDate || '')))
      .slice(0, 20);

    res.json({
      from: dateRange.from,
      to: dateRange.to,
      totalVisits,
      averageDailyVisits: dayCount ? Math.round((totalVisits / dayCount) * 100) / 100 : 0,
      dailyVisits,
      mostFrequentVisitors: toArr(frequentResult.rows),
      lowAttendance,
      notVisitedRecently,
      peakHours,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/member/:memberId', async (req, res) => {
  try {
    const member = await findMember(req.params.memberId);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const pageData = getPage(req.query);
    if (pageData.error) return res.status(400).json({ error: pageData.error });
    const [countResult, attendanceResult] = await Promise.all([
      db.execute({
        sql: 'SELECT COUNT(*) AS total FROM gym_attendance WHERE memberId = ?',
        args: [member.id],
      }),
      db.execute({
        sql: `${attendanceSelect} WHERE a.memberId = ? ORDER BY a.date DESC, a.checkIn DESC LIMIT ? OFFSET ?`,
        args: [member.id, pageData.pageSize, (pageData.page - 1) * pageData.pageSize],
      }),
    ]);
    const total = Number(countResult.rows[0].total);
    res.json({
      items: toArr(attendanceResult.rows),
      total,
      page: pageData.page,
      pageSize: pageData.pageSize,
      totalPages: Math.ceil(total / pageData.pageSize),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/check-in', async (req, res) => {
  const memberId = String(req.body.memberId || '');
  if (!memberId) return res.status(400).json({ error: 'Member is required' });
  try {
    const result = await checkIn(memberId);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/check-out', async (req, res) => {
  const attendanceId = String(req.body.attendanceId || '');
  if (!attendanceId) return res.status(400).json({ error: 'Attendance record is required' });
  try {
    const result = await checkOut(attendanceId);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/qr/generate', qrRateLimit, async (req, res) => {
  const memberId = String(req.body.memberId || '');
  if (!memberId) return res.status(400).json({ error: 'Member is required' });
  try {
    const member = await findMember(memberId);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const qrToken = randomBytes(32).toString('hex');
    const updatedAt = now();
    const update = await db.execute({
      sql: 'UPDATE gym_members SET qrToken = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL',
      args: [qrToken, updatedAt, member.id],
    });
    if (!update.rowsAffected) return res.status(404).json({ error: 'Member not found' });
    res.status(201).json({ qrToken });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/qr/check-in', qrRateLimit, (req, res) => sendQrCheckIn(req, res));
router.post('/qr/check-out', qrRateLimit, (req, res) => sendQrCheckOut(req, res));

router.post('/qr/scan', qrRateLimit, async (req, res) => {
  const qrToken = String(req.body.qrToken || '');
  if (!qrToken || qrToken.length > 256) return res.status(400).json({ error: 'A valid member QR token is required' });
  try {
    const member = await findMemberByQrToken(qrToken);
    if (!member) return res.status(404).json({ error: 'Member QR code not recognized' });
    const activeAttendance = await findActiveAttendance(member.id);
    if (activeAttendance) {
      const result = await checkOut(activeAttendance.id);
      if (result.error) return res.status(result.status).json({ error: result.error });
      return res.json({ ...result, member: await findMember(member.id), action: 'checked_out' });
    }
    const result = await checkIn(member.id, 'qr');
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(201).json({ ...result, action: 'checked_in' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/', async (req, res) => {
  if (!req.query.date) return res.status(400).json({ error: 'A date in YYYY-MM-DD format is required' });
  try {
    const result = await listAttendance(req.query, null, false);
    if (result.error) return res.status(400).json({ error: result.error });
    res.json(result.items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const memberId = String(req.body.memberId || '');
  if (!memberId) return res.status(400).json({ error: 'Member is required' });
  try {
    const result = await checkIn(memberId);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.attendance);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/scan', qrRateLimit, async (req, res) => {
  const qrToken = String(req.body.qrToken || '');
  if (!qrToken || qrToken.length > 256) return res.status(400).json({ error: 'A valid member QR token is required' });
  try {
    const member = await findMemberByQrToken(qrToken);
    if (!member) return res.status(404).json({ error: 'Member QR code not recognized' });
    const activeAttendance = await findActiveAttendance(member.id);
    if (activeAttendance) {
      const result = await checkOut(activeAttendance.id);
      if (result.error) return res.status(result.status).json({ error: result.error });
      return res.json({ ...result, member: await findMember(member.id), action: 'checked_out' });
    }
    const result = await checkIn(member.id, 'qr');
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(201).json({ ...result, action: 'checked_in' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/checkout', async (req, res) => {
  try {
    const result = await checkOut(req.params.id);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json(result.attendance);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
