import { useEffect, useState } from 'react';
import { Activity, ArrowRight, CalendarCheck, CircleDollarSign, Clock3, Dumbbell, UsersRound, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiGetAttendance, apiGetExpenses, apiGetGymResource, apiGetPayments } from '../../lib/api';
import { localDate } from '../../lib/dates';

const dateKey = (date = new Date()) => localDate(date);
const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

export default function GymDashboard() {
  const [data, setData] = useState({ members: [], plans: [], trainers: [], classes: [], equipment: [], attendance: [], payments: [], expenses: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [members, plans, trainers, classes, equipment, attendance, payments, expenses] = await Promise.all([
          apiGetGymResource('members'),
          apiGetGymResource('plans'),
          apiGetGymResource('trainers'),
          apiGetGymResource('classes'),
          apiGetGymResource('equipment'),
          apiGetAttendance(dateKey()),
          apiGetPayments(),
          apiGetExpenses(),
        ]);
        setData({ members, plans, trainers, classes, equipment, attendance, payments, expenses });
      } catch (err) {
        setError(err.message || 'Could not load the gym dashboard.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const monthPrefix = dateKey().slice(0, 7);
  const monthPayments = data.payments.filter(payment => String(payment.date).startsWith(monthPrefix));
  const monthExpenses = data.expenses.filter(expense => String(expense.date).startsWith(monthPrefix));
  const revenue = monthPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const expenses = monthExpenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const activeMembers = data.members.filter(member => member.status === 'active' && (!member.endDate || member.endDate >= dateKey())).length;
  const needsMaintenance = data.equipment.filter(item => item.condition !== 'good').length;
  const membersById = new Map(data.members.map(member => [member.id, member]));
  const recentVisits = [...data.attendance].sort((a, b) => b.checkIn.localeCompare(a.checkIn)).slice(0, 5);

  const stats = [
    { label: 'Active members', value: activeMembers, detail: `${data.members.length} total members`, icon: UsersRound, color: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300' },
    { label: "Today's visits", value: data.attendance.length, detail: `${Math.max(0, activeMembers - data.attendance.length)} active members not checked in`, icon: CalendarCheck, color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
    { label: 'Trainers', value: data.trainers.filter(trainer => trainer.status === 'active').length, detail: `${data.classes.filter(group => group.status === 'active').length} classes scheduled`, icon: Activity, color: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' },
    { label: 'Equipment alerts', value: needsMaintenance, detail: 'Items needing attention', icon: Dumbbell, color: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
  ];

  if (loading) return <p className="p-8 text-center text-sm text-gray-500">Loading gym dashboard...</p>;

  return (
    <section>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-sm font-semibold text-primary-600 dark:text-primary-400">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p><h1 className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">Gym overview</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Your members, operations, and finances at a glance.</p></div>
        <Link to="/attendance" className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"><CalendarCheck className="h-4 w-4" /> Open attendance</Link>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, detail, icon: Icon, color }) => (
          <div key={label} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex items-start justify-between"><span className={`flex h-11 w-11 items-center justify-center rounded-xl ${color}`}><Icon className="h-5 w-5" /></span><span className="text-xs font-medium text-gray-400">Today</span></div>
            <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">{label}</p><p className="mt-1 text-3xl font-bold text-gray-900 dark:text-gray-100">{value}</p><p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-gray-900 dark:text-gray-100">Recent visits</h2><p className="mt-1 text-xs text-gray-500">Members checked in today</p></div><Link to="/attendance" className="inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:text-primary-700">All attendance <ArrowRight className="h-4 w-4" /></Link></div>
          {recentVisits.length ? <div className="divide-y divide-gray-100 dark:divide-gray-700">{recentVisits.map(record => <div key={record.id} className="flex items-center justify-between py-3"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><UsersRound className="h-4 w-4" /></span><div><p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{membersById.get(record.memberId)?.name || 'Member'}</p><p className="text-xs text-gray-500">Checked in {new Date(record.checkIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p></div></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{record.checkOut ? 'Checked out' : 'At gym'}</span></div>)}</div> : <div className="py-10 text-center text-sm text-gray-500"><Clock3 className="mx-auto mb-2 h-6 w-6 text-gray-300" />No visits recorded today.</div>}
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-3 flex items-center gap-2 text-gray-500"><CircleDollarSign className="h-4 w-4" /><span className="text-sm font-medium">This month</span></div>
            <div className="grid grid-cols-2 gap-3"><div><p className="text-xs text-gray-500">Collected</p><p className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-300">{money(revenue)}</p></div><div><p className="text-xs text-gray-500">Expenses</p><p className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-300">{money(expenses)}</p></div></div>
            <Link to="/reports" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:text-primary-700">View reports <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-3 flex items-center gap-2 text-gray-500"><Wallet className="h-4 w-4" /><span className="text-sm font-medium">Quick links</span></div>
            <div className="grid grid-cols-2 gap-2 text-sm"><Link to="/members" className="rounded-xl bg-gray-50 p-3 font-medium text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200">Members</Link><Link to="/plans" className="rounded-xl bg-gray-50 p-3 font-medium text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200">Plans</Link><Link to="/classes" className="rounded-xl bg-gray-50 p-3 font-medium text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200">Classes</Link><Link to="/equipment" className="rounded-xl bg-gray-50 p-3 font-medium text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200">Equipment</Link></div>
          </div>
        </div>
      </div>
    </section>
  );
}
