const express = require('express');
const { randomUUID } = require('crypto');
const { db, toArr } = require('../db/database');
const {
  MembershipError,
  calculateAmounts,
  createMemberSubscription,
  isValidDate,
  serializeSubscription,
} = require('../lib/gymMemberships');

const router = express.Router();
const now = () => new Date().toISOString();
const durationTypes = new Set(['days', 'weeks', 'months', 'years']);
const planStatuses = new Set(['active', 'inactive']);
const subscriptionStatuses = new Set(['pending', 'active', 'expired', 'suspended', 'cancelled']);

function isWithinMembershipCoverage(subscription, date = new Date().toISOString().slice(0, 10)) {
  if (!isValidDate(subscription.startDate) || !isValidDate(subscription.endDate) || subscription.startDate > date) return false;
  const endDate = new Date(`${subscription.endDate}T00:00:00.000Z`);
  endDate.setUTCDate(endDate.getUTCDate() + Number(subscription.gracePeriodDays || 0));
  return endDate.toISOString().slice(0, 10) >= date;
}

function isEnabled(value, fallback = true) {
  if (value === undefined) return fallback ? 1 : 0;
  return value === true || value === 1 || value === '1' ? 1 : 0;
}

function durationInDays(type, value) {
  return Number(value) * ({ days: 1, weeks: 7, months: 30, years: 365 }[type] || 1);
}

function validatePlan(body) {
  const name = String(body.name || '').trim();
  const code = String(body.code || '').trim().toUpperCase();
  const durationType = String(body.durationType || 'days');
  const durationValue = Number(body.durationValue ?? body.durationDays ?? 30);
  const basePrice = Number(body.basePrice ?? body.price ?? 0);
  const discountType = String(body.discountType || 'none');
  const discountValue = Number(body.discountValue || 0);
  const taxRate = Number(body.taxRate || 0);
  const maxMembers = body.maxMembers === '' || body.maxMembers === null || body.maxMembers === undefined
    ? null
    : Number(body.maxMembers);
  let benefits;
  try {
    benefits = body.benefits === undefined ? [] : typeof body.benefits === 'string' ? JSON.parse(body.benefits) : body.benefits;
  } catch {
    return { error: 'Benefits must be valid structured data' };
  }
  if (!name || name.length > 120) return { error: 'Plan name is required and must be 120 characters or fewer' };
  if (code && (code.length > 32 || !/^[A-Z0-9][A-Z0-9_-]*$/.test(code))) {
    return { error: 'Plan code must contain only letters, numbers, hyphens, and underscores' };
  }
  if (!durationTypes.has(durationType) || !Number.isInteger(durationValue) || durationValue < 1 || durationValue > 3650) {
    return { error: 'Choose a valid duration type and a duration between 1 and 3650' };
  }
  if (!Number.isFinite(basePrice) || basePrice < 0 || basePrice > 100000000) return { error: 'Base price must be between 0 and 100000000' };
  if (!['none', 'percentage', 'fixed'].includes(discountType) || !Number.isFinite(discountValue) || discountValue < 0) {
    return { error: 'Discount type or value is invalid' };
  }
  if ((discountType === 'percentage' && discountValue > 100) || (discountType === 'fixed' && discountValue > basePrice)) {
    return { error: 'Discount cannot exceed the plan price' };
  }
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return { error: 'Tax rate must be between 0 and 100%' };
  if (maxMembers !== null && (!Number.isInteger(maxMembers) || maxMembers < 1 || maxMembers > 1000000)) {
    return { error: 'Maximum members must be a positive whole number' };
  }
  if (!Array.isArray(benefits) || benefits.length > 50 || benefits.some(benefit =>
    !benefit || typeof benefit !== 'object' || typeof benefit.name !== 'string' || !benefit.name.trim()
    || benefit.name.length > 120 || (benefit.description && String(benefit.description).length > 500)
    || (benefit.usageLimit !== null && benefit.usageLimit !== undefined
      && (!Number.isInteger(Number(benefit.usageLimit)) || Number(benefit.usageLimit) < 1))
  )) return { error: 'Benefits must contain up to 50 valid named features' };
  const activationPolicy = String(body.activationPolicy || 'immediate');
  if (!['immediate', 'paid_only'].includes(activationPolicy)) return { error: 'Activation policy is invalid' };
  const imageUrl = String(body.imageUrl || '').trim();
  if (imageUrl && (imageUrl.length > 2048 || !/^https:\/\/\S+$/i.test(imageUrl))) {
    return { error: 'Plan image must use a secure HTTPS URL' };
  }
  const status = String(body.status || (body.active === 0 || body.active === false ? 'inactive' : 'active')).toLowerCase();
  if (!planStatuses.has(status)) return { error: 'Plan status must be active or inactive' };
  const gracePeriodDays = Number(body.gracePeriodDays || 0);
  if (!Number.isInteger(gracePeriodDays) || gracePeriodDays < 0 || gracePeriodDays > 365) {
    return { error: 'Grace period must be between 0 and 365 days' };
  }
  const durationDays = durationInDays(durationType, durationValue);
  if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 36500) {
    return { error: 'Duration is outside the supported range' };
  }
  return {
    data: {
      name, code, description: String(body.description || '').trim().slice(0, 2000),
      category: String(body.category || '').trim().slice(0, 80), imageUrl,
      durationType, durationValue, durationDays, basePrice, price: basePrice, discountType, discountValue, taxRate,
      taxInclusive: isEnabled(body.taxInclusive), benefits: JSON.stringify(benefits.map(benefit => ({
        name: benefit.name.trim(),
        description: String(benefit.description || '').trim(),
        included: benefit.included !== false,
        usageLimit: benefit.usageLimit === null || benefit.usageLimit === undefined || benefit.usageLimit === ''
          ? null : Number(benefit.usageLimit),
      }))),
      maxMembers, allowRenewal: isEnabled(body.allowRenewal), allowAutoRenewal: isEnabled(body.allowAutoRenewal, false),
      gracePeriodDays, activationPolicy, active: status === 'active' ? 1 : 0,
    },
  };
}

