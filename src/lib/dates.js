export const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const localMonth = (date = new Date()) => localDate(date).slice(0, 7);

export function membershipExpiryDate(startDate, plan) {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !plan) return '';
  const date = new Date(`${startDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== startDate) return '';
  const duration = Number(plan.durationValue || plan.durationDays || 30);
  if (!Number.isInteger(duration) || duration < 1) return '';
  if (plan.durationType === 'weeks') date.setUTCDate(date.getUTCDate() + duration * 7 - 1);
  else if (plan.durationType === 'months' || plan.durationType === 'years') {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    if (plan.durationType === 'months') date.setUTCMonth(date.getUTCMonth() + duration);
    else date.setUTCFullYear(date.getUTCFullYear() + duration);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay) - 1);
  } else date.setUTCDate(date.getUTCDate() + duration - 1);
  return date.toISOString().slice(0, 10);
}
