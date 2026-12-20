import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CalendarDays, Check, IndianRupee } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import {
  apiAssignMemberMembership,
  apiGetGymMember,
  apiGetMembershipPlans,
  apiRenewGymMember,
} from '../../lib/api';
import { localDate, membershipExpiryDate } from '../../lib/dates';

const isValidDate = value => {
  if (!value) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const schema = z.object({
  membershipPlanId: z.string().min(1, 'Select a membership plan'),
  startDate: z.string().refine(isValidDate, 'Select a valid start date'),
  additionalDiscount: z.number().finite().min(0, 'Discount cannot be negative'),
  paymentOption: z.enum(['unpaid', 'partial', 'full']),
  amountPaidInput: z.number().finite().min(0, 'Payment cannot be negative'),
});
const inputClass = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';
const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const plusOneDay = value => {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};
const plusDays = (value, days) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
function amounts(plan, additionalDiscount) {
  const base = Number(plan?.basePrice || plan?.price || 0);
  const planDiscount = plan?.discountType === 'percentage'
    ? base * Number(plan.discountValue || 0) / 100
    : plan?.discountType === 'fixed' ? Number(plan.discountValue || 0) : 0;
  const discount = Math.min(base, planDiscount + Number(additionalDiscount || 0));
  const subtotal = Math.max(0, base - discount);
  const taxRate = Number(plan?.taxRate || 0);
  const tax = plan?.taxInclusive ? subtotal * taxRate / (100 + taxRate || 100) : subtotal * taxRate / 100;
  return { base, discount, tax, final: plan?.taxInclusive ? subtotal : subtotal + tax };
}

export default function MemberMembershipForm({ renewal = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [member, setMember] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const {
    register, control, reset, handleSubmit, formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { membershipPlanId: '', startDate: localDate(), additionalDiscount: 0, paymentOption: 'unpaid', amountPaidInput: 0 },
  });
  const planId = useWatch({ control, name: 'membershipPlanId' });
  const startDate = useWatch({ control, name: 'startDate' });
  const extraDiscount = useWatch({ control, name: 'additionalDiscount' });
  const paymentOption = useWatch({ control, name: 'paymentOption' });
  const amountPaidInput = useWatch({ control, name: 'amountPaidInput' });
  const plan = useMemo(() => plans.find(item => item.id === planId), [plans, planId]);
  const pricing = useMemo(() => amounts(plan, extraDiscount), [plan, extraDiscount]);
  const endDate = useMemo(() => membershipExpiryDate(startDate, plan), [plan, startDate]);
  const payableNow = paymentOption === 'full' ? pricing.final : paymentOption === 'partial' ? Number(amountPaidInput || 0) : 0;

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGetGymMember(id),
      apiGetMembershipPlans({ page: 1, pageSize: 100, status: 'active' }),
    ]).then(([profile, planResult]) => {
      if (!active) return;
      const currentMember = profile.member;
      const activePlans = planResult.items.filter(item => item.active && (!renewal || item.allowRenewal !== 0));
      setMember(currentMember);
      setPlans(activePlans);
      const today = localDate();
      const currentSubscription = profile.memberships?.find(item =>
        item.subscriptionStatus === 'active' && item.endDate
        && plusDays(item.endDate, Number(item.gracePeriodDays || 0)) >= today,
      );
      const lastCoveredDate = currentSubscription
        ? plusDays(currentSubscription.endDate, Number(currentSubscription.gracePeriodDays || 0))
        : currentMember.endDate;
      const defaultStart = lastCoveredDate && lastCoveredDate >= today
        ? plusOneDay(lastCoveredDate)
        : today;
      reset({
        membershipPlanId: activePlans.some(item => item.id === currentMember.membershipPlanId) ? currentMember.membershipPlanId : '',
        startDate: defaultStart,
        additionalDiscount: 0,
        paymentOption: 'unpaid',
        amountPaidInput: 0,
      });
    }).catch(err => {
      if (active) setError(err.message || 'Could not load membership assignment details.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, reset, renewal]);

  const submit = async values => {
    if (paymentOption === 'partial' && (payableNow <= 0 || payableNow >= pricing.final)) {
      setError('Partial payment must be greater than zero and less than the final price.');
      return;
    }
    if (payableNow > pricing.final) {
      setError('Payment cannot exceed the final membership price.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        membershipPlanId: values.membershipPlanId,
        startDate: values.startDate,
        additionalDiscount: values.additionalDiscount,
        amountPaid: payableNow,
      };
      if (renewal) await apiRenewGymMember(id, payload);
      else await apiAssignMemberMembership(id, payload);
      navigate(`/members/${id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not save this membership.');
      setSaving(false);
    }
  };

  if (loading) return <div className="mx-auto h-[620px] max-w-3xl animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />;

  return (
    <section className="mx-auto max-w-3xl">
      <Link to={`/members/${id}`} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-primary-600"><ArrowLeft className="h-4 w-4" />Back to member profile</Link>
      <div className="mb-6"><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{renewal ? 'Renew membership' : 'Assign membership'}</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Choose a package, confirm dates, and record any payment received.</p></div>
      {member && <div className="mb-4 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"><p className="font-semibold text-gray-900 dark:text-gray-100">{member.name} <span className="ml-2 font-mono text-xs text-primary-600">{member.memberCode}</span></p><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Current plan: {member.membershipPlanName || 'None'} · Expires {member.endDate || '—'}</p></div>}
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      <form onSubmit={handleSubmit(submit)} className="space-y-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Membership plan<select {...register('membershipPlanId')} className={inputClass}><option value="">Select a plan</option>{plans.map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.basePrice ?? item.price)}</option>)}</select>{errors.membershipPlanId && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.membershipPlanId.message}</span>}</label>
        {plan && <div className="rounded-xl bg-gray-50 p-4 dark:bg-gray-700/50"><p className="font-semibold text-gray-900 dark:text-gray-100">{plan.name} · {plan.durationValue || plan.durationDays} {plan.durationType || 'days'}</p><p className="mt-1 text-sm text-gray-500">{plan.description || 'No description provided.'}</p>{plan.benefits?.length > 0 && <ul className="mt-3 grid gap-2 text-sm text-gray-700 dark:text-gray-200 sm:grid-cols-2">{plan.benefits.map((benefit, index) => <li key={`${benefit.name}-${index}`} className="flex items-center gap-2"><Check className={`h-4 w-4 ${benefit.included ? 'text-emerald-600' : 'text-gray-400'}`} />{benefit.name}{benefit.usageLimit ? ` · ${benefit.usageLimit}` : ''}</li>)}</ul>}</div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Membership start date<input type="date" {...register('startDate')} className={inputClass} />{errors.startDate && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.startDate.message}</span>}</label>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Expiry date<input type="date" readOnly value={endDate} className={`${inputClass} bg-gray-50 dark:bg-gray-800`} /></label>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Additional discount (₹)<input type="number" min="0" step="0.01" {...register('additionalDiscount', { valueAsNumber: true })} className={inputClass} />{errors.additionalDiscount && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.additionalDiscount.message}</span>}<span className="mt-1 block text-xs text-gray-500">Discount approval depends on staff authorization, which this app does not currently provide.</span></label>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Payment option<select {...register('paymentOption')} className={inputClass}><option value="unpaid">No payment received</option><option value="partial">Partial payment</option><option value="full">Full payment</option></select></label>
          {paymentOption === 'partial' && <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Amount received (₹)<input type="number" min="0.01" step="0.01" {...register('amountPaidInput', { valueAsNumber: true })} className={inputClass} />{errors.amountPaidInput && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.amountPaidInput.message}</span>}</label>}
        </div>
        {plan && <div className="rounded-xl bg-primary-50 p-4 dark:bg-primary-950/30"><div className="flex items-center gap-2 text-sm font-semibold text-primary-800 dark:text-primary-200"><IndianRupee className="h-4 w-4" />Payment summary</div><dl className="mt-3 space-y-2 text-sm"><div className="flex justify-between"><dt>Base price</dt><dd>{money(pricing.base)}</dd></div><div className="flex justify-between"><dt>Discount</dt><dd>−{money(pricing.discount)}</dd></div><div className="flex justify-between"><dt>Tax {plan.taxInclusive ? '(included)' : ''}</dt><dd>{money(pricing.tax)}</dd></div><div className="flex justify-between border-t border-primary-200 pt-2 font-bold dark:border-primary-900"><dt>Final price</dt><dd>{money(pricing.final)}</dd></div><div className="flex justify-between text-primary-700 dark:text-primary-300"><dt>Payment recorded now</dt><dd>{money(payableNow)}</dd></div><div className="flex justify-between font-semibold"><dt>Remaining balance</dt><dd>{money(Math.max(0, pricing.final - payableNow))}</dd></div></dl><p className="mt-3 flex items-center gap-2 text-xs text-primary-700 dark:text-primary-300"><CalendarDays className="h-3.5 w-3.5" />{endDate ? `${valuesToDate(startDate)} through ${valuesToDate(endDate)}` : 'Select a plan and start date'} · {plan.activationPolicy === 'paid_only' && payableNow < pricing.final ? 'Full payment required for access' : 'Access follows the membership start date'}</p></div>}
        {!plans.length && <p className="text-sm text-amber-700">There are no active plans available for this workflow.</p>}
        <div className="flex flex-col-reverse justify-end gap-3 pt-1 sm:flex-row"><Link to={`/members/${id}`} className="rounded-xl border border-gray-200 px-5 py-2.5 text-center text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</Link><button type="submit" disabled={saving || !plan} className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">{saving ? 'Processing…' : renewal ? 'Confirm renewal' : 'Assign membership'}</button></div>
      </form>
    </section>
  );
}

function valuesToDate(value) {
  if (!value) return '—';
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString();
}