function serializePlan(row) {
  if (!row) return null;
  const plan = { ...row };
  if (!Number(plan.basePrice) && Number(plan.price)) plan.basePrice = Number(plan.price);
  if (plan.durationType === 'days' && Number(plan.durationDays) !== 30 && Number(plan.durationValue) === 30) {
    plan.durationValue = Number(plan.durationDays) || 30;
  }
  try {
    plan.benefits = JSON.parse(plan.benefits || '[]');
  } catch {
    plan.benefits = [];
  }
  return plan;
}

function sendError(res, error) {
  if (error instanceof MembershipError) return res.status(error.status).json({ error: error.message });
  if (/gym_plans\.code/i.test(error.message || '')) {
    return res.status(409).json({ error: 'A plan with this code already exists' });
  }
  if (/gym_member_subscriptions\.memberId/i.test(error.message || '')) {
    return res.status(409).json({ error: 'This member already has an active subscription' });
  }
  return res.status(500).json({ error: error.message || 'Membership request failed' });
}

async function findPlan(id, includeArchived = false) {
  const result = await db.execute({
    sql: `SELECT * FROM gym_plans WHERE id = ? ${includeArchived ? '' : 'AND deletedAt IS NULL'}`,
    args: [id],
  });
  return serializePlan(toArr(result.rows)[0]);
}

async function insertPlan(data) {
  const id = randomUUID();
  const code = data.code || `PLAN-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  const createdAt = now();
  const values = { ...data, id, code, createdAt, updatedAt: createdAt };
  const columns = Object.keys(values);
  await db.execute({
    sql: `INSERT INTO gym_plans (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    args: columns.map(column => values[column]),
  });
  return findPlan(id);
}

async function updateMemberSubscriptionStatus(memberId, subscriptionStatus) {
  if (subscriptionStatus === 'suspended') {
    await db.execute({
      sql: "UPDATE gym_members SET status = 'suspended', updatedAt = ? WHERE id = ?",
      args: [now(), memberId],
    });
  } else if (subscriptionStatus === 'active' || subscriptionStatus === 'pending') {
    await db.execute({
      sql: 'UPDATE gym_members SET status = ?, updatedAt = ? WHERE id = ?',
      args: [subscriptionStatus, now(), memberId],
    });
  }
}

