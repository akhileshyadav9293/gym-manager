const { randomUUID } = require('crypto');

const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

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
  const taxInclusive = Number(plan.taxInclusive) === 1 || plan.taxInclusive === true;
  const taxAmount = roundMoney(taxInclusive
    ? discountedAmount * taxRate / (100 + taxRate || 100)
    : discountedAmount * taxRate / 100);
  const finalAmount = roundMoney(taxInclusive ? discountedAmount : discountedAmount + taxAmount);
  return { baseAmount, discountAmount, taxAmount, finalAmount, taxRate, taxInclusive };
}

function snapshotPlan(plan, amounts) {
  let benefits = plan.benefits || [];
  if (typeof benefits === 'string') {
    try {
      benefits = JSON.parse(benefits);
    } catch {
      benefits = [];
    }
  }
  return {
    name: plan.name,
    code: plan.code,
    category: plan.category,
    durationType: plan.durationType,
    durationValue: Number(plan.durationValue),
    description: plan.description,
    benefits,
    activationPolicy: plan.activationPolicy,
    gracePeriodDays: Number(plan.gracePeriodDays || 0),
    ...amounts,
  };
}

function serializeSubscription(row, date = today()) {
  if (!row) return null;
  const subscription = { ...row };
  if (typeof subscription.planSnapshot === 'string') {
    try {
      subscription.planSnapshot = JSON.parse(subscription.planSnapshot || '{}');
    } catch {
      subscription.planSnapshot = {};
    }
  }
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

function getMembershipStatus(member, subscriptions = [], date = today()) {
  const storedStatus = String(member.status || 'active').toLowerCase();
  if (storedStatus === 'suspended' || storedStatus === 'paused') return 'suspended';

  const relevant = subscriptions.filter(subscription => subscription.memberId === member.id);
  const inCoverage = subscription => isValidDate(subscription.startDate)
    && isValidDate(subscription.endDate)
    && subscription.startDate <= date
    && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= date;
  if (relevant.some(subscription => subscription.subscriptionStatus === 'suspended' && inCoverage(subscription))) {
    return 'suspended';
  }
  if (relevant.some(subscription => {
    const status = subscription.subscriptionStatus || subscription.status;
    const eligible = status === 'active' || (status === 'pending' && subscription.pendingReason === 'scheduled');
    return eligible && inCoverage(subscription)
      && (subscription.activationPolicy !== 'paid_only' || subscription.paymentStatus === 'paid');
  })) return 'active';
  if (relevant.some(subscription => ['active', 'pending'].includes(subscription.subscriptionStatus || subscription.status)
    && subscription.startDate > date)) return 'pending';
  if (relevant.some(subscription => subscription.subscriptionStatus === 'pending' && inCoverage(subscription))) return 'pending';
  if (relevant.length) return 'expired';
  if (storedStatus === 'pending' || (member.startDate && member.startDate > date)) return 'pending';
  if (member.endDate && member.endDate < date) return 'expired';
  return 'active';
}

function suggestMembershipStartDate(subscriptions, memberId, date = today()) {
  const current = subscriptions
    .filter(subscription => subscription.memberId === memberId
      && ['active', 'pending'].includes(subscription.subscriptionStatus || subscription.status))
    .sort((left, right) => String(right.endDate).localeCompare(String(left.endDate)))[0];
  if (!current?.endDate) return date;
  const latestEnd = addDays(current.endDate, Number(current.gracePeriodDays || 0));
  return latestEnd >= date ? addDays(latestEnd, 1) : date;
}

function createMemberSubscription(state, memberId, body, renewal = false) {
  const member = state.members.find(item => item.id === memberId && !item.deletedAt);
  if (!member) throw new MembershipError(404, 'Member not found');
  const plan = state.membershipPlans.find(item =>
    item.id === String(body.membershipPlanId || '') && Number(item.active) && !item.deletedAt);
  if (!plan) throw new MembershipError(400, 'Select an active membership plan');
  if (renewal && !Number(plan.allowRenewal)) throw new MembershipError(400, 'This plan does not allow renewals');

  const startDate = String(body.startDate || suggestMembershipStartDate(state.subscriptions, memberId));
  const endDate = addDuration(startDate, plan.durationType || 'days', Number(plan.durationValue || plan.durationDays || 30));
  const amounts = calculateAmounts(plan, body.additionalDiscount);
  const amountPaid = roundMoney(Number(body.amountPaid || 0));
  if (!Number.isFinite(amountPaid) || amountPaid < 0 || amountPaid > amounts.finalAmount) {
    throw new MembershipError(400, 'Amount paid must be between zero and the final amount');
  }
  const overlapping = state.subscriptions.some(subscription =>
    subscription.memberId === memberId
      && ['active', 'pending', 'suspended'].includes(subscription.subscriptionStatus || subscription.status)
      && subscription.startDate <= endDate
      && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= startDate);
  if (overlapping) throw new MembershipError(409, 'This membership period overlaps an existing subscription');

  if (plan.maxMembers !== null && plan.maxMembers !== undefined) {
    const activeMembers = new Set(state.subscriptions
      .filter(subscription => subscription.membershipPlanId === plan.id
        && ['active', 'pending'].includes(subscription.subscriptionStatus || subscription.status)
        && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= today()
        && subscription.memberId !== memberId)
      .map(subscription => subscription.memberId));
    if (activeMembers.size >= Number(plan.maxMembers)) {
      throw new MembershipError(409, 'This plan has reached its member limit');
    }
  }

  const date = today();
  const paymentStatus = amountPaid >= amounts.finalAmount ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid';
  const subscriptionStatus = startDate > date
    || (plan.activationPolicy === 'paid_only' && paymentStatus !== 'paid')
    ? 'pending' : 'active';
  const pendingReason = subscriptionStatus !== 'pending'
    ? ''
    : startDate > date ? 'scheduled'
      : plan.activationPolicy === 'paid_only' && paymentStatus !== 'paid' ? 'payment' : 'manual';
  const createdAt = new Date().toISOString();
  const id = randomUUID();
  const paymentId = amountPaid > 0 ? randomUUID() : '';
  const planSnapshot = snapshotPlan(plan, amounts);
  const subscription = {
    id,
    memberId,
    membershipPlanId: plan.id,
    membershipPlanName: plan.name,
    startDate,
    endDate,
    amount: amounts.baseAmount,
    discount: amounts.discountAmount,
    ...amounts,
    paidAmount: amountPaid,
    paymentStatus,
    subscriptionStatus,
    pendingReason,
    status: subscriptionStatus,
    activationPolicy: plan.activationPolicy || 'immediate',
    gracePeriodDays: Number(plan.gracePeriodDays || 0),
    planSnapshot,
    paymentId,
    createdAt,
    updatedAt: createdAt,
  };
  let payment = null;
  if (paymentId) {
    payment = {
      id: paymentId,
      customerId: memberId,
      amount: amountPaid,
      date: createdAt,
      description: `Membership ${renewal ? 'renewal' : 'assignment'}: ${plan.name}`,
      createdAt,
    };
    state.membershipPayments.push(payment);
  }
  state.subscriptions.forEach(existing => {
    if (existing.memberId === memberId
      && existing.subscriptionStatus === 'active'
      && addDays(existing.endDate, Number(existing.gracePeriodDays || 0)) < date) {
      existing.subscriptionStatus = 'expired';
      existing.status = 'expired';
      existing.updatedAt = createdAt;
    }
  });
  state.subscriptions.push(subscription);
  if (paymentId) {
    state.membershipPaymentLinks.push({ id: randomUUID(), subscriptionId: id, paymentId, createdAt });
  }
  if (startDate <= date) {
    Object.assign(member, {
      membershipPlanId: plan.id,
      startDate,
      endDate,
      status: subscriptionStatus,
      updatedAt: createdAt,
    });
  }
  state.memberAudit.push({
    id: randomUUID(),
    memberId,
    action: renewal ? 'membership_renewed' : 'membership_assigned',
    changes: { subscriptionId: id, membershipPlanId: plan.id, startDate, endDate, ...amounts, amountPaid, paymentStatus },
    createdAt,
  });
  return { subscription, payment };
}

module.exports = {
  MembershipError,
  addDays,
  addDuration,
  calculateAmounts,
  createMemberSubscription,
  getMembershipStatus,
  isValidDate,
  roundMoney,
  serializeSubscription,
  snapshotPlan,
  suggestMembershipStartDate,
  today,
};
