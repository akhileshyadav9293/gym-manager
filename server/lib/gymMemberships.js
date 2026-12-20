const { randomUUID } = require('crypto');
const { db, toArr } = require('../db/database');

const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

class MembershipError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function addDuration(startDate, durationType, durationValue) {
  if (!isValidDate(startDate)) throw new MembershipError(400, 'Membership start date must be valid');
  const amount = Number(durationValue);
  if (!Number.isInteger(amount) || amount < 1 || amount > 3650) {
    throw new MembershipError(400, 'Duration must be between 1 and 3650 units');
  }
  const date = new Date(`${startDate}T00:00:00.000Z`);
  if (durationType === 'days' || durationType === 'weeks') {
    date.setUTCDate(date.getUTCDate() + amount * (durationType === 'weeks' ? 7 : 1) - 1);
  } else if (durationType === 'months' || durationType === 'years') {
    const originalDay = date.getUTCDate();
    date.setUTCDate(1);
    if (durationType === 'months') date.setUTCMonth(date.getUTCMonth() + amount);
    else date.setUTCFullYear(date.getUTCFullYear() + amount);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(originalDay, lastDay) - 1);
  } else {
    throw new MembershipError(400, 'Duration type must be days, weeks, months, or years');
  }
  return date.toISOString().slice(0, 10);
}

function calculateAmounts(plan, additionalDiscount = 0) {
  const baseAmount = roundMoney(Number(plan.basePrice || 0) > 0 ? plan.basePrice : plan.price || 0);
  const discountType = String(plan.discountType || 'none');
  const discountValue = Number(plan.discountValue || 0);
  const extraDiscount = Number(additionalDiscount || 0);
  if (!Number.isFinite(baseAmount) || baseAmount < 0) throw new MembershipError(400, 'Base price must be non-negative');
  if (!Number.isFinite(discountValue) || discountValue < 0 || !Number.isFinite(extraDiscount) || extraDiscount < 0) {
    throw new MembershipError(400, 'Discounts must be non-negative amounts');
  }
  const configuredDiscount = discountType === 'percentage'
    ? roundMoney(baseAmount * discountValue / 100)
    : discountType === 'fixed' ? roundMoney(discountValue) : 0;
  if (discountType === 'percentage' && discountValue > 100) {
    throw new MembershipError(400, 'Percentage discount cannot exceed 100%');
  }
  if (!['none', 'percentage', 'fixed'].includes(discountType) || configuredDiscount > baseAmount) {
    throw new MembershipError(400, 'Plan discount exceeds the base price');
  }
  if (configuredDiscount + extraDiscount > baseAmount) {
    throw new MembershipError(400, 'Discount cannot exceed the remaining plan price');
  }
  const discountAmount = roundMoney(configuredDiscount + extraDiscount);
  const discountedAmount = roundMoney(baseAmount - discountAmount);
  const taxRate = Number(plan.taxRate || 0);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new MembershipError(400, 'Tax rate must be between 0 and 100%');
  }
  const taxInclusive = Number(plan.taxInclusive) === 1;
  const taxAmount = roundMoney(taxInclusive
    ? discountedAmount * taxRate / (100 + taxRate || 100)
    : discountedAmount * taxRate / 100);
  const finalAmount = roundMoney(taxInclusive ? discountedAmount : discountedAmount + taxAmount);
  return { baseAmount, discountAmount, taxAmount, finalAmount, taxRate, taxInclusive };
}

async function suggestedStartDate(memberId, client = db) {
  const result = await client.execute({
    sql: `SELECT endDate, gracePeriodDays FROM gym_member_subscriptions
          WHERE memberId = ? AND subscriptionStatus IN ('active', 'pending')
          ORDER BY endDate DESC LIMIT 1`,
    args: [memberId],
  });
  const latest = result.rows[0];
  const latestEnd = latest?.endDate
    ? addDays(latest.endDate, Number(latest.gracePeriodDays || 0))
    : '';
  if (latestEnd >= today()) return addDays(latestEnd, 1);
  return today();
}

