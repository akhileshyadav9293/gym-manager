import { useEffect, useState } from 'react';
import { Archive, Copy, Eye, Pencil, Plus, Search, ToggleLeft, ToggleRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiArchiveMembershipPlan,
  apiChangeMembershipPlanStatus,
  apiDuplicateMembershipPlan,
  apiGetMembershipPlanStats,
  apiGetMembershipPlans,
} from '../../lib/api';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const durationLabel = plan => `${plan.durationValue || plan.durationDays} ${(plan.durationType || 'days').replace(/s$/, '')}${Number(plan.durationValue || plan.durationDays) === 1 ? '' : 's'}`;
const inputClass = 'rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';

function StatCard({ label, value, tone }) {
  return <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800"><p className="text-sm text-gray-500 dark:text-gray-400">{label}</p><p className={`mt-2 text-2xl font-bold ${tone}`}>{value}</p></div>;
}

export default function MembershipPlans() {
  const canManagePlans = ['Owner/Admin', 'Manager'].includes(localStorage.getItem('app_role'));
  const [data, setData] = useState({ items: [], total: 0, page: 1, totalPages: 0 });
  const [stats, setStats] = useState(null);
  const [filters, setFilters] = useState({ search: '', status: 'all', durationType: 'all', sortBy: 'createdAt', sortOrder: 'desc' });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGetMembershipPlans({ ...filters, page, pageSize: 10 }),
      apiGetMembershipPlanStats(),
    ]).then(([plans, planStats]) => {
      if (!active) return;
      setData(plans);
      setStats(planStats);
      setError('');
    }).catch(err => {
      if (active) setError(err.message || 'Could not load membership plans.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [filters, page, refreshKey]);

  const updateFilter = (key, value) => {
    setPage(1);
    setLoading(true);
    setError('');
    setFilters(current => ({ ...current, [key]: value }));
  };

  const performAction = async (plan, action) => {
    setActionId(plan.id);
    setError('');
    try {
      if (action === 'duplicate') await apiDuplicateMembershipPlan(plan.id);
      if (action === 'toggle') await apiChangeMembershipPlanStatus(plan.id, plan.active ? 'inactive' : 'active');
      if (action === 'archive') {
        if (!window.confirm(`Archive “${plan.name}”? Existing membership history will be kept.`)) return;
        await apiArchiveMembershipPlan(plan.id);
      }
      setLoading(true);
      setRefreshKey(current => current + 1);
    } catch (err) {
      setError(err.message || `Could not ${action} this plan.`);
    } finally {
      setActionId('');
    }
  };

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Membership Plans</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Create and manage gym membership packages.</p></div>
        {canManagePlans && <Link to="/plans/new" className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"><Plus className="h-4 w-4" />Add New Plan</Link>}
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Plans" value={stats?.totalPlans ?? '—'} tone="text-gray-900 dark:text-white" />
        <StatCard label="Active Plans" value={stats?.activePlans ?? '—'} tone="text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Inactive Plans" value={stats?.inactivePlans ?? '—'} tone="text-amber-600 dark:text-amber-400" />
        <StatCard label="Members with Active Subscriptions" value={stats?.membersWithActiveSubscriptions ?? '—'} tone="text-primary-600 dark:text-primary-400" />
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 lg:flex-row">
        <label className="relative min-w-52 flex-1"><span className="sr-only">Search plans</span><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={filters.search} onChange={event => updateFilter('search', event.target.value)} placeholder="Search name, code, description" className={`${inputClass} w-full pl-9`} /></label>
        <select aria-label="Filter by status" value={filters.status} onChange={event => updateFilter('status', event.target.value)} className={inputClass}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <select aria-label="Filter by duration" value={filters.durationType} onChange={event => updateFilter('durationType', event.target.value)} className={inputClass}><option value="all">All durations</option><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select>
        <select aria-label="Sort plans" value={`${filters.sortBy}:${filters.sortOrder}`} onChange={event => { const [sortBy, sortOrder] = event.target.value.split(':'); setPage(1); setLoading(true); setFilters(current => ({ ...current, sortBy, sortOrder })); }} className={inputClass}><option value="createdAt:desc">Newest first</option><option value="name:asc">Name A–Z</option><option value="price:asc">Price low to high</option><option value="price:desc">Price high to low</option><option value="duration:asc">Shortest duration</option></select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800/80 dark:text-gray-400"><tr>{['Plan Name', 'Plan Code', 'Duration', 'Price', 'Discount', 'Members', 'Status', 'Created', 'Actions'].map(label => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? <tr><td colSpan="9" className="px-4 py-12 text-center text-gray-500">Loading membership plans…</td></tr>
                : data.items.length === 0 ? <tr><td colSpan="9" className="px-4 py-16 text-center"><p className="font-semibold text-gray-800 dark:text-gray-100">{filters.search || filters.status !== 'all' || filters.durationType !== 'all' ? 'No matching plans' : 'No membership plans yet'}</p><p className="mt-1 text-sm text-gray-500">Create configurable packages for your members.</p>{canManagePlans && !data.total && <Link to="/plans/new" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />Add New Plan</Link>}</td></tr>
                  : data.items.map(plan => <tr key={plan.id} className="text-gray-700 dark:text-gray-200">
                    <td className="px-4 py-4"><Link to={`/plans/${plan.id}`} className="font-semibold text-gray-900 hover:text-primary-600 dark:text-gray-100">{plan.name}</Link><p className="mt-0.5 max-w-48 truncate text-xs text-gray-500">{plan.category || 'General'}</p></td>
                    <td className="px-4 py-4 font-mono text-xs">{plan.code || '—'}</td>
                    <td className="px-4 py-4">{durationLabel(plan)}</td>
                    <td className="px-4 py-4 font-semibold">{money(plan.basePrice ?? plan.price)}</td>
                    <td className="px-4 py-4">{plan.discountType === 'percentage' ? `${plan.discountValue}%` : plan.discountType === 'fixed' ? money(plan.discountValue) : '—'}</td>
                    <td className="px-4 py-4">{Number(plan.memberCount || 0)}</td>
                    <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${plan.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>{plan.active ? 'Active' : 'Inactive'}</span></td>
                    <td className="px-4 py-4 text-xs text-gray-500">{plan.createdAt ? new Date(plan.createdAt).toLocaleDateString() : '—'}</td>
                    <td className="px-4 py-4"><div className="flex items-center gap-1">
                      <Link title="View plan" to={`/plans/${plan.id}`} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><Eye className="h-4 w-4" /></Link>
                      {canManagePlans && <Link title="Edit plan" to={`/plans/${plan.id}/edit`} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><Pencil className="h-4 w-4" /></Link>}
                      <button title="Duplicate plan" disabled={actionId === plan.id} onClick={() => performAction(plan, 'duplicate')} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 disabled:opacity-50 dark:hover:bg-gray-700"><Copy className="h-4 w-4" /></button>
                      <button title={plan.active ? 'Deactivate plan' : 'Activate plan'} disabled={actionId === plan.id} onClick={() => performAction(plan, 'toggle')} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 disabled:opacity-50 dark:hover:bg-gray-700">{plan.active ? <ToggleRight className="h-4 w-4" /> : <ToggleLeft className="h-4 w-4" />}</button>
                      <button title="Archive plan" disabled={actionId === plan.id} onClick={() => performAction(plan, 'archive')} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/30"><Archive className="h-4 w-4" /></button>
                    </div></td>
                  </tr>)}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 text-sm text-gray-500 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between"><span>{data.total ? `Showing ${(page - 1) * 10 + 1}–${Math.min(page * 10, data.total)} of ${data.total} plans` : '0 plans'}</span><div className="flex items-center gap-2"><button disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage(current => current - 1); }} className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40 dark:border-gray-600">Previous</button><span>Page {page} of {Math.max(data.totalPages, 1)}</span><button disabled={page >= data.totalPages || loading} onClick={() => { setLoading(true); setPage(current => current + 1); }} className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40 dark:border-gray-600">Next</button></div></div>
      </div>
    </section>
  );
}
