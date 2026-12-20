import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { apiCreateMembershipPlan, apiGetMembershipPlan, apiUpdateMembershipPlan } from '../../lib/api';

const schema = z.object({
  name: z.string().trim().min(1, 'Plan name is required').max(120, 'Name must be 120 characters or fewer'),
  code: z.string().max(32, 'Code must be 32 characters or fewer').regex(/^[A-Za-z0-9_-]*$/, 'Use letters, numbers, hyphens, and underscores'),
  description: z.string().max(2000, 'Description is too long'),
  category: z.string().max(80, 'Category is too long'),
  imageUrl: z.string().refine(value => !value || /^https:\/\/\S+$/i.test(value), 'Image URL must use HTTPS'),
  durationType: z.enum(['days', 'weeks', 'months', 'years']),
  durationValue: z.number().int().min(1).max(3650),
  basePrice: z.number().finite().min(0).max(100000000),
  discountType: z.enum(['none', 'percentage', 'fixed']),
  discountValue: z.number().finite().min(0),
  taxRate: z.number().finite().min(0).max(100),
  taxInclusive: z.boolean(),
  maxMembers: z.number().int().min(1).nullable(),
  allowRenewal: z.boolean(),
  allowAutoRenewal: z.boolean(),
  gracePeriodDays: z.number().int().min(0).max(365),
  activationPolicy: z.enum(['immediate', 'paid_only']),
  status: z.enum(['active', 'inactive']),
  benefits: z.array(z.object({
    name: z.string().trim().min(1, 'Enter a feature name').max(120),
    description: z.string().max(500),
    included: z.boolean(),
    usageLimit: z.number().int().min(1).nullable(),
  })).max(50),
}).superRefine((values, context) => {
  if (values.discountType === 'percentage' && values.discountValue > 100) {
    context.addIssue({ code: 'custom', path: ['discountValue'], message: 'Percentage discount cannot exceed 100%' });
  }
  if (values.discountType === 'fixed' && values.discountValue > values.basePrice) {
    context.addIssue({ code: 'custom', path: ['discountValue'], message: 'Discount cannot exceed base price' });
  }
});

const defaults = {
  name: '', code: '', description: '', category: '', imageUrl: '',
  durationType: 'months', durationValue: 1, basePrice: 0,
  discountType: 'none', discountValue: 0, taxRate: 0, taxInclusive: true,
  maxMembers: null, allowRenewal: true, allowAutoRenewal: false, gracePeriodDays: 0,
  activationPolicy: 'immediate', status: 'active', benefits: [],
};
const inputClass = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';
const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function Field({ label, error, children, className = '' }) {
  return <label className={`block text-sm font-medium text-gray-700 dark:text-gray-300 ${className}`}>{label}{children}{error && <span role="alert" className="mt-1 block text-xs text-rose-600">{error.message}</span>}</label>;
}