function snapshotPlan(plan, amounts) {
  return JSON.stringify({
    name: plan.name,
    code: plan.code,
    category: plan.category,
    durationType: plan.durationType,
    durationValue: Number(plan.durationValue),
    description: plan.description,
    benefits: JSON.parse(plan.benefits || '[]'),
    activationPolicy: plan.activationPolicy,
    gracePeriodDays: Number(plan.gracePeriodDays || 0),
    ...amounts,
  });
}

function serializeSubscription(row) {
  if (!row) return null;
  const subscription = { ...row };
  try {
    subscription.planSnapshot = JSON.parse(subscription.planSnapshot || '{}');
  } catch {
    subscription.planSnapshot = {};
  }
  const date = today();
  const recordedStatus = String(subscription.subscriptionStatus || subscription.status || 'active').toLowerCase();
  let effectiveStatus = recordedStatus;
  if (recordedStatus === 'cancelled' || recordedStatus === 'suspended' || recordedStatus === 'expired') {
    effectiveStatus = recordedStatus;
  } else if (!isValidDate(subscription.startDate) || !isValidDate(subscription.endDate)) {
    effectiveStatus = 'expired';
  } else if (subscription.startDate > date) {
    effectiveStatus = 'pending';
  } else if (addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) < date) {
    effectiveStatus = 'expired';
  } else if (subscription.pendingReason === 'manual'
    || (subscription.activationPolicy === 'paid_only' && subscription.paymentStatus !== 'paid')) {
    effectiveStatus = 'pending';
  } else {
    effectiveStatus = 'active';
  }
  subscription.recordedStatus = recordedStatus;
  subscription.subscriptionStatus = effectiveStatus;
  return subscription;
}

