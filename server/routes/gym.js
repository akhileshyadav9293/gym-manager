const express = require('express');
const { randomUUID } = require('crypto');
const { db, toArr } = require('../db/database');
const { getMembershipStatus } = require('../lib/gymMembers');

const router = express.Router();
const now = () => new Date().toISOString();
const weekdayAliases = [
  ['sun', 'sunday'],
  ['mon', 'monday'],
  ['tue', 'tuesday'],
  ['wed', 'wednesday'],
  ['thu', 'thur', 'thurs', 'thursday'],
  ['fri', 'friday'],
  ['sat', 'saturday'],
];
const resources = {
  members: {
    table: 'gym_members',
    fields: ['name', 'phone', 'email', 'membershipPlanId', 'startDate', 'endDate', 'status', 'trainerId', 'emergencyContact', 'notes'],
    required: ['name'],
    usageChecks: [
      { table: 'payments', field: 'customerId' },
      { table: 'gym_attendance', field: 'memberId' },
    ],
  },
  plans: {
    table: 'gym_plans',
    fields: ['name', 'durationDays', 'price', 'description', 'active'],
    required: ['name'],
    usageChecks: [{ table: 'gym_members', field: 'membershipPlanId' }],
  },
  trainers: {
    table: 'gym_trainers',
    fields: ['name', 'phone', 'email', 'specialization', 'status', 'notes'],
    required: ['name'],
    usageChecks: [
      { table: 'gym_members', field: 'trainerId' },
      { table: 'gym_classes', field: 'trainerId' },
    ],
  },
  classes: {
    table: 'gym_classes',
    fields: ['name', 'trainerId', 'schedule', 'capacity', 'room', 'status'],
    required: ['name'],
  },
  equipment: {
    table: 'gym_equipment',
    fields: ['name', 'category', 'quantity', 'condition', 'purchaseDate', 'notes'],
    required: ['name'],
  },
};

function getResource(name) {
  return resources[name];
}

function getFields(resource, body) {
  return resource.fields.filter(field => body[field] !== undefined);
}

function hasRequiredFields(resource, body) {
  return resource.required.every(field => String(body[field] || '').trim());
}

function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function isScheduledOnDate(schedule, date) {
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const aliases = weekdayAliases[weekday].join('|');
  return new RegExp(`\\b(?:${aliases})\\b`, 'i').test(String(schedule || ''));
}

async function checkIn(memberId, date) {
  const memberResult = await db.execute({
    sql: 'SELECT id, name, status, startDate, endDate, deletedAt FROM gym_members WHERE id = ? AND deletedAt IS NULL',
    args: [memberId],
  });
  const member = toArr(memberResult.rows)[0];
  if (!member) return { error: 'Member not found', status: 404 };
  const membershipStatus = getMembershipStatus(member, date);
  if (membershipStatus !== 'active') {
    const message = membershipStatus === 'suspended'
      ? 'This member is suspended'
      : membershipStatus === 'pending'
        ? `Membership starts on ${member.startDate || 'a future date'}`
        : `Membership expired on ${member.endDate || 'an earlier date'}`;
    return { error: message, status: 409 };
  }
  if (member.startDate && member.startDate > date) {
    return { error: `Membership starts on ${member.startDate}`, status: 409 };
  }
  if (member.endDate && member.endDate < date) {
    return { error: `Membership expired on ${member.endDate}`, status: 409 };
  }

  const id = randomUUID();
  const inserted = await db.execute({
    sql: `INSERT INTO gym_attendance (id, memberId, date, checkIn, status)
          VALUES (?, ?, ?, ?, 'present')
          ON CONFLICT(memberId, date) DO NOTHING`,
    args: [id, memberId, date, now()],
  });
  const attendanceResult = await db.execute({
    sql: 'SELECT * FROM gym_attendance WHERE memberId = ? AND date = ?',
    args: [memberId, date],
  });
  return {
    attendance: toArr(attendanceResult.rows)[0],
    member,
    alreadyPresent: inserted.rowsAffected === 0,
  };
}

function validDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''));
}

router.get('/dashboard', async (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  if (!validDate(date)) {
    return res.status(400).json({ error: 'A date in YYYY-MM-DD format is required' });
  }

  const month = date.slice(0, 7);
  try {
    const [
      membersResult,
      attendanceResult,
      trainersResult,
      classesResult,
      equipmentResult,
      collectionsResult,
      expensesResult,
      recentVisitsResult,
    ] = await Promise.all([
      db.execute('SELECT * FROM gym_members WHERE deletedAt IS NULL'),
      db.execute({
        sql: 'SELECT memberId FROM gym_attendance WHERE date = ?',
        args: [date],
      }),
      db.execute("SELECT COUNT(*) AS total FROM gym_trainers WHERE LOWER(status) = 'active'"),
      db.execute("SELECT schedule FROM gym_classes WHERE LOWER(status) = 'active'"),
      db.execute('SELECT condition FROM gym_equipment'),
      db.execute({
        sql: "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE substr(date, 1, 7) = ?",
        args: [month],
      }),
      db.execute({
        sql: "SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE substr(date, 1, 7) = ?",
        args: [month],
      }),
      db.execute({
        sql: `SELECT a.id, a.memberId, a.date, a.checkIn, a.checkOut, a.status,
                     m.name AS memberName,
                     COALESCE(NULLIF(m.memberCode, ''), m.id) AS memberCode
              FROM gym_attendance a
              JOIN gym_members m ON m.id = a.memberId
              WHERE m.deletedAt IS NULL
              ORDER BY a.date DESC, a.checkIn DESC
              LIMIT 5`,
      }),
    ]);

    const members = toArr(membersResult.rows);
    const activeMemberIds = new Set(
      members
        .filter(member => getMembershipStatus(member, date) === 'active')
        .map(member => member.id),
    );
    const attendedMemberIds = new Set(toArr(attendanceResult.rows).map(row => row.memberId));
    const equipment = toArr(equipmentResult.rows);
    const classes = toArr(classesResult.rows);
    const needsMaintenance = equipment.filter(
      item => String(item.condition || '').toLowerCase() !== 'good',
    ).length;
    const damagedOrUnavailable = equipment.filter(
      item => /damaged|unavailable|out of service/i.test(String(item.condition || '')),
    ).length;
    const monthlyCollections = Number(toArr(collectionsResult.rows)[0]?.total || 0);
    const monthlyExpenses = Number(toArr(expensesResult.rows)[0]?.total || 0);

    res.json({
      date,
      activeMembers: activeMemberIds.size,
      totalMembers: members.length,
      todayVisits: toArr(attendanceResult.rows).length,
      membersNotCheckedIn: [...activeMemberIds].filter(id => !attendedMemberIds.has(id)).length,
      activeTrainers: Number(toArr(trainersResult.rows)[0]?.total || 0),
      classesScheduledToday: classes.filter(group => isScheduledOnDate(group.schedule, date)).length,
      equipmentAlerts: { needsMaintenance, damagedOrUnavailable },
      monthlyCollections,
      monthlyExpenses,
      netBalance: monthlyCollections - monthlyExpenses,
      recentVisits: toArr(recentVisitsResult.rows),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/attendance', async (req, res) => {
  const date = String(req.query.date || '');
  if (!validDate(date)) {
    return res.status(400).json({ error: 'A date in YYYY-MM-DD format is required' });
  }

  try {
    const result = await db.execute({
      sql: 'SELECT * FROM gym_attendance WHERE date = ? ORDER BY checkIn DESC',
      args: [date],
    });
    res.json(toArr(result.rows));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/attendance/scan', async (req, res) => {
  const { qrToken, date } = req.body;
  if (!qrToken || !validDate(date)) {
    return res.status(400).json({ error: 'A member QR code and attendance date are required' });
  }

  try {
    const result = await db.execute({
      sql: 'SELECT id FROM gym_members WHERE qrToken = ?',
      args: [qrToken],
    });
    const member = toArr(result.rows)[0];
    if (!member) return res.status(404).json({ error: 'Member QR code not recognized' });

    const checkInResult = await checkIn(member.id, date);
    if (checkInResult.error) return res.status(checkInResult.status).json({ error: checkInResult.error });
    res.status(checkInResult.alreadyPresent ? 200 : 201).json(checkInResult);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/attendance', async (req, res) => {
  const { memberId, date } = req.body;
  if (!memberId || !validDate(date)) {
    return res.status(400).json({ error: 'Member and attendance date are required' });
  }

  try {
    const result = await checkIn(memberId, date);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result.attendance);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/attendance/:id/checkout', async (req, res) => {
  try {
    await db.execute({
      sql: `UPDATE gym_attendance
            SET checkOut = CASE WHEN checkOut = '' THEN ? ELSE checkOut END
            WHERE id = ?`,
      args: [now(), req.params.id],
    });
    const result = await db.execute({
      sql: 'SELECT * FROM gym_attendance WHERE id = ?',
      args: [req.params.id],
    });
    if (!result.rows[0]) return res.status(404).json({ error: 'Attendance record not found' });
    res.json(toArr(result.rows)[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.use('/members', require('./gymMembers'));

router.get('/:resource', async (req, res) => {
  const resource = getResource(req.params.resource);
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });

  try {
    const result = await db.execute(`SELECT * FROM ${resource.table} ORDER BY createdAt DESC`);
    res.json(toArr(result.rows));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:resource', async (req, res) => {
  const resource = getResource(req.params.resource);
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });
  if (!hasRequiredFields(resource, req.body)) {
    return res.status(400).json({ error: 'Name is required' });
  }

  try {
    const fields = getFields(resource, req.body);
    const item = Object.fromEntries(fields.map(field => [field, req.body[field]]));
    item.id = randomUUID();
    item.createdAt = now();
    item.updatedAt = item.createdAt;
    if (req.params.resource === 'members') item.qrToken = randomUUID();

    const columns = Object.keys(item);
    await db.execute({
      sql: `INSERT INTO ${resource.table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      args: columns.map(column => item[column]),
    });
    res.status(201).json(item);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:resource/:id', async (req, res) => {
  const resource = getResource(req.params.resource);
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });
  if (!hasRequiredFields(resource, req.body)) {
    return res.status(400).json({ error: 'Name is required' });
  }

  try {
    const fields = getFields(resource, req.body);
    if (fields.length === 0) return res.status(400).json({ error: 'No editable fields supplied' });
    const updatedAt = now();
    await db.execute({
      sql: `UPDATE ${resource.table} SET ${fields.map(field => `${field} = ?`).join(', ')}, updatedAt = ? WHERE id = ?`,
      args: [...fields.map(field => req.body[field]), updatedAt, req.params.id],
    });
    const result = await db.execute({
      sql: `SELECT * FROM ${resource.table} WHERE id = ?`,
      args: [req.params.id],
    });
    if (!result.rows[0]) return res.status(404).json({ error: 'Record not found' });
    res.json(toArr(result.rows)[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:resource/:id', async (req, res) => {
  const resource = getResource(req.params.resource);
  if (!resource) return res.status(404).json({ error: 'Gym resource not found' });

  try {
    for (const reference of resource.usageChecks || []) {
      const result = await db.execute({
        sql: `SELECT id FROM ${reference.table} WHERE ${reference.field} = ? LIMIT 1`,
        args: [req.params.id],
      });
      if (result.rows[0]) {
        return res.status(409).json({ error: 'This record is in use. Remove its assignments before deleting it.' });
      }
    }

    const result = await db.execute({
      sql: `DELETE FROM ${resource.table} WHERE id = ?`,
      args: [req.params.id],
    });
    if (!result.rowsAffected) return res.status(404).json({ error: 'Record not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
