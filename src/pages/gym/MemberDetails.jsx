import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Edit3,
  History,
  MessageSquare,
  Plus,
  QrCode,
  Send,
  UserRound,
  Wallet,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { apiAddGymMembershipPayment, apiAssignMemberDietPlan, apiGenerateMemberQr, apiGetGymDietPlans, apiGetMemberDietPlans, apiGetGymMember, apiSendDirectSms } from '../../lib/api';
import { localDate } from '../../lib/dates';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;
const displayDate = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : '—';
const displayTime = value => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
const badgeClass = {
  active: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  expired: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  suspended: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  pending: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
};

function SectionCard({ title, icon: Icon, children, action }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100"><Icon className="h-4 w-4 text-primary-600" />{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function EmptyRows({ children }) {
  return <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{children}</p>;
}

export default function MemberDetails() {
  const { id } = useParams();
  const role = localStorage.getItem('app_role');
  const isTrainer = role === 'Trainer';
  const canManageDiet = ['Owner/Admin', 'Manager', 'Trainer'].includes(role);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [paymentSubscription, setPaymentSubscription] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [dietPlans, setDietPlans] = useState([]);
  const [dietAssignments, setDietAssignments] = useState([]);
  const [selectedDietPlanId, setSelectedDietPlanId] = useState('');
  const [dietStartDate, setDietStartDate] = useState(localDate());
  const [dietLoading, setDietLoading] = useState(canManageDiet);
  const [dietSaving, setDietSaving] = useState(false);
  const [dietError, setDietError] = useState('');
  const [dietNotice, setDietNotice] = useState('');
  const [messageText, setMessageText] = useState('');
  const [messageSending, setMessageSending] = useState(false);
  const [messageResult, setMessageResult] = useState(null);

  useEffect(() => {
    if (!canManageDiet) return undefined;
    let active = true;
    apiGetGymMember(id).then(result => {
      if (active) setData(result);
    }).catch(err => {
      if (active) setError(err.message || 'Could not load member details.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [canManageDiet, id]);

  useEffect(() => {
    let active = true;
    Promise.all([apiGetGymDietPlans(), apiGetMemberDietPlans(id)])
      .then(([plans, assignments]) => {
        if (!active) return;
        setDietPlans(plans);
        setDietAssignments(assignments);
      })
      .catch(err => {
        if (active) setDietError(err.message || 'Could not load diet plans.');
      })
      .finally(() => {
        if (active) setDietLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  if (loading) return <div className="space-y-4"><div className="h-40 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />{[1, 2, 3].map(item => <div key={item} className="h-44 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />)}</div>;
  if (error) return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><p>{error}</p><Link to="/members" className="mt-3 inline-block font-semibold underline">Back to members</Link></div>;
  if (!data) return null;

  const { member, memberships = [], payments = [], attendance = [], audit = [] } = data;
  const generateQrCode = async () => {
    setQrLoading(true);
    setQrError('');
    try {
      const result = await apiGenerateMemberQr(member.id);
      setQrToken(result.qrToken);
    } catch (err) {
      setQrError(err.message || 'Could not generate a member QR code.');
    } finally {
      setQrLoading(false);
    }
  };
  const submitMembershipPayment = async event => {
    event.preventDefault();
    const amount = Number(paymentAmount);
    const balance = Number(paymentSubscription?.finalAmount || 0) - Number(paymentSubscription?.paidAmount || 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) {
      setPaymentError('Enter an amount greater than zero and no more than the remaining balance.');
      return;
    }
    setPaymentSaving(true);
    setPaymentError('');
    try {
      await apiAddGymMembershipPayment(paymentSubscription.id, amount);
      setPaymentSubscription(null);
      setPaymentAmount('');
      setPaymentNotice('Payment recorded successfully.');
      try {
        setData(await apiGetGymMember(id));
      } catch (err) {
        setPaymentNotice(`Payment recorded, but member history could not be refreshed: ${err.message}`);
      }
    } catch (err) {
      setPaymentError(err.message || 'Could not record this payment.');
    } finally {
      setPaymentSaving(false);
    }
  };
  const assignDietPlan = async event => {
    event.preventDefault();
    if (!selectedDietPlanId || !dietStartDate) {
      setDietError('Select a diet plan and start date.');
      return;
    }
    setDietSaving(true);
    setDietError('');
    setDietNotice('');
    try {
      await apiAssignMemberDietPlan(id, { dietPlanId: selectedDietPlanId, startDate: dietStartDate });
      setDietAssignments(await apiGetMemberDietPlans(id));
      setSelectedDietPlanId('');
      setDietNotice('Diet plan assigned. Previous assignment history is preserved.');
    } catch (err) {
      setDietError(err.message || 'Could not assign this diet plan.');
    } finally {
      setDietSaving(false);
    }
  };
  const sendMemberMessage = async event => {
    event.preventDefault();
    const message = messageText.trim();
    if (!message) {
      setMessageResult({ error: 'Write a message before sending.' });
      return;
    }
    setMessageSending(true);
    setMessageResult(null);
    try {
      const result = await apiSendDirectSms(member.phone, message);
      setMessageResult({ success: result.message || 'Message sent.' });
      setMessageText('');
    } catch (err) {
      setMessageResult({ error: err.message || 'Could not send this message.' });
    } finally {
      setMessageSending(false);
    }
  };
  const remainingDays = member.endDate
    ? Math.max(0, Math.ceil((new Date(`${member.endDate}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000))
    : null;

  return (
    <section className="space-y-5">
      <Link to="/members" className="inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-primary-600"><ArrowLeft className="h-4 w-4" />Back to members</Link>
      {!isTrainer && paymentNotice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{paymentNotice}</p>}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {member.profilePhoto ? <img src={member.profilePhoto} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"><UserRound className="h-8 w-8" /></span>}
            <div>
              <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{member.name}</h1><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${badgeClass[member.status] || badgeClass.pending}`}>{member.status}</span></div>
              <p className="mt-1 font-mono text-xs font-semibold text-primary-700 dark:text-primary-300">{member.memberCode}</p>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{member.phone}{member.email ? ` · ${member.email}` : ''}</p>
            </div>
          </div>
          {!isTrainer && <div className="flex flex-wrap gap-2">
            <Link to={`/members/${id}/edit`} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"><Edit3 className="h-4 w-4" />Edit member</Link>
            <Link to={`/members/${id}/renew`} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"><CalendarDays className="h-4 w-4" />Renew membership</Link>
            <Link to={`/members/${id}/memberships/new`} className="inline-flex items-center gap-2 rounded-xl border border-primary-200 px-3.5 py-2.5 text-sm font-semibold text-primary-700 hover:bg-primary-50 dark:border-primary-800 dark:text-primary-300 dark:hover:bg-primary-950/30"><Plus className="h-4 w-4" />Assign membership</Link>
          </div>}
        </div>
        <div className="mt-5 grid gap-3 border-t border-gray-100 pt-4 dark:border-gray-700 sm:grid-cols-2 xl:grid-cols-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Member ID <span className="ml-1 font-semibold text-gray-800 dark:text-gray-100">{member.memberCode}</span></p>
          <p className="text-sm text-gray-500 dark:text-gray-400">Joined <span className="ml-1 font-semibold text-gray-800 dark:text-gray-100">{displayDate(member.joiningDate || member.createdAt)}</span></p>
          <p className="text-sm text-gray-500 dark:text-gray-400">Emergency contact <span className="ml-1 font-semibold text-gray-800 dark:text-gray-100">{member.emergencyContactName || '—'}{member.emergencyContactNumber ? ` · ${member.emergencyContactNumber}` : ''}</span></p>
          <p className="text-sm text-gray-500 dark:text-gray-400">Personal trainer <span className="ml-1 font-semibold text-gray-800 dark:text-gray-100">{member.trainerName || 'Not assigned'}</span></p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Current membership" icon={CalendarDays} action={<span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${badgeClass[member.status] || badgeClass.pending}`}>{member.status}</span>}>
          <dl className="grid grid-cols-2 gap-4">
            <div><dt className="text-xs text-gray-500">Plan</dt><dd className="mt-1 font-semibold text-gray-900 dark:text-gray-100">{member.membershipPlanName || 'No plan assigned'}</dd></div>
            <div><dt className="text-xs text-gray-500">Membership ID</dt><dd className="mt-1 font-mono text-sm text-gray-800 dark:text-gray-200">{member.memberCode}</dd></div>
            <div><dt className="text-xs text-gray-500">Start date</dt><dd className="mt-1 text-sm text-gray-800 dark:text-gray-200">{displayDate(member.startDate)}</dd></div>
            <div><dt className="text-xs text-gray-500">Expiry date</dt><dd className="mt-1 text-sm text-gray-800 dark:text-gray-200">{displayDate(member.endDate)}</dd></div>
            <div className="col-span-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-700/50"><dt className="text-xs text-gray-500">Remaining membership</dt><dd className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">{remainingDays === null ? '—' : `${remainingDays} day${remainingDays === 1 ? '' : 's'}`}</dd></div>
          </dl>
        </SectionCard>
        <SectionCard title="Quick actions" icon={CalendarCheck}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {!isTrainer && <Link to={`/members/${id}/edit`} className="rounded-xl bg-gray-50 p-3 text-sm font-semibold text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200 dark:hover:bg-gray-700"><Edit3 className="mb-2 h-4 w-4 text-primary-600" />Edit member</Link>}
            {!isTrainer && <Link to={`/members/${id}/memberships/new`} className="rounded-xl bg-gray-50 p-3 text-sm font-semibold text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200 dark:hover:bg-gray-700"><Plus className="mb-2 h-4 w-4 text-primary-600" />Assign membership</Link>}
            <Link to="/attendance" className="rounded-xl bg-gray-50 p-3 text-sm font-semibold text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200 dark:hover:bg-gray-700"><CalendarCheck className="mb-2 h-4 w-4 text-primary-600" />Record attendance</Link>
            {!isTrainer && <Link to="/payments" className="rounded-xl bg-gray-50 p-3 text-sm font-semibold text-gray-700 hover:bg-primary-50 dark:bg-gray-700/50 dark:text-gray-200 dark:hover:bg-gray-700"><CreditCard className="mb-2 h-4 w-4 text-primary-600" />Create payment</Link>}
          </div>
        </SectionCard>
      </div>

      {!isTrainer && <SectionCard title="Member QR check-in" icon={QrCode}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {qrToken ? (
            <div className="rounded-xl border border-gray-100 bg-white p-3 dark:border-gray-700">
              <QRCodeSVG value={qrToken} size={160} level="M" includeMargin aria-label={`QR check-in code for ${member.name}`} />
            </div>
          ) : (
            <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-gray-50 text-gray-400 dark:bg-gray-700/50">
              <QrCode className="h-10 w-10" />
            </div>
          )}
          <div className="max-w-lg">
            <p className="text-sm text-gray-600 dark:text-gray-300">This QR code contains a random revocable token, not member contact details. Regenerating it invalidates the previous code.</p>
            {qrError && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">{qrError}</p>}
            <button type="button" disabled={qrLoading} onClick={generateQrCode} className="mt-4 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
              {qrLoading ? 'Generating…' : qrToken ? 'Refresh QR code' : 'Generate QR code'}
            </button>
          </div>
        </div>
      </SectionCard>}

      {!isTrainer && <SectionCard title="Membership history and renewals" icon={History}>
        {memberships.length ? <div className="overflow-x-auto"><table className="w-full min-w-[880px] text-left text-sm"><thead className="text-xs uppercase text-gray-500"><tr><th className="pb-3 pr-4">Plan</th><th className="pb-3 pr-4">Start</th><th className="pb-3 pr-4">Expiry</th><th className="pb-3 pr-4">Final price</th><th className="pb-3 pr-4">Paid</th><th className="pb-3 pr-4">Payment</th><th className="pb-3 pr-4">Status</th><th className="pb-3">Actions</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-700">{memberships.map(item => { const balance = Math.max(0, Number(item.finalAmount ?? item.amount ?? 0) - Number(item.paidAmount || 0)); return <tr key={item.id}><td className="py-3 pr-4 font-medium text-gray-800 dark:text-gray-200">{item.membershipPlanName || 'Membership'}</td><td className="py-3 pr-4">{displayDate(item.startDate)}</td><td className="py-3 pr-4">{displayDate(item.endDate)}</td><td className="py-3 pr-4">{money(item.finalAmount ?? item.amount)}</td><td className="py-3 pr-4">{money(item.paidAmount)}</td><td className="py-3 pr-4 capitalize">{item.paymentStatus || 'unpaid'}</td><td className="py-3 capitalize">{item.subscriptionStatus || item.status}</td><td className="py-3">{balance > 0 && !['cancelled', 'expired'].includes(item.subscriptionStatus) && <button type="button" onClick={() => { setPaymentSubscription(item); setPaymentAmount(String(balance)); setPaymentError(''); setPaymentNotice(''); }} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50 dark:border-gray-600 dark:text-primary-300">Record payment</button>}</td></tr>; })}</tbody></table></div> : <EmptyRows>No membership history recorded.</EmptyRows>}
      </SectionCard>}
      {isTrainer && <SectionCard title="Message member" icon={MessageSquare}>
        <form onSubmit={sendMemberMessage} className="space-y-3">
          <p className="text-sm text-gray-500 dark:text-gray-400">Send an SMS to this assigned member using the configured Fast2SMS gateway.</p>
          <textarea value={messageText} onChange={event => setMessageText(event.target.value)} maxLength={1000} rows={4} required aria-label="Message to member" placeholder={`Write a training update for ${member.name}…`} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" />
          {messageResult?.error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{messageResult.error}</p>}
          {messageResult?.success && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{messageResult.success}</p>}
          <button type="submit" disabled={messageSending || !member.phone || !messageText.trim()} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" />{messageSending ? 'Sending…' : 'Send SMS'}</button>
          {!member.phone && <p className="text-xs text-amber-700 dark:text-amber-300">This member does not have a mobile number on file.</p>}
        </form>
      </SectionCard>}
      {canManageDiet && <SectionCard title="Diet plans" icon={ClipboardList} action={<Link to="/diet-plans" className="text-sm font-semibold text-primary-700 hover:underline dark:text-primary-300">Manage plans</Link>}>
        {dietError && <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-300">{dietError}</p>}
        {dietNotice && <p role="status" className="mb-3 text-sm text-emerald-700 dark:text-emerald-300">{dietNotice}</p>}
        <form onSubmit={assignDietPlan} className="mb-5 grid gap-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-700/40 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Assign a plan
            <select value={selectedDietPlanId} onChange={event => setSelectedDietPlanId(event.target.value)} disabled={dietLoading || !dietPlans.length} className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100">
              <option value="">{dietLoading ? 'Loading plans…' : dietPlans.length ? 'Select a diet plan' : 'Create a diet plan first'}</option>
              {dietPlans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}{plan.goal ? ` · ${plan.goal}` : ''}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Start date
            <input type="date" value={dietStartDate} onChange={event => setDietStartDate(event.target.value)} className="mt-1.5 block rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100" />
          </label>
          <button type="submit" disabled={dietSaving || dietLoading || !dietPlans.length} className="rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">{dietSaving ? 'Assigning…' : 'Assign plan'}</button>
        </form>
        <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">A new assignment closes an overlapping current plan the day before it starts; previous plan history is retained.</p>
        {dietLoading ? <EmptyRows>Loading diet history…</EmptyRows> : dietAssignments.length ? (
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            {dietAssignments.map(assignment => (
              <article key={assignment.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">{assignment.plan?.name || 'Archived diet plan'}</h3>
                    <p className="mt-1 text-xs capitalize text-gray-500 dark:text-gray-400">{assignment.plan?.goal || 'General'} · {displayDate(assignment.startDate)}{assignment.endDate ? ` – ${displayDate(assignment.endDate)}` : ' · ongoing'}</p>
                  </div>
                  <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-semibold capitalize text-primary-700 dark:bg-primary-950/40 dark:text-primary-300">{assignment.status}</span>
                </div>
                {assignment.plan?.description && <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{assignment.plan.description}</p>}
                {assignment.plan?.meals && <p className="mt-2 whitespace-pre-line text-sm text-gray-600 dark:text-gray-300">{assignment.plan.meals}</p>}
              </article>
            ))}
          </div>
        ) : <EmptyRows>No diet plan assigned yet.</EmptyRows>}
      </SectionCard>}

      {!isTrainer && paymentSubscription && <div role="dialog" aria-modal="true" aria-labelledby="membership-payment-title" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"><form onSubmit={submitMembershipPayment} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-800"><h2 id="membership-payment-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">Record membership payment</h2><p className="mt-1 text-sm text-gray-500">{paymentSubscription.membershipPlanName} · Balance {money(Number(paymentSubscription.finalAmount || 0) - Number(paymentSubscription.paidAmount || 0))}</p>{paymentError && <p role="alert" className="mt-3 text-sm text-red-600">{paymentError}</p>}<label className="mt-4 block text-sm font-medium text-gray-700 dark:text-gray-300">Amount received (₹)<input autoFocus type="number" min="0.01" max={Number(paymentSubscription.finalAmount || 0) - Number(paymentSubscription.paidAmount || 0)} step="0.01" value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)} className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100" /></label><div className="mt-5 flex justify-end gap-2"><button type="button" disabled={paymentSaving} onClick={() => setPaymentSubscription(null)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</button><button type="submit" disabled={paymentSaving} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{paymentSaving ? 'Recording…' : 'Record payment'}</button></div></form></div>}

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Attendance history" icon={CalendarCheck}>
          {attendance.length ? <div className="max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700">{attendance.map(record => <div key={record.id} className="flex items-center justify-between gap-3 py-3 text-sm"><div><p className="font-medium text-gray-800 dark:text-gray-200">{displayDate(record.date)}</p><p className="text-xs text-gray-500">In {displayTime(record.checkIn)} · Out {displayTime(record.checkOut)}</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{record.status || 'present'}</span></div>)}</div> : <EmptyRows>No attendance recorded.</EmptyRows>}
        </SectionCard>
        {!isTrainer && <SectionCard title="Payment history" icon={Wallet}>
          {payments.length ? <div className="max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700">{payments.map(payment => <div key={payment.id} className="flex items-center justify-between gap-3 py-3 text-sm"><div><p className="font-medium text-gray-800 dark:text-gray-200">{payment.description || 'Payment'}</p><p className="text-xs text-gray-500">{displayDate(payment.date)}</p></div><span className="font-semibold text-emerald-700 dark:text-emerald-300">{money(payment.amount)}</span></div>)}</div> : <EmptyRows>No payments recorded.</EmptyRows>}
        </SectionCard>}
      </div>

      {!isTrainer && <SectionCard title="Member change history" icon={History}>
        {audit.length ? <div className="divide-y divide-gray-100 dark:divide-gray-700">{audit.map((entry, index) => <div key={`${entry.createdAt}-${index}`} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="font-medium capitalize text-gray-800 dark:text-gray-200">{entry.action.replaceAll('_', ' ')}</span><span className="text-gray-500">{new Date(entry.createdAt).toLocaleString()}</span></div>)}</div> : <EmptyRows>No changes recorded.</EmptyRows>}
      </SectionCard>}
    </section>
  );
}