async function createMemberSubscription(memberId, body, renewal = false) {
  const tx = await db.transaction('write');
  try {
    const memberResult = await tx.execute({
      sql: 'SELECT * FROM gym_members WHERE id = ? AND deletedAt IS NULL',
      args: [memberId],
    });
    const member = toArr(memberResult.rows)[0];
    if (!member) throw new MembershipError(404, 'Member not found');

    const planResult = await tx.execute({
      sql: "SELECT * FROM gym_plans WHERE id = ? AND active = 1 AND deletedAt IS NULL",
      args: [String(body.membershipPlanId || '')],
    });
    const plan = toArr(planResult.rows)[0];
    if (!plan) throw new MembershipError(400, 'Select an active membership plan');
    if (renewal && !Number(plan.allowRenewal)) throw new MembershipError(400, 'This plan does not allow renewals');

    const startDate = String(body.startDate || await suggestedStartDate(memberId, tx));
    const endDate = addDuration(startDate, plan.durationType || 'days', Number(plan.durationValue || plan.durationDays || 30));
    const amounts = calculateAmounts(plan, body.additionalDiscount);
    const amountPaid = roundMoney(Number(body.amountPaid || 0));
    if (!Number.isFinite(amountPaid) || amountPaid < 0 || amountPaid > amounts.finalAmount) {
      throw new MembershipError(400, 'Amount paid must be between zero and the final amount');
    }

    const overlapResult = await tx.execute({
      sql: `SELECT id FROM gym_member_subscriptions
            WHERE memberId = ? AND subscriptionStatus IN ('active', 'pending', 'suspended')
              AND startDate <= ? AND DATE(endDate, '+' || COALESCE(gracePeriodDays, 0) || ' days') >= ? LIMIT 1`,
      args: [memberId, endDate, startDate],
    });
    if (overlapResult.rows[0]) {
      throw new MembershipError(409, 'This membership period overlaps an existing subscription');
    }

    if (plan.maxMembers !== null && plan.maxMembers !== undefined) {
      const capacityResult = await tx.execute({
        sql: `SELECT COUNT(DISTINCT memberId) AS total FROM gym_member_subscriptions
              WHERE membershipPlanId = ? AND subscriptionStatus IN ('active', 'pending')
                AND DATE(endDate, '+' || COALESCE(gracePeriodDays, 0) || ' days') >= ? AND memberId <> ?`,
        args: [plan.id, today(), memberId],
      });
      if (Number(capacityResult.rows[0]?.total || 0) >= Number(plan.maxMembers)) {
        throw new MembershipError(409, 'This plan has reached its member limit');
      }
    }

    const paymentStatus = amountPaid >= amounts.finalAmount ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';
    const subscriptionStatus = startDate > today()
      || (plan.activationPolicy === 'paid_only' && paymentStatus !== 'paid')
      ? 'pending'
      : 'active';
    const pendingReason = subscriptionStatus !== 'pending'
      ? ''
      : startDate > today() ? 'scheduled'
        : plan.activationPolicy === 'paid_only' && paymentStatus !== 'paid' ? 'payment' : 'manual';
    const createdAt = now();
    const subscriptionId = randomUUID();
    const paymentId = amountPaid > 0 ? randomUUID() : '';
    const planSnapshotJson = snapshotPlan(plan, amounts);
    await tx.execute({
      sql: `UPDATE gym_member_subscriptions SET subscriptionStatus = 'expired', status = 'expired', updatedAt = ?
            WHERE memberId = ? AND subscriptionStatus = 'active'
              AND DATE(endDate, '+' || COALESCE(gracePeriodDays, 0) || ' days') < ?`,
      args: [createdAt, memberId, today()],
    });
    if (paymentId) {
      await tx.execute({
        sql: `INSERT INTO payments (id, customerId, amount, date, description, createdAt)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [paymentId, memberId, amountPaid, createdAt, `Membership ${renewal ? 'renewal' : 'assignment'}: ${plan.name}`, createdAt],
      });
    }
    await tx.execute({
      sql: `INSERT INTO gym_member_subscriptions
        (id, memberId, membershipPlanId, membershipPlanName, startDate, endDate, amount, discount, status,
         baseAmount, discountAmount, taxAmount, finalAmount, paidAmount, paymentStatus, subscriptionStatus,
         pendingReason, taxRate, taxInclusive, activationPolicy, gracePeriodDays, planSnapshot, paymentId, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        subscriptionId, memberId, plan.id, plan.name, startDate, endDate, amounts.baseAmount, amounts.discountAmount,
        subscriptionStatus, amounts.baseAmount, amounts.discountAmount, amounts.taxAmount, amounts.finalAmount,
        amountPaid, paymentStatus, subscriptionStatus, pendingReason, amounts.taxRate, amounts.taxInclusive ? 1 : 0,
        plan.activationPolicy || 'immediate', Number(plan.gracePeriodDays || 0), planSnapshotJson, paymentId, createdAt, createdAt,
      ],
    });
    if (paymentId) {
      await tx.execute({
        sql: `INSERT INTO gym_membership_payment_links (id, subscriptionId, paymentId, createdAt)
              VALUES (?, ?, ?, ?)`,
        args: [randomUUID(), subscriptionId, paymentId, createdAt],
      });
    }
    if (startDate <= today()) {
      await tx.execute({
        sql: `UPDATE gym_members SET membershipPlanId = ?, startDate = ?, endDate = ?, status = ?, updatedAt = ?
              WHERE id = ? AND deletedAt IS NULL`,
        args: [plan.id, startDate, endDate, subscriptionStatus, createdAt, memberId],
      });
    }
    await tx.execute({
      sql: `INSERT INTO gym_member_audit (id, memberId, action, changes, createdAt)
            VALUES (?, ?, ?, ?, ?)`,
      args: [
        randomUUID(), memberId, renewal ? 'membership_renewed' : 'membership_assigned',
        JSON.stringify({ subscriptionId, membershipPlanId: plan.id, startDate, endDate, ...amounts, amountPaid, paymentStatus }),
        createdAt,
      ],
    });
    await tx.commit();
    return {
      subscription: {
        id: subscriptionId, memberId, membershipPlanId: plan.id, membershipPlanName: plan.name,
        startDate, endDate, amount: amounts.baseAmount, discount: amounts.discountAmount, ...amounts,
        paidAmount: amountPaid, paymentStatus, subscriptionStatus, status: subscriptionStatus,
        planSnapshot: JSON.parse(planSnapshotJson), createdAt, updatedAt: createdAt,
      },
      payment: paymentId ? {
        id: paymentId, customerId: memberId, amount: amountPaid, date: createdAt,
        description: `Membership ${renewal ? 'renewal' : 'assignment'}: ${plan.name}`,
      } : null,
    };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

module.exports = {
  MembershipError,
  addDuration,
  calculateAmounts,
  createMemberSubscription,
  isValidDate,
  serializeSubscription,
  suggestedStartDate,
};
