import { localDate } from '../../../lib/dates';

export const DATE_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7Days', label: 'Last 7 days' },
  { value: 'last30Days', label: 'Last 30 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'thisYear', label: 'This year' },
  { value: 'custom', label: 'Custom range' },
];

export const CHART_PRESETS = [
  { value: 'thisWeek', label: 'This week' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'last30Days', label: 'Last 30 days' },
  { value: 'lastSixMonths', label: 'Last 6 months' },
  { value: 'thisYear', label: 'This year' },
];

function shiftDate(value, days) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}

function firstOfMonth(value) {
  return `${value.slice(0, 7)}-01`;
}

function lastOfMonth(value) {
  const date = new Date(`${value.slice(0, 7)}-01T00:00:00`);
  date.setMonth(date.getMonth() + 1, 0);
  return localDate(date);
}

export function getPresetRange(preset, today = localDate()) {
  if (preset === 'yesterday') {
    const yesterday = shiftDate(today, -1);
    return { from: yesterday, to: yesterday };
  }
  if (preset === 'last7Days') return { from: shiftDate(today, -6), to: today };
  if (preset === 'last30Days') return { from: shiftDate(today, -29), to: today };
  if (preset === 'thisWeek') {
    const day = new Date(`${today}T00:00:00`).getDay();
    const mondayOffset = (day + 6) % 7;
    return { from: shiftDate(today, -mondayOffset), to: today };
  }
  if (preset === 'lastSixMonths') {
    const start = new Date(`${firstOfMonth(today)}T00:00:00`);
    start.setMonth(start.getMonth() - 5);
    return { from: localDate(start), to: today };
  }
  if (preset === 'lastMonth') {
    const previousMonth = new Date(`${firstOfMonth(today)}T00:00:00`);
    previousMonth.setMonth(previousMonth.getMonth() - 1);
    const from = localDate(previousMonth);
    return { from, to: lastOfMonth(from) };
  }
  if (preset === 'thisYear') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (preset === 'thisMonth') return { from: firstOfMonth(today), to: today };
  return { from: today, to: today };
}

export function formatCurrency(value, currency = 'INR') {
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return `₹${(Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN')}`;
  }
}

export function formatLongDate(value) {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function formatRange(from, to) {
  if (!from || !to) return '';
  if (from === to) return formatShortDate(from);
  return `${formatShortDate(from)} – ${formatShortDate(to)}`;
}

export function getGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function comparePeriods(current, previous) {
  const currentValue = Number(current);
  const previousValue = Number(previous);
  if (!Number.isFinite(currentValue) || !Number.isFinite(previousValue) || previousValue <= 0) {
    return { label: 'No prior data', direction: 'neutral' };
  }
  const percentage = ((currentValue - previousValue) / Math.abs(previousValue)) * 100;
  const rounded = Math.round(Math.abs(percentage) * 10) / 10;
  return {
    label: `${percentage > 0 ? '+' : percentage < 0 ? '−' : ''}${rounded}%`,
    direction: percentage > 0 ? 'up' : percentage < 0 ? 'down' : 'neutral',
  };
}
