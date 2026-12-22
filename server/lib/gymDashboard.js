const {
  addDays,
  getMembershipStatus,
  isValidDate,
} = require('./gymJsonLogic');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const MAX_EXPIRY_DAYS = new Set([0, 7, 15, 30]);
const weekdayAliases = [
  ['sun', 'sunday'], ['mon', 'monday'], ['tue', 'tuesday'], ['wed', 'wednesday'],
  ['thu', 'thur', 'thurs', 'thursday'], ['fri', 'friday'], ['sat', 'saturday'],
];

function datePart(value) {
  if (typeof value !== 'string') return '';
  const date = value.slice(0, 10);
  return isValidDate(date) ? date : '';
}

function recordDate(record, fields = ['date', 'createdAt']) {
  for (const field of fields) {
    const date = datePart(record?.[field]);
    if (date) return date;
  }
  return '';
}

function inRange(value, from, to) {
  const date = datePart(value);
  return date !== '' && date >= from && date <= to;
}

function amount(value) {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric)
    ? Math.round((numeric + Number.EPSILON) * 100) / 100
    : 0;
}

function rangeDayCount(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS) + 1;
}

function resolveDashboardRange(query, currentDate = new Date().toISOString().slice(0, 10)) {
  const from = String(query.from || query.date || currentDate);
  const to = String(query.to || query.date || currentDate);
  if (!isValidDate(from) || !isValidDate(to) || from > to) {
    return { error: 'A valid dashboard date range is required' };
  }
  const days = rangeDayCount(from, to);
  if (days > MAX_RANGE_DAYS) {
    return { error: `Dashboard date ranges cannot exceed ${MAX_RANGE_DAYS} days` };
  }
  const expiryDays = Number(query.expiryDays === undefined ? 30 : query.expiryDays);
  if (!Number.isInteger(expiryDays) || !MAX_EXPIRY_DAYS.has(expiryDays)) {
    return { error: 'Expiry period must be 0, 7, 15, or 30 days' };
  }
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -(days - 1));
  return {
    range: { from, to, days, previousFrom, previousTo },
    expiryDays,
  };
}

function memberJoinDate(member) {
  return datePart(member.joiningDate) || datePart(member.createdAt);
}

function membersAtDate(state, date) {
  return state.members.filter(member => !member.deletedAt
    && (!memberJoinDate(member) || memberJoinDate(member) <= date));
}

function memberStatusCounts(state, members, date) {
  const counts = { active: 0, expired: 0, pending: 0, suspended: 0 };
  for (const member of members) {
    const status = getMembershipStatus(member, state.subscriptions, date);
    if (Object.hasOwn(counts, status)) counts[status] += 1;
  }
  return counts;
}

function paymentStatus(payment) {
  return String(payment.status || payment.paymentStatus || 'recorded').toLowerCase();
}

function isCollectedPayment(payment) {
  const status = paymentStatus(payment);
  return ![
    'pending',
    'processing',
    'failed',
    'declined',
    'cancelled',
    'canceled',
    'void',
    'refunded',
    'partially_refunded',
    'chargeback',
    'unpaid',
    'authorized',
    'created',
    'incomplete',
    'requires_action',
  ].includes(status);
}

function uniqueCollectedPayments(state) {
  const seen = new Set();
  return state.membershipPayments.filter(payment => {
    if (!isCollectedPayment(payment)) return false;
    if (!payment.id) return true;
    if (seen.has(payment.id)) return false;
    seen.add(payment.id);
    return true;
  });
}

function paymentTotal(payments, from, to) {
  return amount(payments
    .filter(payment => inRange(recordDate(payment), from, to))
    .reduce((sum, payment) => sum + amount(payment.amount), 0));
}

function expenseTotal(expenses, from, to) {
  return amount(expenses
    .filter(expense => inRange(recordDate(expense), from, to))
    .reduce((sum, expense) => sum + amount(expense.amount), 0));
}

function bucketIndex(date, from, grouping) {
  if (grouping === 'month') {
    const start = new Date(`${from}T00:00:00.000Z`);
    const value = new Date(`${date}T00:00:00.000Z`);
    return (value.getUTCFullYear() - start.getUTCFullYear()) * 12
      + value.getUTCMonth() - start.getUTCMonth();
  }
  const offset = rangeDayCount(from, date) - 1;
  return grouping === 'week' ? Math.floor(offset / 7) : offset;
}

