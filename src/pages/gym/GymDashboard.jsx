import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  CalendarCheck,
  CalendarRange,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Dumbbell,
  RefreshCw,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiGetGymDashboard } from '../../lib/api';
import { localDate } from '../../lib/dates';
import {
  AttendanceAnalytics,
  ExpenseAnalytics,
  MembershipAnalytics,
  RecentActivities,
  RecentTransactions,
  RevenueAnalytics,
  UpcomingRenewals,
} from './dashboard/DashboardSections';
import {
  DashboardKpiCard,
  DashboardSkeleton,
} from './dashboard/DashboardWidgets';
import {
  CHART_PRESETS,
  DATE_PRESETS,
  comparePeriods,
  formatCurrency,
  formatLongDate,
  formatRange,
  getGreeting,
  getPresetRange,
} from './dashboard/dashboardUtils';
import './dashboard/dashboard.css';

const additionalRangeOptions = [
  { value: 'thisWeek', label: 'This week' },
  { value: 'lastSixMonths', label: 'Last 6 months' },
];
const rangeOptions = [
  ...DATE_PRESETS.filter(item => item.value !== 'custom'),
  ...additionalRangeOptions,
  DATE_PRESETS.find(item => item.value === 'custom'),
];

function isValidRange(from, to) {
  const validDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(from) || !validDate(to) || from > to) return false;
  const days = Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86400000) + 1;
  return days >= 1 && days <= 366;
}

