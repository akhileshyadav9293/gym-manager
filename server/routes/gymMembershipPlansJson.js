const express = require('express');
const { randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');
const {
  MembershipError,
  addDays,
  calculateAmounts,
  createMemberSubscription,
  isValidDate,
  serializeSubscription,
  today,
} = require('../lib/gymJsonLogic');

const router = express.Router();
const now = () => new Date().toISOString();
const durationTypes = new Set(['days', 'weeks', 'months', 'years']);
const planStatuses = new Set(['active', 'inactive']);
const subscriptionStatuses = new Set(['pending', 'active', 'expired', 'suspended', 'cancelled']);
const durationInDays = (type, value) => Number(value) * ({ days: 1, weeks: 7, months: 30, years: 365 }[type] || 1);

function isWithinMembershipCoverage(subscription, date = today()) {
  return isValidDate(subscription.startDate)
    && isValidDate(subscription.endDate)
    && subscription.startDate <= date
    && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= date;
}

function isEnabled(value, fallback = true) {
  if (value === undefined) return fallback ? 1 : 0;
  return value === true || value === 1 || value === '1' ? 1 : 0;
}

function parseBenefits(value) {
  if (Array.isArray(value)) return value;
  try {
    return JSON.parse(value || '[]');
  } catch {
    return [];
  }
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
    ? null : Number(body.maxMembers);
  let benefits;
  try {
    benefits = body.benefits === undefined
      ? []
      : typeof body.benefits === 'string' ? JSON.parse(body.benefits) : body.benefits;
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
      taxInclusive: isEnabled(body.taxInclusive),
      benefits: benefits.map(benefit => ({
        name: benefit.name.trim(),
        description: String(benefit.description || '').trim(),
        included: benefit.included !== false,
        usageLimit: benefit.usageLimit === null || benefit.usageLimit === undefined || benefit.usageLimit === ''
          ? null : Number(benefit.usageLimit),
      })),
      maxMembers, allowRenewal: isEnabled(body.allowRenewal), allowAutoRenewal: isEnabled(body.allowAutoRenewal, false),
      gracePeriodDays, activationPolicy, active: status === 'active' ? 1 : 0,
    },
  };
}

function serializePlan(row) {
  if (!row) return null;
  const plan = { ...row, benefits: parseBenefits(row.benefits) };
  if (!Number(plan.basePrice) && Number(plan.price)) plan.basePrice = Number(plan.price);
  if (plan.durationType === 'days' && Number(plan.durationDays) !== 30 && Number(plan.durationValue) === 30) {
    plan.durationValue = Number(plan.durationDays) || 30;
  }
  return plan;
}

function findPlan(state, id, includeArchived = false) {
  const plan = state.membershipPlans.find(item => item.id === id && (includeArchived || !item.deletedAt));
  return serializePlan(plan);
}

function planMemberCount(state, planId) {
  return new Set(state.subscriptions
    .filter(subscription => subscription.membershipPlanId === planId
      && ['active', 'pending'].includes(subscription.subscriptionStatus || subscription.status)
      && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= today())
    .map(subscription => subscription.memberId)).size;
}

function errorResponse(res, error) {
  if (error instanceof MembershipError) return res.status(error.status).json({ error: error.message });
  if (/membership plan code/i.test(error.message || '')) return res.status(409).json({ error: 'A plan with this code already exists' });
  return res.status(500).json({ error: error.message || 'Membership request failed' });
}

