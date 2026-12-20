import { useEffect, useMemo, useState } from 'react';
import { IndianRupee, Plus } from 'lucide-react';
import { apiAddPayment, apiGetPayments, apiGetGymResource } from '../../lib/api';
import { localDate } from '../../lib/dates';

const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;
const inputClass = 'w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';

export default function Payments() {
  const [members, setMembers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ customerId: '', amount: '', date: localDate(), description: '' });
  const memberById = useMemo(() => new Map(members.map(member => [member.id, member])), [members]);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [memberRows, paymentRows] = await Promise.all([
        apiGetGymResource('members'),
        apiGetPayments(),
      ]);
      setMembers(memberRows);
      setPayments(paymentRows.sort((a, b) => new Date(b.date) - new Date(a.date)));
    } catch (err) {
      setError(err.message || 'Could not load payments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const submitPayment = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiAddPayment({
        customerId: form.customerId,
        amount: Number(form.amount),
        date: form.date,
        description: form.description.trim(),
      });
      setForm({ customerId: '', amount: '', date: localDate(), description: '' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not record payment.');
    } finally {
      setSaving(false);
    }
  };

  const totalCollected = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

  return (
    <section>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Payments</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Record and review membership payments.</p>
      </div>

      <div className="mb-6 grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
        <form onSubmit={submitPayment} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100"><Plus className="h-4 w-4 text-primary-600" /> Record payment</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Member<select required value={form.customerId} onChange={event => setForm({ ...form, customerId: event.target.value })} className={`${inputClass} mt-1.5`}><option value="">Select a member</option>{members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Amount (₹)<input required type="number" min="1" step="0.01" value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Date<input required type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Note<input value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="Membership renewal, personal training..." className={`${inputClass} mt-1.5`} /></label>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button type="submit" disabled={saving || members.length === 0} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><IndianRupee className="h-4 w-4" />{saving ? 'Saving...' : 'Save payment'}</button>
        </form>

        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">Total payments recorded</p>
          <p className="mt-2 text-3xl font-bold text-emerald-800 dark:text-emerald-200">{money(totalCollected)}</p>
          <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300/80">{payments.length} transaction{payments.length === 1 ? '' : 's'}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800/80 dark:text-gray-400"><tr><th className="px-5 py-3 font-semibold">Date</th><th className="px-5 py-3 font-semibold">Member</th><th className="px-5 py-3 font-semibold">Description</th><th className="px-5 py-3 text-right font-semibold">Amount</th></tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? <tr><td colSpan="4" className="px-5 py-10 text-center text-sm text-gray-500">Loading payments...</td></tr> : payments.length === 0 ? <tr><td colSpan="4" className="px-5 py-10 text-center text-sm text-gray-500">No payments recorded yet.</td></tr> : payments.map(payment => (
                <tr key={payment.id} className="text-sm text-gray-700 dark:text-gray-200"><td className="px-5 py-4">{new Date(payment.date).toLocaleDateString()}</td><td className="px-5 py-4 font-medium">{memberById.get(payment.customerId)?.name || 'Unknown member'}</td><td className="px-5 py-4 text-gray-500">{payment.description || 'Membership payment'}</td><td className="px-5 py-4 text-right font-semibold text-emerald-700 dark:text-emerald-300">{money(payment.amount)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
