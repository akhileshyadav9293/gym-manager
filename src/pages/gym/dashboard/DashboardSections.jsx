import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CreditCard,
  Dumbbell,
  ReceiptText,
  RefreshCw,
  Search,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { DashboardChart, DashboardDonut } from './DashboardWidgets';
import { CHART_PRESETS, formatCurrency, formatShortDate, formatTimestamp } from './dashboardUtils';

const chartSeries = {
  revenue: [
    { key: 'revenue', label: 'Selected period', color: '#2563eb', format: 'currency' },
    { key: 'previousRevenue', label: 'Previous period', color: '#94a3b8', format: 'currency' },
  ],
  attendance: [
    { key: 'checkIns', label: 'Total check-ins', color: '#2563eb' },
    { key: 'uniqueMembers', label: 'Unique members', color: '#10b981' },
  ],
  membership: [
    { key: 'newMembers', label: 'New registrations', color: '#2563eb' },
    { key: 'renewals', label: 'Renewals', color: '#8b5cf6' },
    { key: 'activeMembers', label: 'Active memberships', color: '#10b981' },
    { key: 'expiredMembers', label: 'Expired memberships', color: '#f59e0b' },
  ],
};

function Panel({ title, subtitle, icon: Icon, action, children, className = '', id }) {
  return (
    <section id={id} className={`dashboard-card min-w-0 p-5 sm:p-6 ${className}`}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {Icon && <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"><Icon className="h-4.5 w-4.5" aria-hidden="true" /></span>}
          <div>
            <h2 className="font-semibold">{title}</h2>
            {subtitle && <p className="mt-1 text-xs dashboard-muted">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ChartMode({ value, onChange }) {
  return (
    <div className="inline-flex rounded-xl dashboard-soft p-1" role="group" aria-label="Revenue chart style">
      {['line', 'bar'].map(mode => (
        <button
          key={mode}
          type="button"
          onClick={() => onChange(mode)}
          aria-pressed={value === mode}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${value === mode ? 'bg-blue-600 text-white shadow-sm' : 'dashboard-muted hover:text-blue-700 dark:hover:text-blue-300'}`}
        >
          {mode}
        </button>
      ))}
    </div>
  );
}

export function RevenueAnalytics({ data, currency, chartMode, onChartModeChange, rangePreset, onPresetChange }) {
  return (
    <Panel
      title="Revenue analytics"
      subtitle={`${data.period.grouping[0].toUpperCase()}${data.period.grouping.slice(1)} revenue · ${formatShortDate(data.period.from)} – ${formatShortDate(data.period.to)}`}
      icon={CreditCard}
      className="xl:col-span-2"
      action={(
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="revenue-period">Revenue chart period</label>
          <select id="revenue-period" value={rangePreset} onChange={event => onPresetChange(event.target.value)} className="dashboard-control px-3 text-xs font-medium">
            <option value="selected">Selected range</option>
            {CHART_PRESETS.map(preset => <option key={preset.value} value={preset.value}>{preset.label}</option>)}
          </select>
          <ChartMode value={chartMode} onChange={onChartModeChange} />
        </div>
      )}
    >
      <DashboardChart data={data.revenueTrend} series={chartSeries.revenue} mode={chartMode} currency={currency} label="Revenue compared with the previous period" />
      <div className="mt-4 flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-4 text-sm dark:border-slate-700">
        <span className="dashboard-muted">Collected this period</span>
        <span className="font-semibold">{formatCurrency(data.revenue, currency)}</span>
      </div>
    </Panel>
  );
}

export function AttendanceAnalytics({ data }) {
  return (
    <Panel
      title="Attendance analytics"
      subtitle={`${data.periodCheckIns.toLocaleString()} check-ins from ${data.periodUniqueMembers.toLocaleString()} unique members`}
      icon={CalendarDays}
      action={data.attendancePeak
        ? <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Peak: {data.attendancePeak.label} · {data.attendancePeak.checkIns}</span>
        : null}
    >
      <DashboardChart data={data.attendanceTrend} series={chartSeries.attendance} label="Total and unique gym attendance" />
      <p className="mt-4 border-t border-slate-100 pt-4 text-xs dashboard-muted dark:border-slate-700">
        Check-ins count visits; unique members count each member once in the selected range.
      </p>
    </Panel>
  );
}

export function MembershipAnalytics({ data }) {
  return (
    <Panel title="Membership analytics" subtitle="Registrations, renewals, and membership status" icon={UsersRound}>
      <DashboardChart data={data.membershipTrend} series={chartSeries.membership} label="Membership growth and status over time" />
      <div className="mt-6 grid gap-6 border-t border-slate-100 pt-5 dark:border-slate-700 md:grid-cols-2">
        <div>
          <h3 className="mb-4 text-sm font-semibold">Status breakdown</h3>
          <DashboardDonut data={data.statusBreakdown} label="Membership status" />
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold">Active plan distribution</h3>
          {data.planDistribution.length ? (
            <ul className="space-y-3">
              {data.planDistribution.slice(0, 6).map(plan => (
                <li key={plan.name} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate dashboard-muted">{plan.name}</span>
                  <span className="font-semibold">{plan.count}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm dashboard-muted">No active plan assignments.</p>}
          <Link to="/plans" className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:text-blue-800 dark:text-blue-300">
            Membership plans <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </Panel>
  );
}

export function ExpenseAnalytics({ data, currency }) {
  const maxAmount = Math.max(1, ...data.expenseBreakdown.map(item => item.amount));
  return (
    <Panel title="Expenses by category" subtitle="Actual expense records in the selected period" icon={ReceiptText}>
      {data.expenseBreakdown.length ? (
        <ul className="space-y-4">
          {data.expenseBreakdown.map(item => (
            <li key={item.category}>
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="truncate capitalize dashboard-muted">{item.category}</span>
                <span className="shrink-0 font-semibold">{formatCurrency(item.amount, currency)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full dashboard-soft">
                <div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${Math.max(3, (item.amount / maxAmount) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="py-12 text-center text-sm dashboard-muted">No expenses recorded in this period.</p>}
    </Panel>
  );
}

const expiryOptions = [
  { value: 0, label: 'Today' },
  { value: 7, label: 'Next 7 days' },
  { value: 15, label: 'Next 15 days' },
  { value: 30, label: 'Next 30 days' },
];

export function UpcomingRenewals({ data, expiryDays, onExpiryDaysChange }) {
  return (
    <Panel
      title="Upcoming renewals"
      subtitle="Memberships with an active status and an approaching end date"
      icon={RefreshCw}
      className="scroll-mt-24"
      id="upcoming-renewals"
      action={(
        <label className="flex items-center gap-2 text-xs dashboard-muted">
          <span className="sr-only">Expiry period</span>
          <select value={expiryDays} onChange={event => onExpiryDaysChange(Number(event.target.value))} className="dashboard-control px-3 text-xs font-medium">
            {expiryOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      )}
    >
      {data.upcomingMembershipExpiries.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide dashboard-muted">
              <tr>
                <th scope="col" className="px-3 py-3 font-semibold">Member</th>
                <th scope="col" className="px-3 py-3 font-semibold">Plan</th>
                <th scope="col" className="px-3 py-3 font-semibold">Expiry</th>
                <th scope="col" className="px-3 py-3 font-semibold">Remaining</th>
                <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {data.upcomingMembershipExpiries.map(item => (
                <tr key={item.id}>
                  <td className="px-3 py-3">
                    <Link to={`/members/${item.memberId}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">{item.memberName}</Link>
                    <p className="mt-0.5 font-mono text-xs dashboard-muted">{item.memberCode}</p>
                  </td>
                  <td className="px-3 py-3 dashboard-muted">{item.membershipPlanName || 'Membership'}</td>
                  <td className="px-3 py-3 dashboard-muted">{formatShortDate(item.endDate)}</td>
                  <td className="px-3 py-3 font-medium">{item.daysRemaining === 0 ? 'Today' : `${item.daysRemaining} days`}</td>
                  <td className="px-3 py-3"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{item.status}</span></td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-2">
                      <Link to={`/members/${item.memberId}`} title="View member and payment history" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700">History</Link>
                      <Link to={`/members/${item.memberId}/renew`} className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">Renew</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-12 text-center text-sm dashboard-muted">No active memberships expire in this window.</p>
      )}
    </Panel>
  );
}

function TransactionDetails({ transaction, onClose, currency }) {
  if (!transaction) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="transaction-dialog-title" className="dashboard-card w-full max-w-lg p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">Payment record</p>
            <h3 id="transaction-dialog-title" className="mt-1 text-lg font-bold">Transaction details</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close transaction details" className="rounded-lg p-2 dashboard-muted hover:bg-slate-100 dark:hover:bg-slate-700"><X className="h-4 w-4" /></button>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            ['Transaction ID', transaction.id],
            ['Member', transaction.memberName || 'Member not linked'],
            ['Payment date', formatTimestamp(transaction.date)],
            ['Method', transaction.method],
            ['Payment type', transaction.paymentType],
            ['Status', transaction.status],
            ['Amount', formatCurrency(transaction.amount, currency)],
          ].map(([label, value]) => <div key={label}><dt className="text-xs dashboard-muted">{label}</dt><dd className="mt-1 break-words text-sm font-semibold">{value}</dd></div>)}
        </dl>
        {transaction.memberId && (
          <Link to={`/members/${transaction.memberId}`} onClick={onClose} className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">
            View member history <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </section>
    </div>
  );
}

export function RecentTransactions({ data, currency }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const pageSize = 8;
  const statuses = useMemo(() => [...new Set(data.recentTransactions.map(item => item.status))].sort(), [data.recentTransactions]);
  const filtered = useMemo(() => data.recentTransactions.filter(item => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [item.id, item.memberName, item.memberCode, item.paymentType]
      .some(value => String(value || '').toLowerCase().includes(query));
    return matchesSearch && (status === 'all' || item.status === status);
  }), [data.recentTransactions, search, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <Panel
      title="Recent transactions"
      subtitle={`${data.recentTransactionsTotal.toLocaleString()} successful payment records in the selected period`}
      icon={CreditCard}
      className="xl:col-span-2"
      action={<Link to="/payments" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300">All payments <ArrowRight className="h-4 w-4" /></Link>}
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 dashboard-muted" aria-hidden="true" />
          <input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search member, ID, or payment type" className="dashboard-control w-full pl-9 pr-3 text-sm" aria-label="Search payments" />
        </label>
        <label>
          <span className="sr-only">Filter transaction status</span>
          <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="dashboard-control w-full px-3 text-sm sm:w-44">
            <option value="all">All statuses</option>
            {statuses.map(value => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}
          </select>
        </label>
      </div>
      {rows.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide dashboard-muted">
                <tr>
                  {['Transaction ID', 'Member', 'Payment date', 'Method', 'Type', 'Amount', 'Status', 'Actions'].map(label => <th key={label} scope="col" className="px-3 py-3 font-semibold">{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {rows.map(item => (
                  <tr key={item.id}>
                    <td className="max-w-36 truncate px-3 py-3 font-mono text-xs dashboard-muted" title={item.id}>{item.id}</td>
                    <td className="px-3 py-3">
                      {item.memberId ? <Link to={`/members/${item.memberId}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">{item.memberName || item.memberCode || 'View member'}</Link> : <span className="dashboard-muted">Unlinked member</span>}
                    </td>
                    <td className="px-3 py-3 dashboard-muted">{formatTimestamp(item.date)}</td>
                    <td className="px-3 py-3 dashboard-muted">{item.method}</td>
                    <td className="max-w-48 truncate px-3 py-3 dashboard-muted" title={item.paymentType}>{item.paymentType}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold">{formatCurrency(item.amount, currency)}</td>
                    <td className="px-3 py-3"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{item.status.replace(/_/g, ' ')}</span></td>
                    <td className="px-3 py-3"><button type="button" onClick={() => setSelected(item)} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs dashboard-muted">
            <span>Showing {filtered.length ? ((currentPage - 1) * pageSize) + 1 : 0}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} recent records</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600">Previous</button>
              <span>Page {currentPage} of {pageCount}</span>
              <button type="button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600">Next</button>
            </div>
          </div>
        </>
      ) : (
        <p className="py-12 text-center text-sm dashboard-muted">{search || status !== 'all' ? 'No matching payments found.' : 'No payment records in this period.'}</p>
      )}
      <TransactionDetails transaction={selected} onClose={() => setSelected(null)} currency={currency} />
    </Panel>
  );
}

const activityIcons = {
  created: UserPlus,
  membership_assigned: UsersRound,
  membership_renewed: RefreshCw,
  membership_payment_received: CreditCard,
  membership_status_changed: Activity,
  attendance: CalendarDays,
  payment: CreditCard,
  expense: ReceiptText,
  trainer: Dumbbell,
};

export function RecentActivities({ data }) {
  return (
    <Panel title="Recent activity" subtitle="Recorded membership, attendance, payment, and operations events" icon={Activity}>
      {data.activity.length ? (
        <ol className="space-y-0">
          {data.activity.map((item, index) => {
            const Icon = activityIcons[item.type] || Activity;
            return (
              <li key={item.id} className="relative flex gap-3 pb-5 last:pb-0">
                {index < data.activity.length - 1 && <span className="absolute bottom-0 left-4 top-9 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />}
                <span className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{item.memberId
                    ? <><Link to={`/members/${item.memberId}`} className="hover:text-blue-700 hover:underline dark:hover:text-blue-300">{item.memberName || 'Member'}</Link>{' · '}{item.description}</>
                    : item.description}</p>
                  <p className="mt-1 text-xs dashboard-muted">{formatTimestamp(item.occurredAt)}{item.actor ? ` · ${item.actor}` : ''}</p>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="py-12 text-center text-sm dashboard-muted">No activity records in this period.</p>
      )}
    </Panel>
  );
}