export default function MembershipPlanForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const {
    register, control, reset, handleSubmit, formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: defaults });
  const { fields, append, remove } = useFieldArray({ control, name: 'benefits' });
  const watched = useWatch({ control });
  const price = useMemo(() => {
    const base = Number(watched.basePrice || 0);
    const discount = watched.discountType === 'percentage'
      ? base * Number(watched.discountValue || 0) / 100
      : watched.discountType === 'fixed' ? Number(watched.discountValue || 0) : 0;
    const afterDiscount = Math.max(0, base - discount);
    const rate = Number(watched.taxRate || 0);
    const tax = watched.taxInclusive ? afterDiscount * rate / (100 + rate || 100) : afterDiscount * rate / 100;
    return { discount, tax, final: watched.taxInclusive ? afterDiscount : afterDiscount + tax };
  }, [watched.basePrice, watched.discountType, watched.discountValue, watched.taxRate, watched.taxInclusive]);

  useEffect(() => {
    if (!editing) return;
    let active = true;
    apiGetMembershipPlan(id).then(({ plan }) => {
      if (active) reset({ ...defaults, ...plan, benefits: plan.benefits || [], taxInclusive: Boolean(plan.taxInclusive) });
    }).catch(err => {
      if (active) setLoadError(err.message || 'Could not load this membership plan.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [editing, id, reset]);

  const save = async values => {
    setSaving(true);
    setSubmitError('');
    try {
      const plan = editing ? await apiUpdateMembershipPlan(id, values) : await apiCreateMembershipPlan(values);
      navigate(`/plans/${plan.id}`, { replace: true });
    } catch (err) {
      setSubmitError(err.message || 'Could not save this plan.');
      setSaving(false);
    }
  };

  if (loading) return <div className="mx-auto h-[680px] max-w-4xl animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />;
  if (loadError) return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{loadError}<Link to="/plans" className="ml-3 font-semibold underline">Back to plans</Link></div>;

  return (
    <section className="mx-auto max-w-4xl">
      <Link to={editing ? `/plans/${id}` : '/plans'} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-primary-600"><ArrowLeft className="h-4 w-4" />Back to plans</Link>
      <div className="mb-6"><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{editing ? 'Edit membership plan' : 'Create membership plan'}</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Configure duration, pricing, benefits, and renewal rules.</p></div>
      {submitError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{submitError}</p>}
      <form onSubmit={handleSubmit(save)} className="space-y-5">
        <div className="grid gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-2">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 sm:col-span-2">Basic information</h2>
          <Field label="Plan name *" error={errors.name}><input {...register('name')} className={inputClass} /></Field>
          <Field label="Plan code" error={errors.code}><input {...register('code')} className={inputClass} placeholder="Generated if blank" /></Field>
          <Field label="Category" error={errors.category}><input {...register('category')} className={inputClass} placeholder="Monthly, student, premium…" /></Field>
          <Field label="Plan image URL" error={errors.imageUrl}><input {...register('imageUrl')} className={inputClass} placeholder="https://…" /></Field>
          <Field label="Description" error={errors.description} className="sm:col-span-2"><textarea {...register('description')} rows="3" className={inputClass} /></Field>
        </div>

        <div className="grid gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-2">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 sm:col-span-2">Duration and pricing</h2>
          <Field label="Duration type" error={errors.durationType}><select {...register('durationType')} className={inputClass}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select></Field>
          <Field label="Duration value" error={errors.durationValue}><input type="number" min="1" {...register('durationValue', { valueAsNumber: true })} className={inputClass} /></Field>
          <Field label="Base price (₹)" error={errors.basePrice}><input type="number" min="0" step="0.01" {...register('basePrice', { valueAsNumber: true })} className={inputClass} /></Field>
          <Field label="Discount type" error={errors.discountType}><select {...register('discountType')} className={inputClass}><option value="none">No discount</option><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></Field>
          <Field label={watched.discountType === 'percentage' ? 'Discount (%)' : 'Discount (₹)'} error={errors.discountValue}><input type="number" min="0" step="0.01" {...register('discountValue', { valueAsNumber: true })} className={inputClass} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tax rate (%)" error={errors.taxRate}><input type="number" min="0" max="100" step="0.01" {...register('taxRate', { valueAsNumber: true })} className={inputClass} /></Field>
            <label className="flex items-center gap-2 self-end pb-3 text-sm text-gray-600 dark:text-gray-300"><input type="checkbox" {...register('taxInclusive')} className="accent-primary-600" />Tax inclusive</label>
          </div>
          <div className="rounded-xl bg-primary-50 p-4 dark:bg-primary-950/30 sm:col-span-2">
            <p className="mb-2 text-sm font-semibold text-primary-800 dark:text-primary-200">Price preview</p>
            <dl className="grid gap-2 text-sm sm:grid-cols-3"><div className="flex justify-between gap-2"><dt className="text-gray-500">Discount</dt><dd>{money(price.discount)}</dd></div><div className="flex justify-between gap-2"><dt className="text-gray-500">Tax</dt><dd>{money(price.tax)}</dd></div><div className="flex justify-between gap-2 font-bold"><dt>Member price</dt><dd>{money(price.final)}</dd></div></dl>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-gray-900 dark:text-gray-100">Features and benefits</h2><p className="mt-1 text-xs text-gray-500">Add included perks, exclusions, and optional usage limits.</p></div><button type="button" onClick={() => append({ name: '', description: '', included: true, usageLimit: null })} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-primary-700 dark:border-gray-600 dark:text-primary-300"><Plus className="h-4 w-4" />Add feature</button></div>
          {fields.length === 0 ? <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500 dark:bg-gray-700/50">No benefits added yet.</p> : <div className="space-y-3">{fields.map((field, index) => <div key={field.id} className="grid gap-3 rounded-xl border border-gray-100 p-3 dark:border-gray-700 sm:grid-cols-[1fr_1.5fr_120px_140px_auto]">
            <Field label="Feature" error={errors.benefits?.[index]?.name}><input {...register(`benefits.${index}.name`)} className={inputClass} /></Field>
            <Field label="Description" error={errors.benefits?.[index]?.description}><input {...register(`benefits.${index}.description`)} className={inputClass} /></Field>
            <Field label="Usage limit" error={errors.benefits?.[index]?.usageLimit}><input type="number" min="1" {...register(`benefits.${index}.usageLimit`, { setValueAs: value => value === '' || value === null || value === undefined ? null : Number(value) })} className={inputClass} placeholder="Unlimited" /></Field>
            <label className="flex items-center gap-2 self-end pb-3 text-sm text-gray-600 dark:text-gray-300"><input type="checkbox" {...register(`benefits.${index}.included`)} className="accent-primary-600" />Included</label>
            <button type="button" onClick={() => remove(index)} aria-label="Remove benefit" className="self-end rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"><Trash2 className="h-4 w-4" /></button>
          </div>)}</div>}
        </div>

        <div className="grid gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-2">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 sm:col-span-2">Availability and renewal</h2>
          <Field label="Maximum members" error={errors.maxMembers}><input type="number" min="1" {...register('maxMembers', { setValueAs: value => value === '' || value === null || value === undefined ? null : Number(value) })} className={inputClass} placeholder="No limit" /></Field>
          <Field label="Grace period (days)" error={errors.gracePeriodDays}><input type="number" min="0" max="365" {...register('gracePeriodDays', { valueAsNumber: true })} className={inputClass} /></Field>
          <Field label="Plan status" error={errors.status}><select {...register('status')} className={inputClass}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
          <Field label="Activation policy" error={errors.activationPolicy}><select {...register('activationPolicy')} className={inputClass}><option value="immediate">Access starts on membership date</option><option value="paid_only">Require full payment before access</option></select></Field>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" {...register('allowRenewal')} className="accent-primary-600" />Allow membership renewal</label>
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><input type="checkbox" {...register('allowAutoRenewal')} className="accent-primary-600" />Allow auto renewal</label>
        </div>

        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row"><Link to={editing ? `/plans/${id}` : '/plans'} className="rounded-xl border border-gray-200 px-5 py-2.5 text-center text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</Link><button type="submit" disabled={saving} className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create plan'}</button></div>
      </form>
    </section>
  );
}
