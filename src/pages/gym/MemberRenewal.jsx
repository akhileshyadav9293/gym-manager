import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CalendarDays, IndianRupee } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { apiGetGymMember, apiGetGymResource, apiRenewGymMember } from '../../lib/api';
import { localDate } from '../../lib/dates';

const isValidDate = value => {
  if (!value) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const schema = z.object({
  membershipPlanId: z.string().min(1, 'Select a membership plan'),
  startDate: z.string().refine(isValidDate, 'Select a valid start date'),
  discount: z.number().finite().min(0, 'Discount cannot be negative'),
});
const inputClass = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';
const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

function suggestedStartDate(member) {
  const today = localDate();
  if (!member?.endDate || member.endDate < today) return today;
  const next = new Date(`${member.endDate}T00:00:00`);
  next.setDate(next.getDate() + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

export default function MemberRenewal() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [member, setMember] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { membershipPlanId: '', startDate: localDate(), discount: 0 },
  });
  const planId = useWatch({ control, name: 'membershipPlanId' });
  const startDate = useWatch({ control, name: 'startDate' });
  const discount = useWatch({ control, name: 'discount' });
  const plan = useMemo(() => plans.find(item => item.id === planId), [plans, planId]);
  const endDate = useMemo(() => {
    if (!plan || !isValidDate(startDate)) return '';
    const date = new Date(`${startDate}T00:00:00`);
    date.setDate(date.getDate() + Math.max(1, Number(plan.durationDays) || 30) - 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }, [plan, startDate]);
  const price = Number(plan?.price || 0);

  useEffect(() => {
    let active = true;
    Promise.all([apiGetGymMember(id), apiGetGymResource('plans')]).then(([profile, planRows]) => {
      if (!active) return;
      setMember(profile.member);
      setPlans(planRows.filter(item => item.active));
      reset({ membershipPlanId: profile.member.membershipPlanId || '', startDate: suggestedStartDate(profile.member), discount: 0 });
    }).catch(err => {
      if (active) setError(err.message || 'Could not load renewal details.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, reset]);

  const submit = async values => {
    setSaving(true);
    setError('');
    try {
      await apiRenewGymMember(id, { ...values, endDate });
      navigate(`/members/${id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not renew this membership.');
      setSaving(false);
    }
  };

  if (loading) return <div className="mx-auto h-96 max-w-2xl animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />;

  return (
    <section className="mx-auto max-w-2xl">
      <Link to={`/members/${id}`} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-primary-600"><ArrowLeft className="h-4 w-4" />Back to member profile</Link>
      <div className="mb-6"><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Renew membership</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Add a new membership period and record its payment.</p></div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      {member && <div className="mb-4 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"><p className="font-semibold text-gray-900 dark:text-gray-100">{member.name} <span className="ml-2 font-mono text-xs text-primary-600">{member.memberCode}</span></p><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Current plan: {member.membershipPlanName || 'None'} · Expires {member.endDate || '—'}</p></div>}
      <form onSubmit={handleSubmit(submit)} className="space-y-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">New membership plan<select {...register('membershipPlanId')} className={inputClass}><option value="">Select a plan</option>{plans.map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.price)} · {item.durationDays} days</option>)}</select>{errors.membershipPlanId && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.membershipPlanId.message}</span>}</label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Renewal start date<input type="date" {...register('startDate')} className={inputClass} />{errors.startDate && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.startDate.message}</span>}</label>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">New expiry date<input type="date" readOnly value={endDate} className={`${inputClass} bg-gray-50 dark:bg-gray-800`} /></label>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Discount (₹)<input type="number" min="0" max={price} step="0.01" {...register('discount', { valueAsNumber: true })} className={inputClass} />{errors.discount && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.discount.message}</span>}</label>
        </div>
        {plan && <div className="rounded-xl bg-primary-50 p-4 dark:bg-primary-950/30"><div className="flex items-center gap-2 text-sm font-semibold text-primary-800 dark:text-primary-200"><IndianRupee className="h-4 w-4" />Payment summary</div><dl className="mt-3 space-y-2 text-sm"><div className="flex justify-between text-gray-600 dark:text-gray-300"><dt>Membership price</dt><dd>{money(price)}</dd></div><div className="flex justify-between text-gray-600 dark:text-gray-300"><dt>Discount</dt><dd>−{money(discount)}</dd></div><div className="flex justify-between border-t border-primary-200 pt-2 font-bold text-gray-900 dark:border-primary-900 dark:text-gray-100"><dt>Payment to record</dt><dd>{money(Math.max(0, price - Number(discount || 0)))}</dd></div></dl><p className="mt-3 flex items-center gap-2 text-xs text-primary-700 dark:text-primary-300"><CalendarDays className="h-3.5 w-3.5" />{plan.durationDays} membership days</p></div>}
        <div className="flex flex-col-reverse justify-end gap-3 pt-1 sm:flex-row"><Link to={`/members/${id}`} className="rounded-xl border border-gray-200 px-5 py-2.5 text-center text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</Link><button type="submit" disabled={saving || !plan} className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">{saving ? 'Processing…' : 'Confirm renewal & payment'}</button></div>
      </form>
    </section>
  );
}