function chartBuckets(from, to, grouping) {
  const buckets = [];
  const count = rangeDayCount(from, to);
  for (let offset = 0; offset < count; offset += 1) {
    const date = addDays(from, offset);
    const index = bucketIndex(date, from, grouping);
    if (!buckets[index]) {
      buckets[index] = {
        index,
        date,
        endDate: date,
        label: grouping === 'month' ? date.slice(0, 7) : date,
      };
    }
    buckets[index].endDate = date;
  }
  return buckets.filter(Boolean);
}

function periodGrouping(days) {
  if (days <= 31) return 'day';
  if (days <= 180) return 'week';
  return 'month';
}

function isScheduledOnDate(schedule, date) {
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return new RegExp(`\\b(?:${weekdayAliases[weekday].join('|')})\\b`, 'i')
    .test(String(schedule || ''));
}

function planDistribution(state, members, date) {
  const plans = new Map(state.membershipPlans.map(plan => [plan.id, plan.name]));
  const distribution = new Map();
  for (const member of members) {
    if (getMembershipStatus(member, state.subscriptions, date) !== 'active') continue;
    const activeSubscriptions = state.subscriptions
      .filter(subscription => subscription.memberId === member.id
        && ['active', 'pending'].includes(String(subscription.subscriptionStatus || subscription.status || '').toLowerCase())
        && subscription.startDate <= date
        && addDays(subscription.endDate, Number(subscription.gracePeriodDays || 0)) >= date)
      .sort((left, right) => String(right.endDate).localeCompare(String(left.endDate)));
    const subscription = activeSubscriptions[0];
    const planName = subscription?.membershipPlanName
      || plans.get(subscription?.membershipPlanId || member.membershipPlanId)
      || 'Unassigned';
    distribution.set(planName, (distribution.get(planName) || 0) + 1);
  }
  return [...distribution.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count);
}

function activityDescription(action) {
  const descriptions = {
    created: 'Member registered',
    updated: 'Member profile updated',
    membership_assigned: 'Membership assigned',
    membership_renewed: 'Membership renewed',
    membership_payment_received: 'Payment received',
    membership_status_changed: 'Membership status changed',
  };
  return descriptions[action] || '';
}

function dashboardActivity(state, membersById, payments, from, to) {
  const events = [];
  const paymentIdsInAudit = new Set();
  for (const audit of state.memberAudit) {
    const occurredAt = audit.createdAt;
    if (!inRange(occurredAt, from, to)) continue;
    const description = activityDescription(audit.action);
    if (!description) continue;
    const changes = audit.changes && typeof audit.changes === 'object' ? audit.changes : {};
    if (changes.paymentId) paymentIdsInAudit.add(changes.paymentId);
    events.push({
      id: audit.id,
      type: audit.action,
      description,
      memberId: audit.memberId,
      memberName: membersById.get(audit.memberId)?.name || '',
      occurredAt,
      actor: audit.performedBy || audit.actor || '',
    });
  }

  for (const attendance of state.attendance) {
    if (!inRange(attendance.checkIn || attendance.date, from, to)) continue;
    const member = membersById.get(attendance.memberId);
    events.push({
      id: `attendance-${attendance.id}`,
      type: 'attendance',
      description: 'Member checked in',
      memberId: attendance.memberId,
      memberName: member?.name || '',
      occurredAt: attendance.checkIn || attendance.date,
      actor: attendance.performedBy || '',
    });
  }

  for (const payment of payments) {
    if (paymentIdsInAudit.has(payment.id) || !inRange(recordDate(payment), from, to)) continue;
    events.push({
      id: `payment-${payment.id}`,
      type: 'payment',
      description: 'Payment recorded',
      memberId: payment.customerId || '',
      memberName: membersById.get(payment.customerId)?.name || '',
      occurredAt: payment.date || payment.createdAt,
      actor: payment.performedBy || '',
    });
  }

  for (const expense of state.expenses) {
    if (!inRange(recordDate(expense), from, to)) continue;
    events.push({
      id: `expense-${expense.id}`,
      type: 'expense',
      description: expense.description || 'Expense recorded',
      occurredAt: expense.createdAt || expense.date,
      actor: expense.performedBy || '',
    });
  }

  for (const trainer of state.trainers) {
    if (!inRange(trainer.createdAt, from, to)) continue;
    events.push({
      id: `trainer-${trainer.id}`,
      type: 'trainer',
      description: 'Trainer added',
      occurredAt: trainer.createdAt,
      actor: trainer.performedBy || '',
    });
  }

  return events
    .sort((left, right) => String(right.occurredAt).localeCompare(String(left.occurredAt)))
    .slice(0, 20);
}

