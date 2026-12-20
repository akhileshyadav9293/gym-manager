const express = require('express');
const { randomUUID } = require('crypto');
const { db, toArr } = require('../db/database');
const { getMembershipStatus, membershipStatusSql } = require('../lib/gymMembers');

const router = express.Router();
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const allowedStatuses = new Set(['active', 'pending', 'suspended']);
const profileFields = [
  'name',
  'phone',
  'email',
  'profilePhoto',
  'gender',
  'dateOfBirth',
  'address',
  'emergencyContactName',
  'emergencyContactNumber',
  'medicalNotes',
  'notes',
  'internalRemarks',
];

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function addDays(date, days) {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + Math.max(1, days) - 1);
  return result.toISOString().slice(0, 10);
}

function validateProfile(body, creating = false) {
  const data = Object.fromEntries(profileFields
    .filter(field => body[field] !== undefined)
    .map(field => [field, typeof body[field] === 'string' ? body[field].trim() : body[field]]));

  if (creating && !data.name) return { error: 'Full name is required' };
  if (creating && !data.phone) return { error: 'Mobile number is required' };
  if (data.name !== undefined && (!data.name || data.name.length > 120)) return { error: 'Full name must be between 1 and 120 characters' };
  if (data.phone !== undefined && (!/^\+?[\d ()-]{7,20}$/.test(data.phone))) return { error: 'Enter a valid mobile number' };
  if (data.emergencyContactNumber && !/^\+?[\d ()-]{7,20}$/.test(data.emergencyContactNumber)) {
    return { error: 'Enter a valid emergency contact number' };
  }
  if (data.email && (data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))) {
    return { error: 'Enter a valid email address' };
  }
  if (data.gender && !['male', 'female', 'other', 'prefer_not_to_say'].includes(data.gender)) {
    return { error: 'Select a valid gender' };
  }
  if (data.dateOfBirth && !isValidDate(data.dateOfBirth)) return { error: 'Date of birth must be a valid date' };
  if (data.profilePhoto && (data.profilePhoto.length > 2048 || !/^https:\/\/\S+$/i.test(data.profilePhoto))) {
    return { error: 'Profile photo must be a secure HTTPS image URL' };
  }
  for (const field of ['address', 'emergencyContactName', 'emergencyContactNumber', 'medicalNotes', 'notes', 'internalRemarks']) {
    if (data[field] && data[field].length > 2000) return { error: `${field} cannot exceed 2000 characters` };
  }
  return { data };
}

function auditStatement(memberId, action, changes) {
  return {
    sql: `INSERT INTO gym_member_audit (id, memberId, action, changes, createdAt)
          VALUES (?, ?, ?, ?, ?)`,
    args: [randomUUID(), memberId, action, JSON.stringify(changes), now()],
  };
}

async function findMember(id) {
  const result = await db.execute({
    sql: `SELECT m.*, p.name AS membershipPlanName,
            ${membershipStatusSql('m')} AS membershipStatus
          FROM gym_members m
          LEFT JOIN gym_plans p ON p.id = m.membershipPlanId
          WHERE m.id = ? AND m.deletedAt IS NULL`,
    args: [id],
  });
  return toArr(result.rows)[0];
}

function withEffectiveStatus(member) {
  if (!member) return member;
  const publicMember = { ...member };
  delete publicMember.qrToken;
  return { ...publicMember, status: getMembershipStatus(member) };
}

