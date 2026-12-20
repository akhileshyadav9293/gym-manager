function getMembershipStatus(member, today = new Date().toISOString().slice(0, 10)) {
  const storedStatus = String(member.status || 'active').toLowerCase();
  if (storedStatus === 'suspended' || storedStatus === 'paused') return 'suspended';
  const effectiveSubscriptionStatus = String(member.effectiveMembershipStatus || '').toLowerCase();
  if (['active', 'expired', 'pending', 'suspended'].includes(effectiveSubscriptionStatus)) {
    return effectiveSubscriptionStatus;
  }
  if (storedStatus === 'pending' || (member.startDate && member.startDate > today)) return 'pending';
  if (member.endDate && member.endDate < today) return 'expired';
  return 'active';
}

function membershipStatusSql(alias = 'm') {
  return `CASE
    WHEN LOWER(${alias}.status) IN ('suspended', 'paused') THEN 'suspended'
    WHEN EXISTS (
      SELECT 1 FROM gym_member_subscriptions s
      WHERE s.memberId = ${alias}.id AND s.subscriptionStatus = 'suspended'
        AND s.startDate <= DATE('now') AND s.endDate >= DATE('now')
    ) THEN 'suspended'
    WHEN EXISTS (
      SELECT 1 FROM gym_member_subscriptions s
      WHERE s.memberId = ${alias}.id
        AND (s.subscriptionStatus = 'active'
          OR (s.subscriptionStatus = 'pending' AND s.pendingReason = 'scheduled'))
        AND s.startDate <= DATE('now')
        AND DATE(s.endDate, '+' || COALESCE(s.gracePeriodDays, 0) || ' days') >= DATE('now')
        AND (s.activationPolicy <> 'paid_only' OR s.paymentStatus = 'paid')
    ) THEN 'active'
    WHEN EXISTS (
      SELECT 1 FROM gym_member_subscriptions s
      WHERE s.memberId = ${alias}.id
        AND s.subscriptionStatus IN ('active', 'pending')
        AND s.startDate > DATE('now')
    ) THEN 'pending'
    WHEN EXISTS (
      SELECT 1 FROM gym_member_subscriptions s
      WHERE s.memberId = ${alias}.id AND s.subscriptionStatus = 'pending'
        AND s.startDate <= DATE('now')
        AND DATE(s.endDate, '+' || COALESCE(s.gracePeriodDays, 0) || ' days') >= DATE('now')
    ) THEN 'pending'
    WHEN EXISTS (
      SELECT 1 FROM gym_member_subscriptions s WHERE s.memberId = ${alias}.id
    ) THEN 'expired'
    WHEN LOWER(${alias}.status) = 'pending'
      OR (${alias}.startDate <> '' AND ${alias}.startDate > DATE('now')) THEN 'pending'
    WHEN ${alias}.endDate <> '' AND ${alias}.endDate < DATE('now') THEN 'expired'
    ELSE 'active'
  END`;
}

module.exports = { getMembershipStatus, membershipStatusSql };
