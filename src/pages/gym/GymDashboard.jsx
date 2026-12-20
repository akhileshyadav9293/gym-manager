import { useEffect, useState } from 'react';
import { Activity, ArrowRight, CalendarCheck, CircleDollarSign, Clock3, Dumbbell, UsersRound, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiGetGymDashboard } from '../../lib/api';
import { localDate } from '../../lib/dates';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

function DashboardHeader() {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-semibold text-primary-600 dark:text-primary-400">
          {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">Gym overview</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Your members, operations, and finances at a glance.
        </p>
      </div>
      <Link to="/attendance" className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
        <CalendarCheck className="h-4 w-4" /> Open attendance
      </Link>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <section aria-label="Loading gym dashboard" className="animate-pulse">
      <div className="mb-6 flex items-end justify-between">
        <div className="space-y-2">
          <div className="h-4 w-36 rounded bg-gray-200 dark:bg-gray-700" />
          <div className="h-7 w-48 rounded bg-gray-200 dark:bg-gray-700" />
          <div className="h-4 w-72 max-w-full rounded bg-gray-200 dark:bg-gray-700" />
        </div>
        <div className="h-10 w-40 rounded-xl bg-gray-200 dark:bg-gray-700" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-36 rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <div className="h-10 w-10 rounded-xl bg-gray-200 dark:bg-gray-700" />
            <div className="mt-4 h-4 w-28 rounded bg-gray-200 dark:bg-gray-700" />
            <div className="mt-2 h-8 w-16 rounded bg-gray-200 dark:bg-gray-700" />
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
        <div className="h-72 rounded-2xl border border-gray-100 bg-white dark:border-gray-700 dark:bg-gray-800" />
        <div className="h-72 rounded-2xl border border-gray-100 bg-white dark:border-gray-700 dark:bg-gray-800" />
      </div>
    </section>
  );
}

function formatTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function GymDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiGetGymDashboard(localDate())
      .then(result => {
        if (!cancelled) setData(result);
      })
      .catch(err => {
        if (!cancelled) setError(err.message || 'Could not load the gym dashboard.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <section>
        <DashboardHeader />
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300 sm:flex-row sm:items-center sm:justify-between">
          <span>{error || 'Dashboard data is unavailable.'}</span>
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setError('');
              setLoading(true);
              setReload(value => value + 1);
            }}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  const stats = [
    {
      label: 'Active members',
      value: data.activeMembers,
      detail: `${data.totalMembers} total registered`,
      icon: UsersRound,
      color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
    },
    {
      label: "Today's visits",
      value: data.todayVisits,
      detail: `${data.membersNotCheckedIn} active members have not checked in`,
      icon: CalendarCheck,
      color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
    },
    {
      label: 'Trainers',
      value: data.activeTrainers,
      detail: `${data.classesScheduledToday} classes scheduled today`,
      icon: Activity,
      color: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300',
    },
    {
      label: 'Equipment alerts',
      value: data.equipmentAlerts.needsMaintenance,
      detail: `${data.equipmentAlerts.damagedOrUnavailable} damaged or unavailable`,
      icon: Dumbbell,
      color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
    },
  ];

  const quickLinks = [
    { label: 'Add member', to: '/members/new' },
    { label: 'Record attendance', to: '/attendance' },
    { label: 'Create payment', to: '/payments' },
    { label: 'Add expense', to: '/expenses/add' },
  ];

  return (
    <section>
      <DashboardHeader />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, detail, icon: Icon, color }) => (
          <div key={label} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex items-start justify-between">
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${color}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-xs font-medium text-gray-400">Today</span>
            </div>
            <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">{label}</p>
            <p className="mt-1 text-3xl font-bold text-gray-900 dark:text-gray-100">{value}</p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-gray-900 dark:text-gray-100">Recent visits</h2>
              <p className="mt-1 text-xs text-gray-500">Latest member check-ins</p>
            </div>
            <Link to="/attendance" className="inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:text-primary-700">
              View all attendance <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {data.recentVisits.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="text-xs uppercase text-gray-500 dark:text-gray-400">
                  <tr>
                    <th className="px-2 py-2 font-medium">Member</th>
                    <th className="px-2 py-2 font-medium">Member ID</th>
                    <th className="px-2 py-2 font-medium">Check-in</th>
                    <th className="px-2 py-2 font-medium">Check-out</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {data.recentVisits.map(visit => (
                    <tr key={visit.id}>
                      <td className="px-2 py-3 font-medium text-gray-800 dark:text-gray-100">{visit.memberName}</td>
                      <td className="px-2 py-3 text-gray-500 dark:text-gray-400">{visit.memberCode}</td>
                      <td className="px-2 py-3 text-gray-600 dark:text-gray-300">{formatTime(visit.checkIn)}</td>
                      <td className="px-2 py-3 text-gray-600 dark:text-gray-300">{formatTime(visit.checkOut)}</td>
                      <td className="px-2 py-3 capitalize text-gray-600 dark:text-gray-300">{visit.status || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-gray-500">
              <Clock3 className="mx-auto mb-2 h-6 w-6 text-gray-300" />
              No visits recorded yet.
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-3 flex items-center gap-2 text-gray-500">
              <CircleDollarSign className="h-4 w-4" />
              <span className="text-sm font-medium">This month</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-gray-500">Collected</p>
                <p className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300">{money(data.monthlyCollections)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Expenses</p>
                <p className="mt-1 text-lg font-bold text-rose-600 dark:text-rose-300">{money(data.monthlyExpenses)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Net balance</p>
                <p className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">{money(data.netBalance)}</p>
              </div>
            </div>
            <Link to="/reports" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:text-primary-700">
              View reports <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-3 flex items-center gap-2 text-gray-500">
              <Wallet className="h-4 w-4" />
              <span className="text-sm font-medium">Quick links</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              {quickLinks.map(link => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="rounded-xl bg-gray-50 p-3 font-medium text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
