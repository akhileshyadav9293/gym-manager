import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, UserRound } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { apiCreateGymMember, apiGetGymMember, apiGetGymResource, apiUpdateGymMember } from '../../lib/api';
import { localDate, membershipExpiryDate } from '../../lib/dates';

const isValidDate = value => {
  if (!value) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const profileSchema = z.object({
  name: z.string().trim().min(1, 'Full name is required').max(120, 'Name must be 120 characters or fewer'),
  phone: z.string().trim().regex(/^\+?[\d ()-]{7,20}$/, 'Enter a valid mobile number'),
  email: z.string().trim().refine(value => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter a valid email address'),
  trainerId: z.string(),
  gender: z.enum(['', 'male', 'female', 'other', 'prefer_not_to_say']),
  dateOfBirth: z.string().refine(value => !value || isValidDate(value), 'Enter a valid date of birth'),
  address: z.string().max(2000, 'Address is too long'),
  emergencyContactName: z.string().max(120, 'Name is too long'),
  emergencyContactNumber: z.string().refine(value => !value || /^\+?[\d ()-]{7,20}$/.test(value), 'Enter a valid emergency contact number'),
  medicalNotes: z.string().max(2000, 'Medical notes are too long'),
  notes: z.string().max(2000, 'Notes are too long'),
  internalRemarks: z.string().max(2000, 'Internal remarks are too long'),
});
const createSchema = profileSchema.extend({
  membershipPlanId: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  joiningDate: z.string().refine(isValidDate, 'Joining date is required'),
  status: z.enum(['active', 'pending', 'suspended']),
}).superRefine((values, context) => {
  if (!values.membershipPlanId) context.addIssue({ code: 'custom', path: ['membershipPlanId'], message: 'Select a membership plan' });
  if (!isValidDate(values.startDate)) context.addIssue({ code: 'custom', path: ['startDate'], message: 'Membership start date is required' });
  if (!isValidDate(values.endDate)) context.addIssue({ code: 'custom', path: ['endDate'], message: 'Membership end date is required' });
  else if (values.startDate && values.endDate < values.startDate) context.addIssue({ code: 'custom', path: ['endDate'], message: 'Expiry date must be on or after the start date' });
});

const initialValues = () => ({
  name: '',
  phone: '',
  email: '',
  trainerId: '',
  gender: '',
  dateOfBirth: '',
  address: '',
  emergencyContactName: '',
  emergencyContactNumber: '',
  medicalNotes: '',
  notes: '',
  internalRemarks: '',
  membershipPlanId: '',
  startDate: localDate(),
  endDate: '',
  joiningDate: localDate(),
  status: 'active',
});

const inputClass = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';

function Field({ label, name, register, errors, type = 'text', required = false, ...props }) {
  return (
    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
      {label}{required && <span className="ml-1 text-rose-500">*</span>}
      <input type={type} {...register(name)} {...props} className={inputClass} aria-invalid={Boolean(errors[name])} />
      {errors[name] && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors[name].message}</span>}
    </label>
  );
}

export default function MemberForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm({   resolver: zodResolver(editing ? profileSchema : createSchema), defaultValues: initialValues() });
  const planId = useWatch({ control, name: 'membershipPlanId' });
  const startDate = useWatch({ control, name: 'startDate' });
  const trainerId = useWatch({ control, name: 'trainerId' });
  const selectedPlan = useMemo(() => plans.find(plan => plan.id === planId), [plans, planId]);
  const availableTrainers = trainers.filter(trainer => String(trainer.status || '').toLowerCase() === 'active' || trainer.id === trainerId);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [planRows, trainerRows, profile] = await Promise.all([
          apiGetGymResource('plans'),
          apiGetGymResource('trainers'),
          editing ? apiGetGymMember(id) : Promise.resolve(null),
        ]);
        if (!active) return;
        setPlans(planRows);
        setTrainers(trainerRows);
        if (profile) {
          reset({
            ...initialValues(),
            ...profile.member,
            membershipPlanId: profile.member.membershipPlanId || '',
            startDate: profile.member.startDate || localDate(),
            endDate: profile.member.endDate || '',
            joiningDate: profile.member.joiningDate || profile.member.createdAt?.slice(0, 10) || localDate(),
            status: profile.member.status === 'suspended' || profile.member.status === 'pending' ? profile.member.status : 'active',
          });
        }
      } catch (err) {
        if (active) setError(err.message || 'Could not load member information.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [editing, id, reset]);

  useEffect(() => {
    if (!selectedPlan || !isValidDate(startDate)) return;
    const expiry = membershipExpiryDate(startDate, selectedPlan);
    if (expiry) setValue('endDate', expiry);
  }, [selectedPlan, startDate, setValue]);

  const submit = async values => {
    setSaving(true);
    setError('');
    const data = { ...values };
    if (editing) {
      delete data.membershipPlanId;
      delete data.startDate;
      delete data.endDate;
      delete data.joiningDate;
      delete data.status;
    }
    try {
      const member = editing ? await apiUpdateGymMember(id, data) : await apiCreateGymMember(data);
      navigate(editing ? `/members/${id}` : `/members/${member.id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not save member.');
      setSaving(false);
    }
  };

  if (loading) return <div className="space-y-4"><div className="h-8 w-48 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-700" /><div className="h-96 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" /></div>;

  return (
    <section className="mx-auto max-w-4xl">
      <Link to={editing ? `/members/${id}` : '/members'} className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-primary-600"><ArrowLeft className="h-4 w-4" />{editing ? 'Back to member profile' : 'Back to members'}</Link>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{editing ? 'Edit member' : 'Add member'}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{editing ? 'Update personal and contact information. Membership history remains unchanged.' : 'Register a member and start their membership.'}</p>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      <form onSubmit={handleSubmit(submit)} className="space-y-5">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100"><UserRound className="h-4 w-4 text-primary-600" />Personal information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="name" register={register} errors={errors} required autoComplete="name" />
            <Field label="Mobile number" name="phone" register={register} errors={errors} required type="tel" autoComplete="tel" />
            <Field label="Email" name="email" register={register} errors={errors} type="email" autoComplete="email" />
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Gender<select {...register('gender')} className={inputClass}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
            <Field label="Date of birth" name="dateOfBirth" register={register} errors={errors} type="date" />
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Personal trainer<select {...register('trainerId')} className={inputClass}><option value="">No personal trainer</option>{availableTrainers.map(trainer => <option key={trainer.id} value={trainer.id}>{trainer.name}{String(trainer.status || '').toLowerCase() !== 'active' ? ' (inactive)' : ''}</option>)}</select></label>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Address<textarea rows="2" {...register('address')} className={inputClass} />{errors.address && <span className="mt-1 block text-xs text-rose-600">{errors.address.message}</span>}</label>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
          <h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Emergency contact</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact name" name="emergencyContactName" register={register} errors={errors} />
            <Field label="Contact number" name="emergencyContactNumber" register={register} errors={errors} type="tel" />
          </div>
        </div>

        {!editing ? (
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
            <h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Membership information</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Membership plan<span className="ml-1 text-rose-500">*</span><select {...register('membershipPlanId')} className={inputClass}><option value="">Select a plan</option>{plans.filter(plan => plan.active).map(plan => <option key={plan.id} value={plan.id}>{plan.name} · ₹{Number(plan.price || 0).toLocaleString('en-IN')} · {plan.durationDays} days</option>)}</select>{errors.membershipPlanId && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors.membershipPlanId.message}</span>}</label>
              <Field label="Membership start date" name="startDate" register={register} errors={errors} type="date" required />
              <Field label="Membership expiry date" name="endDate" register={register} errors={errors} type="date" required />
              <Field label="Joining date" name="joiningDate" register={register} errors={errors} type="date" required />
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Membership status<select {...register('status')} className={inputClass}><option value="active">Active</option><option value="pending">Pending</option><option value="suspended">Suspended</option></select></label>
              {selectedPlan && <p className="rounded-xl bg-primary-50 px-4 py-3 text-sm text-primary-800 dark:bg-primary-950/30 dark:text-primary-200 sm:col-span-2">Plan price: <strong>₹{Number(selectedPlan.price || 0).toLocaleString('en-IN')}</strong> · {selectedPlan.durationDays} days</p>}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-5 dark:border-gray-700 dark:bg-gray-800/60 sm:p-6">
            <h2 className="font-semibold text-gray-900 dark:text-gray-100">Membership history is protected</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Plan, joining date, and membership dates are not editable here. Use Renew Membership to add a new historical record.</p>
          </div>
        )}

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
          <h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Additional information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Medical notes<textarea rows="3" {...register('medicalNotes')} className={inputClass} />{errors.medicalNotes && <span className="mt-1 block text-xs text-rose-600">{errors.medicalNotes.message}</span>}</label>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">General notes<textarea rows="3" {...register('notes')} className={inputClass} />{errors.notes && <span className="mt-1 block text-xs text-rose-600">{errors.notes.message}</span>}</label>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Internal remarks<textarea rows="2" {...register('internalRemarks')} className={inputClass} />{errors.internalRemarks && <span className="mt-1 block text-xs text-rose-600">{errors.internalRemarks.message}</span>}</label>
          </div>
        </div>

        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
          <Link to={editing ? `/members/${id}` : '/members'} className="rounded-xl border border-gray-200 px-5 py-2.5 text-center text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</Link>
          <button type="submit" disabled={saving} className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create member'}</button>
        </div>
      </form>
    </section>
  );
}
