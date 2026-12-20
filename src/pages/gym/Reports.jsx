import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BarChart3, CircleDollarSign, Dumbbell, UsersRound } from 'lucide-react';
import { apiGetExpenses, apiGetGymResource, apiGetPayments } from '../../lib/api';
import { localMonth } from '../../lib/dates';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

export default function Reports() {
  const [data, setData] = useState({ members: [], payments: [], expenses: [], equipment: [], attendance: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [month, setMonth] = useState(localMonth());

  useEffect(() => {
    Promise.all([
      apiGetGymResource('members'),
      apiGetPayments(),
      apiGetExpenses(),
      apiGetGymResource('equipment'),
    ]).then(([members, payments, expenses, equipment]) => {
      setData({ members, payments, expenses, equipment });
    }).catch(err => {
      setError(err.message || 'Could not load reports.');
    }).finally(() => setLoading(false));
  }, []);

  const payments = data.payments.filter(payment => String(payment.date).startsWith(month));
  const expenses = data.expenses.filter(expense => String(expense.date).startsWith(month));
  const income = payments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const costs = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const activeMembers = data.members.filter(member => member.status === 'active').length;
  const maintenanceItems = data.equipment.filter(item => item.condition !== 'good');
  const expenseGroups = expenses.reduce((groups, item) => {
    groups[item.category || 'other'] = (groups[item.category || 'other'] || 0) + Number(item.amount || 0);
    return groups;
  }, {});

  if (loading) return <p className="p-8 text-center text-sm text-gray-500">Loading reports...</p>;

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Reports</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Membership and financial summary for your gym.</p></div>
        <label className="text-sm font-medium text-gray-600 dark:text-gray-300">Report month<input type="month" value={month} onChange={event => setMonth(event.target.value)} className="mt-1 block rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100" /></label>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Membership income', value: money(income), detail: `${payments.length} payments`, icon: ArrowUpRight, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40' },
          { title: 'Operating expenses', value: money(costs), detail: `${expenses.length} expense records`, icon: ArrowDownRight, color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40' },
          { title: 'Net total', value: money(income - costs), detail: 'Income less expenses', icon: CircleDollarSign, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40' },
          { title: 'Active members', value: activeMembers, detail: `${data.members.length} members total`, icon: UsersRound, color: 'text-violet-600 bg-violet-50 dark:bg-violet-950/40' },
        ].map(card => {
          const Icon = card.icon;
          return <div key={card.title} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"><span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${card.color}`}><Icon className="h-5 w-5" /></span><p className="mt-4 text-sm text-gray-500 dark:text-gray-400">{card.title}</p><p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{card.value}</p><p className="mt-1 text-xs text-gray-500">{card.detail}</p></div>;
        })}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-4 flex items-center gap-2"><BarChart3 className="h-5 w-5 text-primary-600" /><h2 className="font-semibold text-gray-900 dark:text-gray-100">Expenses by category</h2></div>
          {Object.keys(expenseGroups).length ? <div className="space-y-3">{Object.entries(expenseGroups).sort((a, b) => b[1] - a[1]).map(([category, amount]) => <div key={category} className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-700/50"><span className="text-sm capitalize text-gray-700 dark:text-gray-200">{category}</span><span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{money(amount)}</span></div>)}</div> : <p className="py-8 text-center text-sm text-gray-500">No expenses recorded for this month.</p>}
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-4 flex items-center gap-2"><Dumbbell className="h-5 w-5 text-primary-600" /><h2 className="font-semibold text-gray-900 dark:text-gray-100">Facility status</h2></div>
          <div className="space-y-3"><div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-700/50"><span className="text-sm text-gray-700 dark:text-gray-200">Equipment needing maintenance</span><span className="font-semibold text-gray-900 dark:text-gray-100">{maintenanceItems.length}</span></div>{maintenanceItems.length > 0 && <div className="space-y-2">{maintenanceItems.map(item => <div key={item.id} className="flex justify-between px-4 text-sm text-gray-500"><span>{item.name}</span><span className="capitalize">{item.condition}</span></div>)}</div>}<div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-700/50"><span className="text-sm text-gray-700 dark:text-gray-200">Payments in selected month</span><span className="font-semibold text-gray-900 dark:text-gray-100">{payments.length}</span></div></div>
        </div>
      </div>
    </section>
  );
}