function buildDashboard(state, range, expiryDays, now = new Date()) {
  const { from, to, days, previousFrom, previousTo } = range;
  const currentDate = now.toISOString().slice(0, 10);
  const membersById = new Map(state.members.filter(member => !member.deletedAt).map(member => [member.id, member]));
  const currentMembers = membersAtDate(state, to);
  const previousMembers = membersAtDate(state, previousTo);
  const currentStatuses = memberStatusCounts(state, currentMembers, to);
  const previousStatuses = memberStatusCounts(state, previousMembers, previousTo);
  const statusBreakdown = Object.entries(currentStatuses).map(([status, count]) => ({ status, count }));
  const collectedPayments = uniqueCollectedPayments(state);
  const periodPayments = collectedPayments.filter(payment => inRange(recordDate(payment), from, to));
  const previousPeriodPayments = collectedPayments.filter(payment => inRange(recordDate(payment), previousFrom, previousTo));
  const periodExpenses = state.expenses.filter(expense => inRange(recordDate(expense), from, to));
  const previousPeriodExpenses = state.expenses.filter(expense => inRange(recordDate(expense), previousFrom, previousTo));
  const revenue = paymentTotal(periodPayments, from, to);
  const previousRevenue = paymentTotal(previousPeriodPayments, previousFrom, previousTo);
  const expenses = expenseTotal(periodExpenses, from, to);
  const previousExpenses = expenseTotal(previousPeriodExpenses, previousFrom, previousTo);
  const periodAttendance = state.attendance.filter(record => inRange(record.date, from, to));
  const previousAttendance = state.attendance.filter(record => inRange(record.date, previousFrom, previousTo));
  const grouping = periodGrouping(days);
  const buckets = chartBuckets(from, to, grouping);
  const revenueByBucket = new Map();
  const previousRevenueByBucket = new Map();
  const checkInsByBucket = new Map();
  const uniqueMembersByBucket = new Map();
  const previousCheckInsByBucket = new Map();
  const registrationsByBucket = new Map();
  const renewalsByBucket = new Map();

  const addToBucket = (map, index, value) => map.set(index, (map.get(index) || 0) + value);
  for (const payment of periodPayments) {
    const date = recordDate(payment);
    addToBucket(revenueByBucket, bucketIndex(date, from, grouping), amount(payment.amount));
  }
  for (const payment of previousPeriodPayments) {
    const date = recordDate(payment);
    addToBucket(previousRevenueByBucket, bucketIndex(date, previousFrom, grouping), amount(payment.amount));
  }
  const uniqueCheckIns = new Map();
  for (const attendance of periodAttendance) {
    const index = bucketIndex(recordDate(attendance, ['date']), from, grouping);
    addToBucket(checkInsByBucket, index, 1);
    if (!uniqueCheckIns.has(index)) uniqueCheckIns.set(index, new Set());
    uniqueCheckIns.get(index).add(attendance.memberId);
  }
  for (const [index, members] of uniqueCheckIns) uniqueMembersByBucket.set(index, members.size);
  for (const attendance of previousAttendance) {
    addToBucket(previousCheckInsByBucket, bucketIndex(recordDate(attendance, ['date']), previousFrom, grouping), 1);
  }

  for (const member of currentMembers) {
    const joined = memberJoinDate(member);
    if (joined && joined >= from && joined <= to) {
      addToBucket(registrationsByBucket, bucketIndex(joined, from, grouping), 1);
    }
  }
  for (const event of state.memberAudit) {
    if (!String(event.action || '').includes('renew') || !inRange(event.createdAt, from, to)) continue;
    addToBucket(renewalsByBucket, bucketIndex(recordDate(event, ['createdAt']), from, grouping), 1);
  }

  const revenueTrend = buckets.map(bucket => ({
    date: bucket.date,
    label: bucket.label,
    revenue: amount(revenueByBucket.get(bucket.index) || 0),
    previousRevenue: amount(previousRevenueByBucket.get(bucket.index) || 0),
  }));
  const attendanceTrend = buckets.map(bucket => ({
    date: bucket.date,
    label: bucket.label,
    checkIns: checkInsByBucket.get(bucket.index) || 0,
    uniqueMembers: uniqueMembersByBucket.get(bucket.index) || 0,
    previousCheckIns: previousCheckInsByBucket.get(bucket.index) || 0,
  }));
  const membershipTrend = buckets.map(bucket => {
    const bucketMembers = membersAtDate(state, bucket.endDate);
    const statuses = memberStatusCounts(state, bucketMembers, bucket.endDate);
    return {
      date: bucket.date,
      label: bucket.label,
      newMembers: registrationsByBucket.get(bucket.index) || 0,
      renewals: renewalsByBucket.get(bucket.index) || 0,
      activeMembers: statuses.active,
      expiredMembers: statuses.expired,
    };
  });

  const activeMemberIds = new Set(currentMembers
    .filter(member => getMembershipStatus(member, state.subscriptions, to) === 'active')
    .map(member => member.id));
  const todayVisits = state.attendance.filter(record => record.date === to);
  const todayCheckedInIds = new Set(todayVisits.map(record => record.memberId));
  const currentMonthStart = `${to.slice(0, 7)}-01`;
  const monthlyCollections = paymentTotal(collectedPayments, currentMonthStart, to);
  const monthlyExpenses = expenseTotal(state.expenses, currentMonthStart, to);
  const outstandingSubscriptions = state.subscriptions
    .filter(subscription => {
      const member = membersById.get(subscription.memberId);
      if (!member || getMembershipStatus(member, state.subscriptions, currentDate) === 'expired') return false;
      const status = String(subscription.subscriptionStatus || subscription.status || '').toLowerCase();
      return !['cancelled', 'expired'].includes(status);
    })
    .map(subscription => ({
      subscription,
      balance: Math.max(0, amount(subscription.finalAmount ?? subscription.amount) - amount(subscription.paidAmount)),
    }))
    .filter(item => item.balance > 0);
  const pendingMemberIds = new Set(outstandingSubscriptions.map(item => item.subscription.memberId));
  const expiryUntil = addDays(currentDate, expiryDays);
  const upcomingMembershipExpiries = state.subscriptions
    .filter(subscription => {
      const member = membersById.get(subscription.memberId);
      return member
        && getMembershipStatus(member, state.subscriptions, currentDate) === 'active'
        && isValidDate(subscription.endDate)
        && subscription.endDate >= currentDate
        && subscription.endDate <= expiryUntil;
    })
    .sort((left, right) => String(left.endDate).localeCompare(String(right.endDate)))
    .slice(0, 100)
    .map(subscription => {
      const member = membersById.get(subscription.memberId);
      return {
        id: subscription.id,
        memberId: member.id,
        memberCode: member.memberCode || member.id,
        memberName: member.name || '',
        membershipPlanName: subscription.membershipPlanName || '',
        endDate: subscription.endDate,
        daysRemaining: rangeDayCount(currentDate, subscription.endDate) - 1,
        status: getMembershipStatus(member, state.subscriptions, currentDate),
      };
    });
  const membersForRecentVisits = new Set(currentMembers.map(member => member.id));
  const recentVisits = periodAttendance
    .filter(record => membersForRecentVisits.has(record.memberId))
    .sort((left, right) => String(right.checkIn || right.date).localeCompare(String(left.checkIn || left.date)))
    .slice(0, 5)
    .map(record => {
      const member = membersById.get(record.memberId);
      return {
        ...record,
        memberName: member?.name || '',
        memberCode: member?.memberCode || member?.id || '',
      };
    });
  const recentTransactions = periodPayments
    .sort((left, right) => String(right.date || right.createdAt).localeCompare(String(left.date || left.createdAt)))
    .slice(0, 100)
    .map(payment => ({
      id: String(payment.id || ''),
      memberId: payment.customerId || '',
      memberName: membersById.get(payment.customerId)?.name || '',
      memberCode: membersById.get(payment.customerId)?.memberCode || '',
      date: payment.date || payment.createdAt || '',
      method: payment.paymentMethod || payment.method || 'Not recorded',
      type: 'membership_payment',
      paymentType: payment.type || payment.paymentType || payment.description || 'Membership payment',
      description: payment.description || payment.paymentType || 'Membership payment',
      amount: amount(payment.amount),
      status: paymentStatus(payment),
    }));
  const expenseCategories = new Map();
  for (const expense of periodExpenses) {
    const category = String(expense.category || 'other');
    expenseCategories.set(category, amount((expenseCategories.get(category) || 0) + amount(expense.amount)));
  }
  const expenseBreakdown = [...expenseCategories.entries()]
    .map(([category, total]) => ({ category, amount: total }))
    .sort((left, right) => right.amount - left.amount);
  const activity = dashboardActivity(state, membersById, collectedPayments, from, to);
  const recentTransactionsTotal = periodPayments.length;
  const paymentMemberIds = new Set(periodPayments.map(payment => payment.customerId).filter(Boolean));
  const previousPaymentMemberIds = new Set(previousPeriodPayments.map(payment => payment.customerId).filter(Boolean));
  const uniqueMemberAttendance = new Set(periodAttendance.map(record => record.memberId));
  const previousUniqueAttendance = new Set(previousAttendance.map(record => record.memberId));
  const maxAttendanceBucket = attendanceTrend.reduce((best, item) =>
    item.checkIns > (best?.checkIns || 0) ? item : best, null);

  return {
    date: to,
    gymName: state.settings.gymName || state.settings.gym_name || 'FitGM',
    currency: /^[A-Z]{3}$/.test(state.settings.currency || '') ? state.settings.currency : 'INR',
    period: { ...range, grouping },
    totalMembers: currentMembers.length,
    activeMembers: currentStatuses.active,
    inactiveMembers: currentMembers.length - currentStatuses.active,
    activePercentage: currentMembers.length
      ? Math.round((currentStatuses.active / currentMembers.length) * 1000) / 10
      : 0,
    totalMembersPrevious: previousMembers.length,
    activeMembersPrevious: previousStatuses.active,
    newMembers: currentMembers.filter(member => {
      const joined = memberJoinDate(member);
      return joined && joined >= from && joined <= to;
    }).length,
    newMembersPrevious: previousMembers.filter(member => {
      const joined = memberJoinDate(member);
      return joined && joined >= previousFrom && joined <= previousTo;
    }).length,
    todayVisits: todayVisits.length,
    todayAttendance: todayVisits.length,
    periodCheckIns: periodAttendance.length,
    periodUniqueMembers: uniqueMemberAttendance.size,
    previousPeriodCheckIns: previousAttendance.length,
    previousPeriodUniqueMembers: previousUniqueAttendance.size,
    uniquePaymentMembers: paymentMemberIds.size,
    previousUniquePaymentMembers: previousPaymentMemberIds.size,
    membersNotCheckedIn: [...activeMemberIds].filter(id => !todayCheckedInIds.has(id)).length,
    activeTrainers: state.trainers.filter(trainer => String(trainer.status || '').toLowerCase() === 'active').length,
    classesScheduledToday: state.classes.filter(group =>
      String(group.status || '').toLowerCase() === 'active'
      && isScheduledOnDate(group.schedule, to)).length,
    equipmentAlerts: {
      needsMaintenance: state.equipment.filter(item => String(item.condition || '').toLowerCase() !== 'good').length,
      damagedOrUnavailable: state.equipment.filter(item => /damaged|unavailable|out of service/i.test(String(item.condition || ''))).length,
    },
    revenue,
    previousRevenue,
    expenses,
    previousExpenses,
    netProfit: amount(revenue - expenses),
    previousNetProfit: amount(previousRevenue - previousExpenses),
    pendingPayments: amount(outstandingSubscriptions.reduce((sum, item) => sum + item.balance, 0)),
    pendingPaymentCount: pendingMemberIds.size,
    pendingSubscriptionCount: outstandingSubscriptions.length,
    monthlyCollections,
    monthlyRevenue: revenue,
    monthlyExpenses,
    netBalance: amount(monthlyCollections - monthlyExpenses),
    upcomingMembershipExpiries,
    recentVisits,
    recentTransactions,
    recentTransactionsTotal,
    activity,
    statusBreakdown,
    planDistribution: planDistribution(state, currentMembers, to),
    expenseBreakdown,
    revenueTrend,
    attendanceTrend,
    membershipTrend,
    attendancePeak: maxAttendanceBucket
      ? { label: maxAttendanceBucket.label, checkIns: maxAttendanceBucket.checkIns }
      : null,
  };
}

module.exports = {
  buildDashboard,
  resolveDashboardRange,
};