router.get('/membership-plans/stats', async (req, res) => {
  try {
    const [plansResult, subscriptionsResult] = await Promise.all([
      db.execute(`SELECT COUNT(*) AS total,
          SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN active = 0 THEN 1 ELSE 0 END) AS inactive
        FROM gym_plans WHERE deletedAt IS NULL`),
      db.execute(`SELECT COUNT(DISTINCT memberId) AS activeSubscribers
        FROM gym_member_subscriptions
        WHERE subscriptionStatus IN ('active', 'pending') AND startDate <= DATE('now')
          AND DATE(endDate, '+' || COALESCE(gracePeriodDays, 0) || ' days') >= DATE('now')
          AND (activationPolicy <> 'paid_only' OR paymentStatus = 'paid')`),
    ]);
    const plans = toArr(plansResult.rows)[0];
    res.json({
      totalPlans: Number(plans.total || 0),
      activePlans: Number(plans.active || 0),
      inactivePlans: Number(plans.inactive || 0),
      membersWithActiveSubscriptions: Number(subscriptionsResult.rows[0]?.activeSubscribers || 0),
    });
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/membership-plans', async (req, res) => {
  const page = Number(req.query.page || 1);
  const pageSize = Number(req.query.pageSize || 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return res.status(400).json({ error: 'Page must be positive and pageSize must be between 1 and 100' });
  }
  const conditions = ['p.deletedAt IS NULL'];
  const args = [];
  const search = String(req.query.search || '').trim();
  if (search) {
    conditions.push('(p.name LIKE ? OR p.code LIKE ? OR p.description LIKE ?)');
    args.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const status = String(req.query.status || '');
  if (status && status !== 'all') {
    if (!planStatuses.has(status)) return res.status(400).json({ error: 'Plan status filter is invalid' });
    conditions.push('p.active = ?');
    args.push(status === 'active' ? 1 : 0);
  }
  const durationType = String(req.query.durationType || '');
  if (durationType && durationType !== 'all') {
    if (!durationTypes.has(durationType)) return res.status(400).json({ error: 'Duration filter is invalid' });
    conditions.push('p.durationType = ?');
    args.push(durationType);
  }
  const sortColumns = { name: 'LOWER(p.name)', price: 'p.basePrice', duration: 'p.durationDays', createdAt: 'p.createdAt' };
  const sortBy = String(req.query.sortBy || 'createdAt');
  const sortOrder = String(req.query.sortOrder || 'desc').toLowerCase();
  if (!sortColumns[sortBy] || !['asc', 'desc'].includes(sortOrder)) {
    return res.status(400).json({ error: 'Sort field or direction is invalid' });
  }
  const where = conditions.join(' AND ');
  try {
    const [countResult, plansResult] = await Promise.all([
      db.execute({ sql: `SELECT COUNT(*) AS total FROM gym_plans p WHERE ${where}`, args }),
      db.execute({
        sql: `SELECT p.*,
                (SELECT COUNT(DISTINCT s.memberId) FROM gym_member_subscriptions s
                  WHERE s.membershipPlanId = p.id AND s.subscriptionStatus IN ('active', 'pending')
                    AND DATE(s.endDate, '+' || COALESCE(s.gracePeriodDays, 0) || ' days') >= DATE('now')) AS memberCount
              FROM gym_plans p WHERE ${where}
              ORDER BY ${sortColumns[sortBy]} ${sortOrder}, p.id ASC LIMIT ? OFFSET ?`,
        args: [...args, pageSize, (page - 1) * pageSize],
      }),
    ]);
    const total = Number(countResult.rows[0].total);
    res.json({
      items: toArr(plansResult.rows).map(serializePlan),
      total, page, pageSize, totalPages: Math.ceil(total / pageSize),
    });
  } catch (error) {
    sendError(res, error);
  }
});

router.post('/membership-plans', async (req, res) => {
  const validated = validatePlan(req.body);
  if (validated.error) return res.status(400).json({ error: validated.error });
  try {
    res.status(201).json(await insertPlan(validated.data));
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/membership-plans/:id', async (req, res) => {
  try {
    const plan = await findPlan(req.params.id);
    if (!plan) return res.status(404).json({ error: 'Membership plan not found' });
    const [historyResult, countResult] = await Promise.all([
      db.execute({
        sql: `SELECT s.*, m.name AS memberName, m.memberCode
              FROM gym_member_subscriptions s
              JOIN gym_members m ON m.id = s.memberId
              WHERE s.membershipPlanId = ?
              ORDER BY s.createdAt DESC LIMIT 100`,
        args: [plan.id],
      }),
      db.execute({
        sql: `SELECT COUNT(DISTINCT memberId) AS total FROM gym_member_subscriptions
              WHERE membershipPlanId = ? AND subscriptionStatus IN ('active', 'pending')
                AND DATE(endDate, '+' || COALESCE(gracePeriodDays, 0) || ' days') >= DATE('now')`,
        args: [plan.id],
      }),
    ]);
    res.json({
      plan,
      assignedMembers: Number(countResult.rows[0]?.total || 0),
      subscriptionHistory: toArr(historyResult.rows).map(serializeSubscription),
      pricing: calculateAmounts(plan),
    });
  } catch (error) {
    sendError(res, error);
  }
});

router.patch('/membership-plans/:id', async (req, res) => {
  try {
    const current = await findPlan(req.params.id);
    if (!current) return res.status(404).json({ error: 'Membership plan not found' });
    const validated = validatePlan({
      ...current,
      ...req.body,
      status: req.body.status || (req.body.active === undefined ? (current.active ? 'active' : 'inactive') : undefined),
    });
    if (validated.error) return res.status(400).json({ error: validated.error });
    const data = validated.data;
    const updatedAt = now();
    const fields = Object.keys(data);
    await db.execute({
      sql: `UPDATE gym_plans SET ${fields.map(field => `${field} = ?`).join(', ')}, updatedAt = ? WHERE id = ? AND deletedAt IS NULL`,
      args: [...fields.map(field => data[field]), updatedAt, req.params.id],
    });
    res.json(await findPlan(req.params.id));
  } catch (error) {
    sendError(res, error);
  }
});

router.post('/membership-plans/:id/duplicate', async (req, res) => {
  try {
    const source = await findPlan(req.params.id);
    if (!source) return res.status(404).json({ error: 'Membership plan not found' });
    const data = {
      ...source,
      name: String(req.body.name || `${source.name} copy`).trim(),
      code: String(req.body.code || '').trim().toUpperCase(),
      status: 'active',
    };
    const validated = validatePlan(data);
    if (validated.error) return res.status(400).json({ error: validated.error });
    res.status(201).json(await insertPlan(validated.data));
  } catch (error) {
    sendError(res, error);
  }
});

router.patch('/membership-plans/:id/status', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!planStatuses.has(status)) return res.status(400).json({ error: 'Plan status must be active or inactive' });
  try {
    const result = await db.execute({
      sql: 'UPDATE gym_plans SET active = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL',
      args: [status === 'active' ? 1 : 0, now(), req.params.id],
    });
    if (!result.rowsAffected) return res.status(404).json({ error: 'Membership plan not found' });
    res.json(await findPlan(req.params.id));
  } catch (error) {
    sendError(res, error);
  }
});

router.delete('/membership-plans/:id', async (req, res) => {
  try {
    const result = await db.execute({
      sql: 'UPDATE gym_plans SET active = 0, deletedAt = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL',
      args: [now(), now(), req.params.id],
    });
    if (!result.rowsAffected) return res.status(404).json({ error: 'Membership plan not found' });
    res.json({ success: true });
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/memberships/expiring', async (req, res) => {
  const days = Number(req.query.days || 7);
  if (!Number.isInteger(days) || days < 0 || days > 365) return res.status(400).json({ error: 'Days must be between 0 and 365' });
  const throughDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  throughDate.setUTCDate(throughDate.getUTCDate() + days);
  try {
    const result = await db.execute({
      sql: `SELECT s.*, m.name AS memberName, m.phone AS memberPhone, m.memberCode
            FROM gym_member_subscriptions s JOIN gym_members m ON m.id = s.memberId
            WHERE s.subscriptionStatus = 'active' AND s.endDate BETWEEN DATE('now') AND ?
            ORDER BY s.endDate ASC LIMIT 500`,
      args: [throughDate.toISOString().slice(0, 10)],
    });
    res.json(toArr(result.rows).map(serializeSubscription));
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/memberships/reports', async (req, res) => {
  try {
    const [statusResult, revenueResult] = await Promise.all([
      db.execute(`SELECT subscriptionStatus, paymentStatus, COUNT(*) AS total
        FROM gym_member_subscriptions GROUP BY subscriptionStatus, paymentStatus`),
      db.execute(`SELECT COALESCE(SUM(finalAmount), 0) AS billed,
          COALESCE(SUM(paidAmount), 0) AS collected,
          COALESCE(SUM(MAX(0, finalAmount - paidAmount)), 0) AS outstanding
        FROM gym_member_subscriptions`),
    ]);
    res.json({ statusBreakdown: toArr(statusResult.rows), amounts: toArr(revenueResult.rows)[0] });
  } catch (error) {
    sendError(res, error);
  }
});

router.get('/members/:memberId/memberships', async (req, res) => {
  try {
    const memberResult = await db.execute({
      sql: 'SELECT id FROM gym_members WHERE id = ? AND deletedAt IS NULL',
      args: [req.params.memberId],
    });
    if (!memberResult.rows[0]) return res.status(404).json({ error: 'Member not found' });
    const result = await db.execute({
      sql: 'SELECT * FROM gym_member_subscriptions WHERE memberId = ? ORDER BY startDate DESC, createdAt DESC',
      args: [req.params.memberId],
    });
    res.json(toArr(result.rows).map(serializeSubscription));
  } catch (error) {
    sendError(res, error);
  }
});

async function assignMembership(req, res, renewal) {
  try {
    const result = await createMemberSubscription(req.params.memberId, req.body, renewal);
    res.status(201).json(result);
  } catch (error) {
    sendError(res, error);
  }
}

router.post('/members/:memberId/memberships', (req, res) => assignMembership(req, res, false));
router.post('/members/:memberId/memberships/renew', (req, res) => assignMembership(req, res, true));

router.get('/memberships/:subscriptionId', async (req, res) => {
  try {
    const result = await db.execute({
      sql: `SELECT s.*, m.name AS memberName, m.memberCode
            FROM gym_member_subscriptions s JOIN gym_members m ON m.id = s.memberId
            WHERE s.id = ?`,
      args: [req.params.subscriptionId],
    });
    if (!result.rows[0]) return res.status(404).json({ error: 'Membership subscription not found' });
    res.json(serializeSubscription(toArr(result.rows)[0]));
  } catch (error) {
    sendError(res, error);
  }
});

router.patch('/memberships/:subscriptionId/status', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!subscriptionStatuses.has(status)) return res.status(400).json({ error: 'Subscription status is invalid' });
  try {
    const subscriptionResult = await db.execute({
      sql: 'SELECT * FROM gym_member_subscriptions WHERE id = ?',
      args: [req.params.subscriptionId],
    });
    const subscription = toArr(subscriptionResult.rows)[0];
    if (!subscription) return res.status(404).json({ error: 'Membership subscription not found' });
    if (status === 'active') {
      if (!isWithinMembershipCoverage(subscription)) {
        return res.status(409).json({ error: 'Only subscriptions within their coverage period can be activated' });
      }
      if (subscription.activationPolicy === 'paid_only' && subscription.paymentStatus !== 'paid') {
        return res.status(409).json({ error: 'This plan requires full payment before activation' });
      }
    }
    const updatedAt = now();
    await db.batch([
      {
        sql: `UPDATE gym_member_subscriptions
              SET subscriptionStatus = ?, pendingReason = ?, status = ?, updatedAt = ? WHERE id = ?`,
        args: [
          status,
          status === 'pending' ? 'manual' : '',
          status === 'pending' ? 'pending' : status,
          updatedAt,
          subscription.id,
        ],
      },
      {
        sql: `INSERT INTO gym_member_audit (id, memberId, action, changes, createdAt)
              VALUES (?, ?, 'membership_status_changed', ?, ?)`,
        args: [randomUUID(), subscription.memberId, JSON.stringify({ subscriptionId: subscription.id, status }), updatedAt],
      },
    ], 'write');
    if (subscription.startDate <= updatedAt.slice(0, 10)) {
      await updateMemberSubscriptionStatus(subscription.memberId, status);
    }
    const updated = await db.execute({
      sql: 'SELECT * FROM gym_member_subscriptions WHERE id = ?',
      args: [subscription.id],
    });
    res.json(serializeSubscription(toArr(updated.rows)[0]));
  } catch (error) {
    sendError(res, error);
  }
});

router.post('/memberships/:subscriptionId/payments', async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero' });
  const tx = await db.transaction('write');
  try {
    const result = await tx.execute({
      sql: 'SELECT * FROM gym_member_subscriptions WHERE id = ?',
      args: [req.params.subscriptionId],
    });
    const subscription = toArr(result.rows)[0];
    if (!subscription) throw new MembershipError(404, 'Membership subscription not found');
    const effectiveSubscription = serializeSubscription(subscription);
    if (['cancelled', 'expired'].includes(effectiveSubscription.subscriptionStatus)) {
      throw new MembershipError(409, 'Payment cannot be added to a cancelled or expired subscription');
    }
    const paidAmount = Number(subscription.paidAmount || 0);
    const balance = Math.round((Number(subscription.finalAmount) - paidAmount) * 100) / 100;
    if (amount > balance) throw new MembershipError(400, 'Payment cannot exceed the outstanding balance');
    const newPaidAmount = Math.round((paidAmount + amount) * 100) / 100;
    const paymentStatus = newPaidAmount >= Number(subscription.finalAmount) ? 'paid' : 'partial';
    const paymentId = randomUUID();
    const createdAt = now();
    await tx.execute({
      sql: `INSERT INTO payments (id, customerId, amount, date, description, createdAt)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [paymentId, subscription.memberId, amount, createdAt, `Membership payment: ${subscription.membershipPlanName}`, createdAt],
    });
    await tx.execute({
      sql: `INSERT INTO gym_membership_payment_links (id, subscriptionId, paymentId, createdAt)
            VALUES (?, ?, ?, ?)`,
      args: [randomUUID(), subscription.id, paymentId, createdAt],
    });
    let updatedStatus = subscription.subscriptionStatus;
    if (subscription.activationPolicy === 'paid_only' && paymentStatus === 'paid'
      && isWithinMembershipCoverage(subscription, createdAt.slice(0, 10))) {
      updatedStatus = 'active';
    }
    const updatedPendingReason = updatedStatus === 'active'
      ? ''
      : paymentStatus === 'paid' && subscription.startDate > createdAt.slice(0, 10)
        ? 'scheduled'
        : subscription.pendingReason;
    const legacyStatus = updatedStatus === 'pending' && updatedPendingReason === 'scheduled'
      ? 'active'
      : updatedStatus;
    await tx.execute({
      sql: `UPDATE gym_member_subscriptions
            SET paidAmount = ?, paymentStatus = ?, paymentId = ?, subscriptionStatus = ?,
                pendingReason = ?, status = ?, updatedAt = ?
            WHERE id = ?`,
      args: [newPaidAmount, paymentStatus, paymentId, updatedStatus, updatedPendingReason, legacyStatus, createdAt, subscription.id],
    });
    await tx.execute({
      sql: `INSERT INTO gym_member_audit (id, memberId, action, changes, createdAt)
            VALUES (?, ?, 'membership_payment_received', ?, ?)`,
      args: [randomUUID(), subscription.memberId, JSON.stringify({ subscriptionId: subscription.id, paymentId, amount, paymentStatus }), createdAt],
    });
    if (updatedStatus === 'active') {
      await tx.execute({
        sql: 'UPDATE gym_members SET membershipPlanId = ?, startDate = ?, endDate = ?, status = ?, updatedAt = ? WHERE id = ?',
        args: [subscription.membershipPlanId, subscription.startDate, subscription.endDate, updatedStatus, createdAt, subscription.memberId],
      });
    }
    await tx.commit();
    res.status(201).json({
      payment: { id: paymentId, customerId: subscription.memberId, amount, date: createdAt },
      paidAmount: newPaidAmount,
      balance: Math.round((Number(subscription.finalAmount) - newPaidAmount) * 100) / 100,
      paymentStatus,
      subscriptionStatus: updatedStatus,
    });
  } catch (error) {
    await tx.rollback();
    sendError(res, error);
  }
});

module.exports = router;
