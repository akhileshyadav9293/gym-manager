import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, QrCode, Search, Trash2, UserRound, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  apiAddGymResource,
  apiDeleteGymResource,
  apiGetGymResource,
  apiUpdateGymResource,
} from '../../lib/api';
import { localDate } from '../../lib/dates';

const emptyMember = () => ({
  name: '',
  phone: '',
  email: '',
  emergencyContact: '',
  membershipPlanId: '',
  trainerId: '',
  startDate: localDate(),
  endDate: '',
  status: 'active',
  notes: '',
});
const inputClass = 'w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';

export default function Members() {
  const [members, setMembers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [form, setForm] = useState(emptyMember);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [qrMember, setQrMember] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [memberRows, planRows, trainerRows] = await Promise.all([
        apiGetGymResource('members'),
        apiGetGymResource('plans'),
        apiGetGymResource('trainers'),
      ]);
      setMembers(memberRows);
      setPlans(planRows);
      setTrainers(trainerRows);
    } catch (err) {
      setError(err.message || 'Could not load members.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const planById = useMemo(() => new Map(plans.map(plan => [plan.id, plan])), [plans]);
  const trainerById = useMemo(() => new Map(trainers.map(trainer => [trainer.id, trainer])), [trainers]);
  const visibleMembers = members.filter(member => {
    const matchesText = `${member.name} ${member.phone} ${member.email}`.toLowerCase().includes(search.toLowerCase());
    const expired = Boolean(member.endDate && member.endDate < localDate());
    const matchesStatus = statusFilter === 'all' ||
      (statusFilter === 'expired' ? expired : statusFilter === 'active' ? member.status === 'active' && !expired : member.status === statusFilter);
    return matchesText && matchesStatus;
  });

  const openNew = () => {
    setEditing(null);
    setForm(emptyMember());
    setError('');
    setModalOpen(true);
  };

  const openEdit = (member) => {
    setEditing(member.id);
    setForm({ ...emptyMember(), ...member });
    setError('');
    setModalOpen(true);
  };

  const setMembershipDates = (membershipPlanId, startDate) => {
    const plan = plans.find(item => item.id === membershipPlanId);
    if (!plan || !startDate) return { membershipPlanId, startDate };
    const end = new Date(`${startDate}T00:00:00`);
    end.setDate(end.getDate() + Math.max(1, Number(plan.durationDays) || 1) - 1);
    const endDate = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
    return { membershipPlanId, startDate, endDate };
  };

  const saveMember = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await apiUpdateGymResource('members', { ...form, id: editing });
      else await apiAddGymResource('members', form);
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not save member.');
    } finally {
      setSaving(false);
    }
  };

  const deleteMember = async (member) => {
    if (!confirm(`Delete ${member.name}'s member record?`)) return;
    setError('');
    try {
      await apiDeleteGymResource('members', member.id);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete member.');
    }
  };

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Members</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{members.length} member{members.length === 1 ? '' : 's'} in your gym</p>
        </div>
        <button onClick={openNew} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
          <Plus className="h-4 w-4" /> Add member
        </button>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="flex max-w-md flex-1 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 dark:border-gray-700 dark:bg-gray-800">
          <Search className="h-4 w-4 text-gray-400" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search members..." className="w-full bg-transparent py-2.5 text-sm outline-none dark:text-gray-100" />
        </label>
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800/80 dark:text-gray-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Member</th>
                <th className="px-5 py-3 font-semibold">Membership</th>
                <th className="px-5 py-3 font-semibold">Valid through</th>
                <th className="px-5 py-3 font-semibold">Trainer</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                <tr><td colSpan="6" className="px-5 py-10 text-center text-sm text-gray-500">Loading members...</td></tr>
              ) : visibleMembers.length === 0 ? (
                <tr><td colSpan="6" className="px-5 py-10 text-center text-sm text-gray-500">No members found. Add your first member to get started.</td></tr>
              ) : visibleMembers.map(member => (
                <tr key={member.id} className="text-sm text-gray-700 dark:text-gray-200">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"><UserRound className="h-5 w-5" /></div>
                      <div><p className="font-semibold">{member.name}</p><p className="text-xs text-gray-500">{member.phone || member.email || 'No contact details'}</p></div>
                    </div>
                  </td>
                  <td className="px-5 py-4">{planById.get(member.membershipPlanId)?.name || 'No plan'}</td>
                  <td className="px-5 py-4">{member.endDate || '—'}</td>
                  <td className="px-5 py-4">{trainerById.get(member.trainerId)?.name || 'Unassigned'}</td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${member.endDate && member.endDate < localDate() ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : member.status === 'active' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>{member.endDate && member.endDate < localDate() ? 'expired' : member.status || 'active'}</span></td>
                  <td className="px-5 py-4 text-right">
                    <button onClick={() => setQrMember(member)} aria-label={`Show ${member.name}'s QR card`} className="mr-1 rounded-lg p-2 text-gray-500 hover:bg-primary-50 hover:text-primary-600 dark:hover:bg-gray-700"><QrCode className="h-4 w-4" /></button>
                    <button onClick={() => openEdit(member)} aria-label={`Edit ${member.name}`} className="mr-1 rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => deleteMember(member)} aria-label={`Delete ${member.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/50 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{editing ? 'Edit member' : 'Add member'}</h2>
              <button onClick={() => setModalOpen(false)} aria-label="Close dialog" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={saveMember} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Full name<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Phone<input value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Email<input type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Emergency contact<input value={form.emergencyContact} onChange={event => setForm({ ...form, emergencyContact: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Membership plan<select value={form.membershipPlanId} onChange={event => setForm({ ...form, ...setMembershipDates(event.target.value, form.startDate) })} className={`${inputClass} mt-1.5`}><option value="">No plan selected</option>{plans.filter(plan => plan.active || plan.id === form.membershipPlanId).map(plan => <option key={plan.id} value={plan.id}>{plan.name} · ₹{Number(plan.price).toLocaleString('en-IN')}</option>)}</select></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Trainer<select value={form.trainerId} onChange={event => setForm({ ...form, trainerId: event.target.value })} className={`${inputClass} mt-1.5`}><option value="">Unassigned</option>{trainers.filter(trainer => trainer.status === 'active').map(trainer => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}</select></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Start date<input type="date" value={form.startDate} onChange={event => setForm({ ...form, ...setMembershipDates(form.membershipPlanId, event.target.value) })} className={`${inputClass} mt-1.5`} /></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Valid through<input type="date" value={form.endDate} onChange={event => setForm({ ...form, endDate: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Status<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })} className={`${inputClass} mt-1.5`}><option value="active">Active</option><option value="paused">Paused</option></select></label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Notes<textarea rows="3" value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} className={`${inputClass} mt-1.5`} /></label>
              </div>
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">{saving ? 'Saving...' : 'Save member'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {qrMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/50 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setQrMember(null); }}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl dark:bg-gray-800">
            <div className="mb-4 flex items-center justify-between"><h2 className="font-bold text-gray-900 dark:text-gray-100">Member check-in card</h2><button onClick={() => setQrMember(null)} aria-label="Close QR card" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button></div>
            <div className="mx-auto inline-flex rounded-2xl border border-gray-100 bg-white p-4"><QRCodeSVG value={qrMember.qrToken} size={220} level="M" /></div>
            <p className="mt-4 text-lg font-bold text-gray-900 dark:text-gray-100">{qrMember.name}</p>
            <p className="mt-1 text-sm text-gray-500">Show this QR at reception to check in.</p>
          </div>
        </div>
      )}
    </section>
  );
}
