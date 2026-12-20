function getMembershipStatus(member, today = new Date().toISOString().slice(0, 10)) {
  const storedStatus = String(member.status || 'active').toLowerCase();
  if (storedStatus === 'suspended' || storedStatus === 'paused') return 'suspended';
  if (storedStatus === 'pending' || (member.startDate && member.startDate > today)) return 'pending';
  if (member.endDate && member.endDate < today) return 'expired';
  return 'active';
}

function membershipStatusSql(alias = 'm') {
  return `CASE
    WHEN LOWER(${alias}.status) IN ('suspended', 'paused') THEN 'suspended'
    WHEN LOWER(${alias}.status) = 'pending'
      OR (${alias}.startDate <> '' AND ${alias}.startDate > DATE('now')) THEN 'pending'
    WHEN ${alias}.endDate <> '' AND ${alias}.endDate < DATE('now') THEN 'expired'
    ELSE 'active'
  END`;
}

module.exports = { getMembershipStatus, membershipStatusSql };
