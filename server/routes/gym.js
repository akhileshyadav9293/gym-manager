const express = require('express');
const { randomUUID } = require('crypto');
const { db, toArr } = require('../db/database');

const router = express.Router();
const now = () => new Date().toISOString();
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

async function checkIn(memberId, date) {
  const memberResult = await db.execute({
    sql: 'SELECT id, name, status, startDate, endDate FROM gym_members WHERE id = ?',
    args: [memberId],
  });
  const member = toArr(memberResult.rows)[0];
  if (!member) return { error: 'Member not found', status: 404 };
  if (member.status !== 'active') return { error: 'This member is not active', status: 409 };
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