function createPlan(state, data) {
  const code = data.code || `PLAN-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  if (state.membershipPlans.some(plan => plan.code && plan.code.toLowerCase() === code.toLowerCase() && !plan.deletedAt)) {
    throw new Error('Membership plan code already exists');
  }
  const createdAt = now();
  const plan = { ...data, id: randomUUID(), code, createdAt, updatedAt: createdAt };
  state.membershipPlans.push(plan);
  return serializePlan(plan);
}

router.get('/membership-plans/stats', async (req, res) => {
  try {
    const state = await readState();
    const plans = state.membershipPlans.filter(plan => !plan.deletedAt);
    const activeSubscribers = new Set(state.subscriptions
      .filter(subscription => ['active', 'pending'].includes(subscription.subscriptionStatus || subscription.status)
        && subscription.startDate <= today()
        && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= today()
        && (subscription.activationPolicy !== 'paid_only' || subscription.paymentStatus === 'paid'))
      .map(subscription => subscription.memberId));
    res.json({
      totalPlans: plans.length,
      activePlans: plans.filter(plan => Number(plan.active)).length,
      inactivePlans: plans.filter(plan => !Number(plan.active)).length,
      membersWithActiveSubscriptions: activeSubscribers.size,
    });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/membership-plans', async (req, res) => {
  const page = Number(req.query.page || 1);
  const pageSize = Number(req.query.pageSize || 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return res.status(400).json({ error: 'Page must be positive and pageSize must be between 1 and 100' });
  }
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || '');
  if (status && status !== 'all' && !planStatuses.has(status)) return res.status(400).json({ error: 'Plan status filter is invalid' });
  const durationType = String(req.query.durationType || '');
  if (durationType && durationType !== 'all' && !durationTypes.has(durationType)) return res.status(400).json({ error: 'Duration filter is invalid' });
  const sortBy = String(req.query.sortBy || 'createdAt');
  const sortOrder = String(req.query.sortOrder || 'desc').toLowerCase();
  if (!['name', 'price', 'duration', 'createdAt'].includes(sortBy) || !['asc', 'desc'].includes(sortOrder)) {
    return res.status(400).json({ error: 'Sort field or direction is invalid' });
  }
  try {
    const state = await readState();
    let plans = state.membershipPlans.filter(plan => !plan.deletedAt
      && (!search || [plan.name, plan.code, plan.description].some(value => String(value || '').toLowerCase().includes(search)))
      && (!status || status === 'all' || (Number(plan.active) ? 'active' : 'inactive') === status)
      && (!durationType || durationType === 'all' || plan.durationType === durationType));
    const valueFor = plan => sortBy === 'name' ? plan.name.toLowerCase()
      : sortBy === 'price' ? Number(plan.basePrice || plan.price || 0)
        : sortBy === 'duration' ? Number(plan.durationDays || 0) : plan.createdAt;
    plans.sort((a, b) => {
      const left = valueFor(a);
      const right = valueFor(b);
      const comparison = typeof left === 'number' ? left - right : String(left).localeCompare(String(right));
      return (sortOrder === 'asc' ? comparison : -comparison) || String(a.id).localeCompare(String(b.id));
    });
    const total = plans.length;
    const items = plans.slice((page - 1) * pageSize, page * pageSize)
      .map(plan => ({ ...serializePlan(plan), memberCount: planMemberCount(state, plan.id) }));
    res.json({ items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/membership-plans', async (req, res) => {
  const validated = validatePlan(req.body);
  if (validated.error) return res.status(400).json({ error: validated.error });
  try {
    const plan = await updateState(state => createPlan(state, validated.data));
    res.status(201).json(plan);
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/membership-plans/:id', async (req, res) => {
  try {
    const state = await readState();
    const plan = findPlan(state, req.params.id);
    if (!plan) return res.status(404).json({ error: 'Membership plan not found' });
    const history = state.subscriptions
      .filter(subscription => subscription.membershipPlanId === plan.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 100)
      .map(subscription => ({
        ...serializeSubscription(subscription),
        memberName: state.members.find(member => member.id === subscription.memberId)?.name || '',
        memberCode: state.members.find(member => member.id === subscription.memberId)?.memberCode || '',
      }));
    res.json({
      plan,
      assignedMembers: planMemberCount(state, plan.id),
      subscriptionHistory: history,
      pricing: calculateAmounts(plan),
    });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.patch('/membership-plans/:id', async (req, res) => {
  try {
    const updated = await updateState(state => {
      const current = findPlan(state, req.params.id);
      if (!current) return null;
      const validated = validatePlan({
        ...current,
        ...req.body,
        status: req.body.status || (req.body.active === undefined ? (current.active ? 'active' : 'inactive') : undefined),
      });
      if (validated.error) throw new MembershipError(400, validated.error);
      const plan = state.membershipPlans.find(item => item.id === req.params.id);
      const code = validated.data.code || plan.code;
      if (state.membershipPlans.some(item => item.id !== plan.id && !item.deletedAt
        && item.code.toLowerCase() === code.toLowerCase())) throw new Error('Membership plan code already exists');
      Object.assign(plan, validated.data, { code, updatedAt: now() });
      return serializePlan(plan);
    });
    if (!updated) return res.status(404).json({ error: 'Membership plan not found' });
    res.json(updated);
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/membership-plans/:id/duplicate', async (req, res) => {
  try {
    const plan = await updateState(state => {
      const source = findPlan(state, req.params.id);
      if (!source) return null;
      const validated = validatePlan({
        ...source,
        name: String(req.body.name || `${source.name} copy`).trim(),
        code: String(req.body.code || '').trim().toUpperCase(),
        status: 'active',
      });
      if (validated.error) throw new MembershipError(400, validated.error);
      return createPlan(state, validated.data);
    });
    if (!plan) return res.status(404).json({ error: 'Membership plan not found' });
    res.status(201).json(plan);
  } catch (error) {
    errorResponse(res, error);
  }
});

router.patch('/membership-plans/:id/status', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!planStatuses.has(status)) return res.status(400).json({ error: 'Plan status must be active or inactive' });
  try {
    const plan = await updateState(state => {
      const item = state.membershipPlans.find(record => record.id === req.params.id && !record.deletedAt);
      if (!item) return null;
      item.active = status === 'active' ? 1 : 0;
      item.updatedAt = now();
      return serializePlan(item);
    });
    if (!plan) return res.status(404).json({ error: 'Membership plan not found' });
    res.json(plan);
  } catch (error) {
    errorResponse(res, error);
  }
});

router.delete('/membership-plans/:id', async (req, res) => {
  try {
    const archived = await updateState(state => {
      const plan = state.membershipPlans.find(item => item.id === req.params.id && !item.deletedAt);
      if (!plan) return false;
      plan.active = 0;
      plan.deletedAt = now();
      plan.updatedAt = plan.deletedAt;
      return true;
    });
    if (!archived) return res.status(404).json({ error: 'Membership plan not found' });
    res.json({ success: true });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/memberships/expiring', async (req, res) => {
  const days = Number(req.query.days || 7);
  if (!Number.isInteger(days) || days < 0 || days > 365) return res.status(400).json({ error: 'Days must be between 0 and 365' });
  try {
    const until = addDays(today(), days);
    const state = await readState();
    const items = state.subscriptions
      .filter(subscription => subscription.subscriptionStatus === 'active'
        && subscription.endDate >= today() && subscription.endDate <= until)
      .sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)))
      .slice(0, 500)
      .map(subscription => {
        const member = state.members.find(item => item.id === subscription.memberId) || {};
        return { ...serializeSubscription(subscription), memberName: member.name || '', memberPhone: member.phone || '', memberCode: member.memberCode || '' };
      });
    res.json(items);
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/memberships/reports', async (req, res) => {
  try {
    const state = await readState();
    const groups = new Map();
    let billed = 0;
    let collected = 0;
    let outstanding = 0;
    for (const subscription of state.subscriptions) {
      const key = `${subscription.subscriptionStatus || subscription.status}|${subscription.paymentStatus || 'unpaid'}`;
      groups.set(key, (groups.get(key) || 0) + 1);
      billed += Number(subscription.finalAmount || 0);
      collected += Number(subscription.paidAmount || 0);
      outstanding += Math.max(0, Number(subscription.finalAmount || 0) - Number(subscription.paidAmount || 0));
    }
    res.json({
      statusBreakdown: [...groups.entries()].map(([key, total]) => {
        const [subscriptionStatus, paymentStatus] = key.split('|');
        return { subscriptionStatus, paymentStatus, total };
      }),
      amounts: { billed, collected, outstanding },
    });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/memberships/billing', async (req, res) => {
  try {
    const state = await readState();
    const membersById = new Map(state.members.filter(member => !member.deletedAt).map(member => [member.id, member]));
    const items = state.subscriptions
      .filter(subscription => (subscription.subscriptionStatus || subscription.status) !== 'cancelled')
      .flatMap(subscription => {
        const member = membersById.get(subscription.memberId);
        const billedAmount = Number(subscription.finalAmount ?? subscription.amount ?? 0);
        const paidAmount = Number(subscription.paidAmount || 0);
        const balance = Math.round((billedAmount - paidAmount) * 100) / 100;
        if (!member || !Number.isFinite(balance) || balance <= 0) return [];
        return [{
          ...serializeSubscription(subscription),
          memberId: member.id,
          memberName: member.name || '',
          memberPhone: member.phone || '',
          memberCode: member.memberCode || member.id,
          billedAmount,
          paidAmount,
          balance,
        }];
      })
      .sort((left, right) => String(left.endDate).localeCompare(String(right.endDate))
        || String(left.memberName).localeCompare(String(right.memberName)));
    res.json({
      items,
      currency: /^[A-Z]{3}$/.test(state.settings.currency || '') ? state.settings.currency : 'INR',
    });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.get('/members/:memberId/memberships', async (req, res) => {
  try {
    const state = await readState();
    if (!state.members.some(member => member.id === req.params.memberId && !member.deletedAt)) {
      return res.status(404).json({ error: 'Member not found' });
    }
    res.json(state.subscriptions
      .filter(subscription => subscription.memberId === req.params.memberId)
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)) || String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(serializeSubscription));
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/members/:memberId/memberships', (req, res) => assignMembership(req, res, false));
router.post('/members/:memberId/memberships/renew', (req, res) => assignMembership(req, res, true));

async function assignMembership(req, res, renewal) {
  try {
    const result = await updateState(state => createMemberSubscription(state, req.params.memberId, req.body, renewal));
    res.status(201).json({
      subscription: serializeSubscription(result.subscription),
      payment: result.payment,
    });
  } catch (error) {
    errorResponse(res, error);
  }
}

router.get('/memberships/:subscriptionId', async (req, res) => {
  try {
    const state = await readState();
    const subscription = state.subscriptions.find(item => item.id === req.params.subscriptionId);
    if (!subscription) return res.status(404).json({ error: 'Membership subscription not found' });
    const member = state.members.find(item => item.id === subscription.memberId) || {};
    res.json({
      ...serializeSubscription(subscription),
      memberName: member.name || '',
      memberCode: member.memberCode || '',
    });
  } catch (error) {
    errorResponse(res, error);
  }
});

router.patch('/memberships/:subscriptionId/status', async (req, res) => {
  const status = String(req.body.status || '').toLowerCase();
  if (!subscriptionStatuses.has(status)) return res.status(400).json({ error: 'Subscription status is invalid' });
  try {
    const result = await updateState(state => {
      const subscription = state.subscriptions.find(item => item.id === req.params.subscriptionId);
      if (!subscription) return null;
      if (status === 'active') {
        if (!isWithinMembershipCoverage(subscription)) throw new MembershipError(409, 'Only subscriptions within their coverage period can be activated');
        if (subscription.activationPolicy === 'paid_only' && subscription.paymentStatus !== 'paid') {
          throw new MembershipError(409, 'This plan requires full payment before activation');
        }
      }
      subscription.subscriptionStatus = status;
      subscription.pendingReason = status === 'pending' ? 'manual' : '';
      subscription.status = status;
      subscription.updatedAt = now();
      const member = state.members.find(item => item.id === subscription.memberId);
      if (member && subscription.startDate <= today()) {
        member.status = status === 'cancelled' || status === 'expired' ? member.status : status;
        member.updatedAt = subscription.updatedAt;
      }
      if (member) {
        state.memberAudit.push({
          id: randomUUID(), memberId: member.id, action: 'membership_status_changed',
          changes: { subscriptionId: subscription.id, status }, createdAt: subscription.updatedAt,
        });
      }
      return serializeSubscription(subscription);
    });
    if (!result) return res.status(404).json({ error: 'Membership subscription not found' });
    res.json(result);
  } catch (error) {
    errorResponse(res, error);
  }
});

router.post('/memberships/:subscriptionId/payments', async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Payment amount must be greater than zero' });
  try {
    const result = await updateState(state => {
      const subscription = state.subscriptions.find(item => item.id === req.params.subscriptionId);
      if (!subscription) throw new MembershipError(404, 'Membership subscription not found');
      const effective = serializeSubscription(subscription);
      if (['cancelled', 'expired'].includes(effective.subscriptionStatus)) {
        throw new MembershipError(409, 'Payment cannot be added to a cancelled or expired subscription');
      }
      const paidAmount = Number(subscription.paidAmount || 0);
      const balance = Math.round((Number(subscription.finalAmount) - paidAmount) * 100) / 100;
      if (amount > balance) throw new MembershipError(400, 'Payment cannot exceed the outstanding balance');
      const newPaidAmount = Math.round((paidAmount + amount) * 100) / 100;
      const paymentStatus = newPaidAmount >= Number(subscription.finalAmount) ? 'paid' : 'partial';
      const createdAt = now();
      const paymentId = randomUUID();
      const payment = {
        id: paymentId,
        customerId: subscription.memberId,
        amount,
        date: createdAt,
        description: `Membership payment: ${subscription.membershipPlanName}`,
        createdAt,
      };
      state.membershipPayments.push(payment);
      state.membershipPaymentLinks.push({ id: randomUUID(), subscriptionId: subscription.id, paymentId, createdAt });
      let updatedStatus = subscription.subscriptionStatus;
      if (subscription.activationPolicy === 'paid_only' && paymentStatus === 'paid'
        && isWithinMembershipCoverage(subscription, createdAt.slice(0, 10))) updatedStatus = 'active';
      subscription.paidAmount = newPaidAmount;
      subscription.paymentStatus = paymentStatus;
      subscription.paymentId = paymentId;
      subscription.subscriptionStatus = updatedStatus;
      subscription.pendingReason = updatedStatus === 'active' ? '' : subscription.pendingReason;
      subscription.status = updatedStatus;
      subscription.updatedAt = createdAt;
      const member = state.members.find(item => item.id === subscription.memberId);
      if (member && updatedStatus === 'active') {
        Object.assign(member, {
          membershipPlanId: subscription.membershipPlanId,
          startDate: subscription.startDate,
          endDate: subscription.endDate,
          status: 'active',
          updatedAt: createdAt,
        });
      }
      if (member) {
        state.memberAudit.push({
          id: randomUUID(), memberId: member.id, action: 'membership_payment_received',
          changes: { subscriptionId: subscription.id, paymentId, amount, paymentStatus }, createdAt,
        });
      }
      return {
        payment,
        paidAmount: newPaidAmount,
        balance: Math.round((Number(subscription.finalAmount) - newPaidAmount) * 100) / 100,
        paymentStatus,
        subscriptionStatus: updatedStatus,
      };
    });
    res.status(201).json(result);
  } catch (error) {
    errorResponse(res, error);
  }
});

module.exports = router;