function DashboardHeader({
  data,
  username,
  preset,
  range,
  onPresetChange,
  onDateChange,
  expiryDays,
  onExpiryDaysChange,
  onRefresh,
  refreshing,
}) {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsCount = (data?.upcomingMembershipExpiries.length || 0) + (data?.pendingPaymentCount || 0);
  const gymName = data?.gymName || 'FitGM';

  return (
    <header className="mb-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Dashboard breadcrumb" className="flex items-center gap-1.5 text-xs dashboard-muted">
          <Link to="/" className="hover:text-blue-700 dark:hover:text-blue-300">Home</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-semibold" aria-current="page">Dashboard</span>
        </nav>
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotificationsOpen(open => !open)}
            aria-label={`Notifications${notificationsCount ? `, ${notificationsCount} items` : ''}`}
            aria-expanded={notificationsOpen}
            className="dashboard-control relative inline-flex h-10 w-10 items-center justify-center hover:text-blue-700 dark:hover:text-blue-300"
          >
            <Bell className="h-4.5 w-4.5" aria-hidden="true" />
            {notificationsCount > 0 && <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">{Math.min(notificationsCount, 99)}</span>}
          </button>
          {notificationsOpen && (
            <div className="dashboard-card absolute right-0 top-12 z-30 w-72 p-4 shadow-xl">
              <p className="font-semibold">Gym alerts</p>
              <p className="mt-2 text-sm dashboard-muted">
                {data?.upcomingMembershipExpiries.length || 0} memberships in the selected expiry window
              </p>
              <p className="mt-1 text-sm dashboard-muted">
                {data?.pendingPaymentCount || 0} members have an outstanding balance
              </p>
              <a href="#upcoming-renewals" onClick={() => setNotificationsOpen(false)} className="mt-4 inline-flex text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">Review renewals</a>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700 dark:text-blue-300">{gymName} · Membership &amp; Operations</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{getGreeting()}, {username}!</h1>
          <p className="mt-1 text-sm dashboard-muted">Here&apos;s what&apos;s happening with your gym today.</p>
          <p className="mt-3 inline-flex items-center gap-2 text-sm font-medium dashboard-muted">
            <CalendarRange className="h-4 w-4 text-blue-600 dark:text-blue-300" aria-hidden="true" />
            {formatLongDate(localDate())}
          </p>
          <p className="mt-1 text-xs dashboard-muted">Analytics period: {formatRange(range.from, range.to)}</p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-44 text-xs font-semibold dashboard-muted">
            Dashboard period
            <select value={preset} onChange={event => onPresetChange(event.target.value)} className="dashboard-control mt-1 block w-full px-3 text-sm font-medium">
              {rangeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {preset === 'custom' && (
            <>
              <label className="text-xs font-semibold dashboard-muted">
                From
                <input type="date" value={range.from} onChange={event => onDateChange('from', event.target.value)} className="dashboard-control mt-1 block px-3 text-sm font-medium" />
              </label>
              <label className="text-xs font-semibold dashboard-muted">
                To
                <input type="date" value={range.to} onChange={event => onDateChange('to', event.target.value)} className="dashboard-control mt-1 block px-3 text-sm font-medium" />
              </label>
            </>
          )}
          <label className="text-xs font-semibold dashboard-muted">
            Renewals
            <select value={expiryDays} onChange={event => onExpiryDaysChange(Number(event.target.value))} className="dashboard-control mt-1 block px-3 text-sm font-medium">
              <option value="0">Today</option>
              <option value="7">Next 7 days</option>
              <option value="15">Next 15 days</option>
              <option value="30">Next 30 days</option>
            </select>
          </label>
          <button type="button" onClick={onRefresh} disabled={refreshing} className="dashboard-control inline-flex items-center gap-2 px-3 text-sm font-semibold transition-colors hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 dark:hover:text-blue-300">
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Refresh</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function ErrorNotice({ message, onRetry, stale = false }) {
  return (
    <div role="alert" className="mb-5 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200 sm:flex-row sm:items-center sm:justify-between">
      <span>{message}{stale ? ' Showing the last successfully loaded dashboard.' : ''}</span>
      <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline">Try again</button>
    </div>
  );
}

function OperationsSnapshot({ data }) {
  return (
    <section aria-label="Gym operations snapshot" className="dashboard-card flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <span className="text-xs font-bold uppercase tracking-wide dashboard-muted">Operations</span>
      <span className="inline-flex items-center gap-2 text-sm"><Activity className="h-4 w-4 text-violet-600 dark:text-violet-300" aria-hidden="true" /><strong>{data.activeTrainers}</strong><span className="dashboard-muted">active trainers</span></span>
      <span className="inline-flex items-center gap-2 text-sm"><CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" /><strong>{data.classesScheduledToday}</strong><span className="dashboard-muted">classes on {data.period.to}</span></span>
      <span className="inline-flex items-center gap-2 text-sm"><Dumbbell className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" /><strong>{data.equipmentAlerts.needsMaintenance}</strong><span className="dashboard-muted">equipment alerts</span></span>
      <Link to="/attendance" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">Open attendance <ChevronRight className="h-4 w-4" /></Link>
    </section>
  );
}

export default function GymDashboard() {
  const [username] = useState(() => localStorage.getItem('app_username') || 'Admin');
  const [preset, setPreset] = useState('thisMonth');
  const [range, setRange] = useState(() => getPresetRange('thisMonth'));
  const [expiryDays, setExpiryDays] = useState(30);
  const [chartMode, setChartMode] = useState('line');
  const [data, setData] = useState(null);
  const [requestStatus, setRequestStatus] = useState({ key: '', error: '' });
  const [reload, setReload] = useState(0);
  const requestKey = `${range.from}:${range.to}:${expiryDays}:${reload}`;
  const invalidRange = !isValidRange(range.from, range.to);
  const loading = !invalidRange && requestStatus.key !== requestKey;
  const error = invalidRange
    ? 'Choose a valid date range no longer than 366 days.'
    : requestStatus.key === requestKey ? requestStatus.error : '';

  useEffect(() => {
    let cancelled = false;
    if (!isValidRange(range.from, range.to)) return () => { cancelled = true; };
    apiGetGymDashboard({ from: range.from, to: range.to, expiryDays })
      .then(result => {
        if (!cancelled) {
          setData(result);
          setRequestStatus({ key: requestKey, error: '' });
        }
      })
      .catch(requestError => {
        if (!cancelled) {
          setRequestStatus({
            key: requestKey,
            error: requestError.message || 'Could not load dashboard data.',
          });
        }
      });
    return () => { cancelled = true; };
  }, [range.from, range.to, expiryDays, reload, requestKey]);

  const currentRangeIsChartPreset = CHART_PRESETS.some(item => item.value === preset);
  const setPresetRange = value => {
    setPreset(value);
    if (value !== 'custom') setRange(getPresetRange(value));
  };
  const setCustomDate = (field, value) => {
    setPreset('custom');
    setRange(current => ({ ...current, [field]: value }));
  };
  const onChartPresetChange = value => {
    if (value === 'selected') return;
    setPresetRange(value);
  };
  const refresh = () => setReload(value => value + 1);

  const kpis = useMemo(() => {
    if (!data) return [];
    return [
      {
        label: 'Total members',
        value: data.totalMembers.toLocaleString(),
        detail: `${data.activeMembers} active · ${data.inactiveMembers} inactive · ${data.newMembers} new in range`,
        trend: comparePeriods(data.totalMembers, data.totalMembersPrevious),
        icon: UsersRound,
        href: '/members',
        tooltip: 'Registered members and their status at the end of the selected period.',
        accent: 'blue',
      },
      {
        label: 'Active members',
        value: data.activeMembers.toLocaleString(),
        detail: `${data.activePercentage}% of registered members`,
        trend: comparePeriods(data.activeMembers, data.activeMembersPrevious),
        icon: UsersRound,
        href: '/members',
        tooltip: 'Membership status is calculated from the recorded membership dates and status rules.',
        accent: 'emerald',
      },
      {
        label: 'Attendance check-ins',
        value: data.periodCheckIns.toLocaleString(),
        detail: `${data.periodUniqueMembers} unique members in range`,
        trend: comparePeriods(data.periodCheckIns, data.previousPeriodCheckIns),
        icon: CalendarCheck,
        href: '/attendance',
        tooltip: 'Total visits and unique members from attendance records.',
        accent: 'violet',
      },
      {
        label: 'Revenue collected',
        value: formatCurrency(data.revenue, data.currency),
        detail: `${data.recentTransactionsTotal} payment records`,
        trend: comparePeriods(data.revenue, data.previousRevenue),
        icon: CircleDollarSign,
        href: '/reports',
        tooltip: 'Recorded successful payments for the selected period.',
        accent: 'blue',
      },
      {
        label: 'Pending payments',
        value: formatCurrency(data.pendingPayments, data.currency),
        detail: `${data.pendingPaymentCount} members · current outstanding balance`,
        icon: Wallet,
        href: '/payments',
        tooltip: 'Outstanding balances on memberships not cancelled or expired.',
        accent: 'rose',
      },
      {
        label: 'Expiring memberships',
        value: data.upcomingMembershipExpiries.length.toLocaleString(),
        detail: `Within ${expiryDays === 0 ? 'today' : `the next ${expiryDays} days`}`,
        icon: Clock3,
        href: '#upcoming-renewals',
        tooltip: 'Active memberships expiring in the selected upcoming window.',
        accent: 'amber',
      },
      {
        label: 'Expenses',
        value: formatCurrency(data.expenses, data.currency),
        detail: `${data.expenseBreakdown.length} expense categories`,
        trend: comparePeriods(data.expenses, data.previousExpenses),
        icon: Wallet,
        href: '/expenses/history',
        tooltip: 'Expense records for the selected period.',
        accent: 'rose',
      },
      {
        label: 'Net profit',
        value: formatCurrency(data.netProfit, data.currency),
        detail: 'Revenue minus expenses for selected period',
        trend: comparePeriods(data.netProfit, data.previousNetProfit),
        icon: CircleDollarSign,
        href: '/reports',
        tooltip: 'Collected revenue less recorded expenses for the selected period.',
        accent: data.netProfit < 0 ? 'rose' : 'emerald',
      },
    ];
  }, [data, expiryDays]);

  if (loading && !data) return <DashboardSkeleton />;

  if (!data) {
    return (
      <section className="dashboard-page">
        <DashboardHeader
          data={null}
          username={username}
          preset={preset}
          range={range}
          onPresetChange={setPresetRange}
          onDateChange={setCustomDate}
          expiryDays={expiryDays}
          onExpiryDaysChange={setExpiryDays}
          onRefresh={refresh}
          refreshing={loading}
        />
        {error && <ErrorNotice message={error} onRetry={refresh} />}
      </section>
    );
  }

  return (
    <section className="dashboard-page space-y-5">
      <DashboardHeader
        data={data}
        username={username}
        preset={preset}
        range={range}
        onPresetChange={setPresetRange}
        onDateChange={setCustomDate}
        expiryDays={expiryDays}
        onExpiryDaysChange={setExpiryDays}
        onRefresh={refresh}
        refreshing={loading}
      />

      {error && <ErrorNotice message={error} onRetry={refresh} stale />}
      {loading && <div role="status" className="h-1 overflow-hidden rounded-full bg-blue-100 dark:bg-slate-700"><div className="h-full w-1/3 animate-pulse rounded-full bg-blue-600" /></div>}

      {!data.totalMembers && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
          <span>No members are registered for this date. Add a member to begin tracking gym activity.</span>
          <Link to="/members/new" className="font-semibold underline">Add your first member</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(card => <DashboardKpiCard key={card.label} {...card} />)}
      </div>

      <OperationsSnapshot data={data} />

      <div className="grid gap-5 xl:grid-cols-2">
        <RevenueAnalytics
          data={data}
          currency={data.currency}
          chartMode={chartMode}
          onChartModeChange={setChartMode}
          rangePreset={currentRangeIsChartPreset ? preset : 'selected'}
          onPresetChange={onChartPresetChange}
        />
        <AttendanceAnalytics data={data} />
        <MembershipAnalytics data={data} />
        <ExpenseAnalytics data={data} currency={data.currency} />
      </div>

      <UpcomingRenewals data={data} expiryDays={expiryDays} onExpiryDaysChange={setExpiryDays} />

      <div className="grid gap-5 xl:grid-cols-2">
        <RecentTransactions data={data} currency={data.currency} />
        <RecentActivities data={data} />
      </div>
    </section>
  );
}
