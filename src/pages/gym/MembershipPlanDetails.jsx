import { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Pencil } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiDuplicateMembershipPlan, apiGetMembershipPlan } from '../../lib/api';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const dateLabel = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : '—';
const durationLabel = plan => `${plan.durationValue || plan.durationDays} ${(plan.durationType || 'days').replace(/s$/, '')}${Number(plan.durationValue || plan.durationDays) === 1 ? '' : 's'}`;

function Info({ label, value }) {
  return <div><dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt><dd className="mt-1 text-sm font-semibold text-gray-900 dark:text-gray-100">{value}</dd></div>;
}

export default function MembershipPlanDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const canManagePlans = ['Owner/Admin', 'Manager'].includes(localStorage.getItem('app_role'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [duplicating, setDuplicating] = useState(false);

  useEffect(() => {
    let active = true;
    apiGetMembershipPlan(id).then(result => {
      if (active) setData(result);
    }).catch(err => {
      if (active) setError(err.message || 'Could not load this plan.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  const duplicate = async () => {
    setDuplicating(true);
    setError('');
    try {
      const copy = await apiDuplicateMembershipPlan(id);
      navigate(`/plans/${copy.id}`);
    } catch (err) {
      setError(err.message || 'Could not duplicate this plan.');
      setDuplicating(false);
    }
  };

  if (loading) return <div className="space-y-4"><div className="h-52 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" /><div className="h-64 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" /></div>;
  if (error && !data) return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}<Link to="/plans" className="ml-3 font-semibold underline">Back to plans</Link></div>;
  if (!data) return null;

  const { plan, pricing, assignedMembers, subscriptionHistory } = data;
  return (
    <section className="space-y-5">
      <Link to="/plans" className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-primary-600"><ArrowLeft className="h-4 w-4" />Back to membership plans</Link>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            {plan.imageUrl ? <img src={plan.imageUrl} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-xl font-bold text-primary-700 dark:bg-primary-950/40 dark:text-primary-300">{plan.name.slice(0, 1).toUpperCase()}</div>}
            <div><div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{plan.name}</h1><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${plan.active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>{plan.active ? 'Active' : 'Inactive'}</span></div><p className="mt-1 font-mono text-xs text-primary-700 dark:text-primary-300">{plan.code}</p><p className="mt-2 max-w-2xl text-sm text-gray-500 dark:text-gray-400">{plan.description || 'No description provided.'}</p></div>
          </div>
          {canManagePlans && <div className="flex gap-2"><Link to={`/plans/${id}/edit`} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200"><Pencil className="h-4 w-4" />Edit</Link><button type="button" disabled={duplicating} onClick={duplicate} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-3.5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Copy className="h-4 w-4" />{duplicating ? 'Duplicating…' : 'Duplicate'}</button></div>}
        </div>
        <dl className="mt-6 grid gap-5 border-t border-gray-100 pt-5 dark:border-gray-700 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Duration" value={durationLabel(plan)} />
          <Info label="Base price" value={money(pricing.baseAmount)} />
          <Info label="Discount" value={plan.discountType === 'percentage' ? `${plan.discountValue}%` : plan.discountType === 'fixed' ? money(plan.discountValue) : 'None'} />
          <Info label="Member price" value={money(pricing.finalAmount)} />
          <Info label="Tax" value={`${pricing.taxRate}% · ${pricing.taxInclusive ? 'inclusive' : 'exclusive'}`} />
          <Info label="Assigned members" value={assignedMembers} />
          <Info label="Activation policy" value={plan.activationPolicy === 'paid_only' ? 'Full payment required' : 'Starts on membership date'} />
          <Info label="Plan created" value={dateLabel(plan.createdAt)} />
        </dl>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Features and benefits</h2>
          {plan.benefits.length ? <ul className="space-y-3">{plan.benefits.map((benefit, index) => <li key={`${benefit.name}-${index}`} className="flex items-start justify-between gap-4 border-b border-gray-100 pb-3 last:border-0 dark:border-gray-700"><div><p className="font-medium text-gray-800 dark:text-gray-200">{benefit.name}</p>{benefit.description && <p className="mt-1 text-sm text-gray-500">{benefit.description}</p>}</div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${benefit.included ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>{benefit.included ? 'Included' : 'Not included'}{benefit.usageLimit ? ` · ${benefit.usageLimit}` : ''}</span></li>)}</ul> : <p className="py-6 text-center text-sm text-gray-500">No benefits configured.</p>}
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Plan settings</h2>
          <dl className="grid gap-4 sm:grid-cols-2"><Info label="Category" value={plan.category || 'General'} /><Info label="Maximum members" value={plan.maxMembers || 'No limit'} /><Info label="Renewal" value={plan.allowRenewal ? 'Allowed' : 'Not allowed'} /><Info label="Auto renewal" value={plan.allowAutoRenewal ? 'Allowed' : 'Not allowed'} /><Info label="Grace period" value={`${plan.gracePeriodDays || 0} days`} /></dl>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="border-b border-gray-100 px-5 py-4 dark:border-gray-700"><h2 className="font-semibold text-gray-900 dark:text-gray-100">Subscription history</h2><p className="mt-1 text-sm text-gray-500">Purchased terms and payment status are retained when a plan is edited or archived.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800/80"><tr>{['Member', 'Start', 'Expiry', 'Final amount', 'Paid', 'Payment', 'Status'].map(label => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-700">{subscriptionHistory.length ? subscriptionHistory.map(item => <tr key={item.id} className="text-gray-700 dark:text-gray-200"><td className="px-4 py-3"><Link to={`/members/${item.memberId}`} className="font-semibold hover:text-primary-600">{item.memberName}</Link><p className="font-mono text-xs text-gray-500">{item.memberCode}</p></td><td className="px-4 py-3">{dateLabel(item.startDate)}</td><td className="px-4 py-3">{dateLabel(item.endDate)}</td><td className="px-4 py-3">{money(item.finalAmount ?? item.amount)}</td><td className="px-4 py-3">{money(item.paidAmount)}</td><td className="px-4 py-3 capitalize">{item.paymentStatus || 'unpaid'}</td><td className="px-4 py-3 capitalize">{item.subscriptionStatus || item.status}</td></tr>) : <tr><td colSpan="7" className="px-4 py-10 text-center text-gray-500">No subscriptions for this plan yet.</td></tr>}</tbody></table></div>
      </div>
    </section>
  );
}