router.get('/', async (req, res) => {
  try {
    const options = ['page', 'pageSize', 'search', 'status', 'membershipPlanId', 'joiningFrom', 'joiningTo', 'expiryFrom', 'expiryTo', 'sortBy', 'sortOrder'];
    const paginated = options.some(key => req.query[key] !== undefined);
    if (!paginated) {
      const result = await db.execute({
        sql: `SELECT m.*, p.name AS membershipPlanName
              FROM gym_members m LEFT JOIN gym_plans p ON p.id = m.membershipPlanId
              WHERE m.deletedAt IS NULL ORDER BY m.createdAt DESC`,
      });
      return res.json(toArr(result.rows).map(withEffectiveStatus));
    }

    const page = Number(req.query.page || 1);
    const pageSize = Number(req.query.pageSize || 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return res.status(400).json({ error: 'Page must be positive and pageSize must be between 1 and 100' });
    }
    for (const key of ['joiningFrom', 'joiningTo', 'expiryFrom', 'expiryTo']) {
      if (req.query[key] && !isValidDate(String(req.query[key]))) {
        return res.status(400).json({ error: `${key} must be a valid YYYY-MM-DD date` });
      }
    }
    const status = String(req.query.status || '');
    if (status && status !== 'all' && !['active', 'expired', 'suspended', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Membership status is invalid' });
    }
    const sortColumns = {
      name: 'LOWER(m.name)',
      joiningDate: "COALESCE(NULLIF(m.joiningDate, ''), substr(m.createdAt, 1, 10))",
    };
    const sortBy = String(req.query.sortBy || 'joiningDate');
    const sortOrder = String(req.query.sortOrder || 'desc').toLowerCase();
    if (!sortColumns[sortBy] || !['asc', 'desc'].includes(sortOrder)) {
      return res.status(400).json({ error: 'Sort field or direction is invalid' });
    }

    const conditions = ['m.deletedAt IS NULL'];
    const args = [];
    const search = String(req.query.search || '').trim();
    if (search) {
      conditions.push('(m.name LIKE ? OR m.phone LIKE ? OR m.memberCode LIKE ?)');
      const pattern = `%${search}%`;
      args.push(pattern, pattern, pattern);
    }
    if (req.query.membershipPlanId) {
      conditions.push('m.membershipPlanId = ?');
      args.push(String(req.query.membershipPlanId));
    }
    if (status && status !== 'all') {
      conditions.push(`${membershipStatusSql('m')} = ?`);
      args.push(status);
    }
    if (req.query.joiningFrom) {
      conditions.push("COALESCE(NULLIF(m.joiningDate, ''), substr(m.createdAt, 1, 10)) >= ?");
      args.push(String(req.query.joiningFrom));
    }
    if (req.query.joiningTo) {
      conditions.push("COALESCE(NULLIF(m.joiningDate, ''), substr(m.createdAt, 1, 10)) <= ?");
      args.push(String(req.query.joiningTo));
    }
    if (req.query.expiryFrom) {
      conditions.push("m.endDate >= ?");
      args.push(String(req.query.expiryFrom));
    }
    if (req.query.expiryTo) {
      conditions.push("m.endDate <= ?");
      args.push(String(req.query.expiryTo));
    }
    const where = conditions.join(' AND ');
    const [countResult, memberResult] = await Promise.all([
      db.execute({ sql: `SELECT COUNT(*) AS total FROM gym_members m WHERE ${where}`, args }),
      db.execute({
        sql: `SELECT m.*, p.name AS membershipPlanName,
                ${membershipStatusSql('m')} AS membershipStatus
              FROM gym_members m LEFT JOIN gym_plans p ON p.id = m.membershipPlanId
              WHERE ${where}
              ORDER BY ${sortColumns[sortBy]} ${sortOrder}, m.id ASC
              LIMIT ? OFFSET ?`,
        args: [...args, pageSize, (page - 1) * pageSize],
      }),
    ]);
    const total = Number(countResult.rows[0].total);
    res.json({
      items: toArr(memberResult.rows).map(withEffectiveStatus),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/stats', async (req, res) => {
  try {
    const result = await db.execute({
      sql: `SELECT COUNT(*) AS totalMembers,
              SUM(CASE WHEN ${membershipStatusSql('m')} = 'active' THEN 1 ELSE 0 END) AS activeMembers,
              SUM(CASE WHEN ${membershipStatusSql('m')} = 'expired' THEN 1 ELSE 0 END) AS expiredMembers,
              SUM(CASE WHEN ${membershipStatusSql('m')} = 'suspended' THEN 1 ELSE 0 END) AS suspendedMembers,
              SUM(CASE WHEN ${membershipStatusSql('m')} = 'pending' THEN 1 ELSE 0 END) AS pendingMembers
            FROM gym_members m WHERE m.deletedAt IS NULL`,
    });
    const stats = toArr(result.rows)[0];
    res.json(Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, Number(value || 0)])));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const validated = validateProfile(req.body, true);
  if (validated.error) return res.status(400).json({ error: validated.error });
  const membershipPlanId = String(req.body.membershipPlanId || '');
  const requestedStatus = String(req.body.status || 'active').toLowerCase();
  if (!membershipPlanId) return res.status(400).json({ error: 'Membership plan is required' });
  if (!allowedStatuses.has(requestedStatus)) return res.status(400).json({ error: 'Membership status is invalid' });

  const startDate = String(req.body.startDate || today());
  if (!isValidDate(startDate)) return res.status(400).json({ error: 'Membership start date must be valid' });
  const joiningDate = String(req.body.joiningDate || today());
  if (!isValidDate(joiningDate)) return res.status(400).json({ error: 'Joining date must be valid' });
  try {
    const planResult = await db.execute({
      sql: 'SELECT id, name, price, durationDays, active FROM gym_plans WHERE id = ?',
      args: [membershipPlanId],
    });
    const plan = toArr(planResult.rows)[0];
    if (!plan || !Number(plan.active)) return res.status(400).json({ error: 'Select an active membership plan' });
    const endDate = String(req.body.endDate || addDays(startDate, Number(plan.durationDays) || 30));
    if (!isValidDate(endDate) || endDate < startDate) return res.status(400).json({ error: 'Membership end date must be on or after its start date' });

    const memberId = randomUUID();
    const memberCode = `GYM-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
    const qrToken = randomUUID();
    const createdAt = now();
    const member = {
      ...validated.data,
      id: memberId,
      memberCode,
      membershipPlanId,
      startDate,
      endDate,
      joiningDate,
      status: requestedStatus,
      emergencyContact: validated.data.emergencyContactNumber || '',
      qrToken,
      createdAt,
      updatedAt: createdAt,
    };
    const statements = [{
      sql: `INSERT INTO gym_members
        (id, name, phone, email, membershipPlanId, startDate, endDate, status, emergencyContact, notes,
         qrToken, createdAt, updatedAt, memberCode, profilePhoto, gender, dateOfBirth, emergencyContactName,
         emergencyContactNumber, address, medicalNotes, internalRemarks, joiningDate)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        member.id, member.name, member.phone, member.email || '', member.membershipPlanId, member.startDate,
        member.endDate, member.status, member.emergencyContact, member.notes || '', member.qrToken,
        member.createdAt, member.updatedAt, member.memberCode, member.profilePhoto || '', member.gender || '',
        member.dateOfBirth || '', member.emergencyContactName || '', member.emergencyContactNumber || '',
        member.address || '', member.medicalNotes || '', member.internalRemarks || '', member.joiningDate,
      ],
    }, {
      sql: `INSERT INTO gym_member_subscriptions
        (id, memberId, membershipPlanId, membershipPlanName, startDate, endDate, amount, discount, status, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      args: [randomUUID(), memberId, plan.id, plan.name, startDate, endDate, Number(plan.price) || 0, requestedStatus, createdAt, createdAt],
    }, auditStatement(memberId, 'created', ['member', 'membership'])];
    await db.batch(statements, 'write');
    const created = await findMember(memberId);
    res.status(201).json(withEffectiveStatus(created));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const [membershipResult, paymentResult, attendanceResult, auditResult] = await Promise.all([
      db.execute({
        sql: 'SELECT * FROM gym_member_subscriptions WHERE memberId = ? ORDER BY startDate DESC, createdAt DESC',
        args: [member.id],
      }),
      db.execute({
        sql: 'SELECT * FROM payments WHERE customerId = ? ORDER BY date DESC, createdAt DESC',
        args: [member.id],
      }),
      db.execute({
        sql: 'SELECT * FROM gym_attendance WHERE memberId = ? ORDER BY date DESC, checkIn DESC LIMIT 100',
        args: [member.id],
      }),
      db.execute({
        sql: 'SELECT action, changes, createdAt FROM gym_member_audit WHERE memberId = ? ORDER BY createdAt DESC LIMIT 50',
        args: [member.id],
      }),
    ]);
    res.json({
      member: withEffectiveStatus(member),
      memberships: toArr(membershipResult.rows),
      payments: toArr(paymentResult.rows),
      attendance: toArr(attendanceResult.rows),
      audit: toArr(auditResult.rows),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function updateMember(req, res) {
  const validated = validateProfile(req.body);
  if (validated.error) return res.status(400).json({ error: validated.error });
  const fields = Object.keys(validated.data);
  if (!fields.length) return res.status(400).json({ error: 'No editable fields supplied' });
  try {
    const existing = await findMember(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Member not found' });
    const changes = fields.filter(field => String(existing[field] || '') !== String(validated.data[field] || ''));
    if (!changes.length) return res.json(withEffectiveStatus(existing));
    const updates = fields.map(field => `${field} = ?`);
    const values = fields.map(field => validated.data[field] || '');
    if (fields.includes('emergencyContactNumber')) {
      updates.push('emergencyContact = ?');
      values.push(validated.data.emergencyContactNumber || '');
    }
    const updatedAt = now();
    await db.batch([
      {
        sql: `UPDATE gym_members SET ${updates.join(', ')}, updatedAt = ? WHERE id = ? AND deletedAt IS NULL`,
        args: [...values, updatedAt, req.params.id],
      },
      auditStatement(req.params.id, 'updated', changes),
    ], 'write');
    res.json(withEffectiveStatus(await findMember(req.params.id)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

router.patch('/:id', updateMember);
router.put('/:id', updateMember);

router.patch('/:id/status', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!allowedStatuses.has(status)) return res.status(400).json({ error: 'Status must be active, pending, or suspended' });
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    if (member.status === status) return res.json(withEffectiveStatus(member));
    const updatedAt = now();
    await db.batch([
      {
        sql: 'UPDATE gym_members SET status = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL',
        args: [status, updatedAt, member.id],
      },
      auditStatement(member.id, 'status_changed', { from: member.status, to: status }),
    ], 'write');
    res.json(withEffectiveStatus(await findMember(member.id)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const deletedAt = now();
    await db.batch([
      {
        sql: 'UPDATE gym_members SET deletedAt = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL',
        args: [deletedAt, deletedAt, member.id],
      },
      auditStatement(member.id, 'archived', ['deletedAt']),
    ], 'write');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/memberships', async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const result = await db.execute({
      sql: 'SELECT * FROM gym_member_subscriptions WHERE memberId = ? ORDER BY startDate DESC, createdAt DESC',
      args: [member.id],
    });
    res.json(toArr(result.rows));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/renew', async (req, res) => {
  const membershipPlanId = String(req.body.membershipPlanId || '');
  const startDate = String(req.body.startDate || '');
  const discount = Number(req.body.discount || 0);
  if (!membershipPlanId) return res.status(400).json({ error: 'Membership plan is required' });
  if (!isValidDate(startDate)) return res.status(400).json({ error: 'Renewal start date must be valid' });
  if (!Number.isFinite(discount) || discount < 0) return res.status(400).json({ error: 'Discount must be a non-negative amount' });
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const planResult = await db.execute({
      sql: 'SELECT id, name, price, durationDays, active FROM gym_plans WHERE id = ?',
      args: [membershipPlanId],
    });
    const plan = toArr(planResult.rows)[0];
    if (!plan || !Number(plan.active)) return res.status(400).json({ error: 'Select an active membership plan' });
    const price = Number(plan.price) || 0;
    if (discount > price) return res.status(400).json({ error: 'Discount cannot exceed the membership price' });
    const endDate = String(req.body.endDate || addDays(startDate, Number(plan.durationDays) || 30));
    if (!isValidDate(endDate) || endDate < startDate) return res.status(400).json({ error: 'Membership end date must be on or after its start date' });

    const createdAt = now();
    const subscriptionId = randomUUID();
    const paymentId = randomUUID();
    const amount = Math.round((price - discount) * 100) / 100;
    await db.batch([
      {
        sql: `UPDATE gym_member_subscriptions SET status = 'expired', updatedAt = ?
          WHERE memberId = ? AND status = 'active'`,
        args: [createdAt, member.id],
      },
      {
        sql: `INSERT INTO gym_member_subscriptions
          (id, memberId, membershipPlanId, membershipPlanName, startDate, endDate, amount, discount, status, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        args: [subscriptionId, member.id, plan.id, plan.name, startDate, endDate, price, discount, createdAt, createdAt],
      },
      {
        sql: `UPDATE gym_members
          SET membershipPlanId = ?, startDate = ?, endDate = ?, status = 'active', updatedAt = ?
          WHERE id = ? AND deletedAt IS NULL`,
        args: [plan.id, startDate, endDate, createdAt, member.id],
      },
      {
        sql: `INSERT INTO payments (id, customerId, amount, date, description, createdAt)
          VALUES (?, ?, ?, ?, ?, ?)`,
        args: [paymentId, member.id, amount, createdAt, `Membership renewal: ${plan.name}`, createdAt],
      },
      auditStatement(member.id, 'membership_renewed', { membershipPlanId: plan.id, startDate, endDate, amount, discount }),
    ], 'write');
    res.status(201).json({
      member: withEffectiveStatus(await findMember(member.id)),
      membership: { id: subscriptionId, membershipPlanId: plan.id, membershipPlanName: plan.name, startDate, endDate, amount: price, discount, status: 'active' },
      payment: { id: paymentId, customerId: member.id, amount, date: createdAt, description: `Membership renewal: ${plan.name}` },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/payments', async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const result = await db.execute({
      sql: 'SELECT * FROM payments WHERE customerId = ? ORDER BY date DESC, createdAt DESC',
      args: [member.id],
    });
    res.json(toArr(result.rows));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/attendance', async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });
    const result = await db.execute({
      sql: 'SELECT * FROM gym_attendance WHERE memberId = ? ORDER BY date DESC, checkIn DESC LIMIT 100',
      args: [member.id],
    });
    res.json(toArr(result.rows));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
