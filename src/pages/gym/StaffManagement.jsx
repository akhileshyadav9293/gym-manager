import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  CalendarClock,
  Check,
  Clock3,
  Edit3,
  Eye,
  EyeOff,
  IndianRupee,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import { localDate } from '../../lib/dates';
import {
  apiCheckInStaff,
  apiCheckOutStaff,
  apiCreateStaff,
  apiCreateStaffLeaveRequest,
  apiCreateStaffPayroll,
  apiCreateStaffShift,
  apiDeleteStaffShift,
  apiGetStaff,
  apiGetStaffAttendance,
  apiGetStaffLeaveRequests,
  apiGetStaffPayroll,
  apiGetStaffRoles,
  apiGetStaffShifts,
  apiSeedRoleDemoAccounts,
  apiDeleteStaff,
  apiMarkStaffPayrollPaid,
  apiReviewStaffLeaveRequest,
  apiSendDirectSms,
  apiSendStaffCredentialEmail,
  apiUpdateStaff,
} from '../../lib/api';

const tabs = [
  { id: 'directory', label: 'Staff directory', icon: UsersRound },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'leave', label: 'Leave', icon: CalendarClock },
  { id: 'payroll', label: 'Payroll', icon: IndianRupee },
  { id: 'shifts', label: 'Shifts', icon: Clock3 },
  { id: 'roles', label: 'Roles & access', icon: Shield },
];
const inputClass = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 dark:border-gym-700 dark:bg-gym-800 dark:text-gray-100';
const emptyStaff = () => ({ name: '', role: '', phone: '', email: '', loginUsername: '', loginPin: '', hasLogin: false, trainerId: '', joiningDate: localDate(), salary: '', status: 'active' });
const displayDate = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : '—';
const displayTime = value => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
const money = amount => `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function StaffManagement() {
  const navigate = useNavigate();
  const { section } = useParams();
  const [staff, setStaff] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [payroll, setPayroll] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [staffDialog, setStaffDialog] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [showStaffPin, setShowStaffPin] = useState(false);
  const [credentialDelivery, setCredentialDelivery] = useState(null);
  const [demoCredentialDialog, setDemoCredentialDialog] = useState(false);
  const [demoCredentials, setDemoCredentials] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [staffForm, setStaffForm] = useState(emptyStaff);
  const [attendanceStaffId, setAttendanceStaffId] = useState(() =>
    localStorage.getItem('app_role') === 'Trainer' ? localStorage.getItem('app_staff_id') || '' : ''
  );
  const [staffRoleFilter, setStaffRoleFilter] = useState('all');
  const [attendanceRoleFilter, setAttendanceRoleFilter] = useState('all');
  const [leaveForm, setLeaveForm] = useState({ staffId: '', startDate: localDate(), endDate: localDate(), leaveType: 'annual', reason: '' });
  const [payrollForm, setPayrollForm] = useState({ staffId: '', period: localDate().slice(0, 7), amount: '' });
  const [shiftForm, setShiftForm] = useState({ staffId: '', date: localDate(), startTime: '09:00', endTime: '17:00', notes: '' });

  const loadData = useCallback(async () => {
    try {
      const role = localStorage.getItem('app_role');
      const isAdmin = role === 'Owner/Admin';
      const canManageStaff = isAdmin || role === 'Manager';
      const canViewPayroll = isAdmin || role === 'Accountant';
      const isTrainer = role === 'Trainer';
      const trainerStaffId = localStorage.getItem('app_staff_id') || '';
      if (isTrainer && !trainerStaffId) {
        throw new Error('Your trainer login is not linked to a staff profile. Contact an Owner/Admin.');
      }
      const [staffRows, attendanceRows, leaveRows, payrollRows, shiftRows, roleRows] = await Promise.all([
        isTrainer
          ? Promise.resolve([{
            id: trainerStaffId,
            name: localStorage.getItem('app_display_name') || 'Trainer',
            role: 'Trainer',
            status: 'active',
          }])
          : apiGetStaff(),
        canManageStaff || isTrainer
          ? apiGetStaffAttendance(isTrainer ? { staffId: trainerStaffId } : {})
          : Promise.resolve([]),
        canManageStaff ? apiGetStaffLeaveRequests() : Promise.resolve([]),
        canViewPayroll ? apiGetStaffPayroll() : Promise.resolve([]),
        canManageStaff ? apiGetStaffShifts() : Promise.resolve([]),
        isAdmin ? apiGetStaffRoles() : Promise.resolve([]),
      ]);
      if (![staffRows, attendanceRows, leaveRows, payrollRows, shiftRows, roleRows].every(Array.isArray)) {
        throw new Error('The staff service returned an invalid response.');
      }
      setStaff(staffRows);
      setAttendance(attendanceRows);
      setLeaveRequests(leaveRows);
      setPayroll(payrollRows);
      setShifts(shiftRows);
      setRoles(roleRows);
    } catch (err) {
      setError(err.message || 'Could not load staff management data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const activeStaff = useMemo(() => staff.filter(person => person.status === 'active'), [staff]);
  const currentRole = localStorage.getItem('app_role');
  const isOwnerAdmin = currentRole === 'Owner/Admin';
  const isTrainer = currentRole === 'Trainer';
  const canViewPayroll = currentRole === 'Owner/Admin' || currentRole === 'Accountant';
  const canManageStaff = isOwnerAdmin || currentRole === 'Manager';
  const availableStaffRoles = [...new Set(staff.map(person => person.role).filter(Boolean))].sort();
  const filteredStaff = staffRoleFilter === 'all'
    ? staff
    : staff.filter(person => person.role === staffRoleFilter);
  const filteredAttendance = attendance.filter(record => {
    if (attendanceRoleFilter === 'all') return true;
    const person = staff.find(item => item.id === record.staffId);
    return attendanceRoleFilter === 'trainers'
      ? person?.role === 'Trainer'
      : person?.role !== 'Trainer';
  });
  const currentMonth = localDate().slice(0, 7);
  const trainerAttendance = attendance.filter(record =>
    staff.some(person => person.id === record.staffId && person.role === 'Trainer')
  );
  const trainerMonthlyAttendance = trainerAttendance.filter(record => record.date?.startsWith(currentMonth));
  const trainerMonthlyMinutes = trainerMonthlyAttendance.reduce(
    (total, record) => total + Number(record.durationMinutes || 0),
    0,
  );
  const activeTrainerShifts = trainerAttendance.filter(record =>
    record.status === 'checked_in' && !record.checkOut
  ).length;
  const visibleTabs = tabs.filter(item => {
    if (item.id === 'directory') return ['Owner/Admin', 'Manager', 'Accountant'].includes(currentRole);
    if (item.id === 'payroll') return canViewPayroll;
    if (item.id === 'roles') return isOwnerAdmin;
    if (item.id === 'attendance') return canManageStaff || isTrainer;
    return ['Owner/Admin', 'Manager'].includes(currentRole);
  });
  const payrollPending = payroll.filter(record => record.status === 'pending').reduce((sum, record) => sum + Number(record.amount || 0), 0);
  const tab = tabs.some(item => item.id === section) ? section : 'directory';

  const runAction = async (action, successMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await loadData();
      setNotice(successMessage);
    } catch (err) {
      setError(err.message || 'The requested staff operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const deliverStaffCredentials = async credentials => {
    const signInUrl = window.location.origin;
    const smsMessage = `FitGM staff sign-in. Username: ${credentials.username}. 4-digit PIN: ${credentials.pin}. Sign in at ${signInUrl}`;
    const [smsResult, emailResult] = await Promise.allSettled([
      credentials.smsSent ? Promise.resolve() : apiSendDirectSms(credentials.phone, smsMessage),
      credentials.emailSent
        ? Promise.resolve()
        : apiSendStaffCredentialEmail(credentials.staffId, credentials.pin, signInUrl),
    ]);
    const smsSent = credentials.smsSent || smsResult.status === 'fulfilled';
    const emailSent = credentials.emailSent || emailResult.status === 'fulfilled';
    if (smsSent && emailSent) {
      setCredentialDelivery(null);
      setError('');
      setNotice(`Login credentials sent to ${credentials.name} by SMS and email.`);
      return;
    }

    const smsError = smsSent ? '' : smsResult.reason?.message || 'SMS delivery failed.';
    const emailError = emailSent ? '' : emailResult.reason?.message || 'Email delivery failed.';
    setCredentialDelivery({ ...credentials, smsSent, emailSent, smsError, emailError });
    setNotice('');
    const savedMessage = credentials.profileCreated ? 'Staff profile created' : 'Staff profile updated';
    setError(`${savedMessage}, but credential delivery is incomplete. SMS: ${smsSent ? 'sent' : smsError} Email: ${emailSent ? 'sent' : emailError}`);
  };

  const retryCredentialDelivery = async () => {
    if (!credentialDelivery) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deliverStaffCredentials(credentialDelivery);
    } finally {
      setBusy(false);
    }
  };

  const saveStaff = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const formData = { ...staffForm };
    const currentEditingId = editingId;
    try {
      let savedStaff;
      if (currentEditingId) {
        savedStaff = await apiUpdateStaff(currentEditingId, { ...formData, salary: Number(formData.salary || 0) });
      } else {
        savedStaff = await apiCreateStaff({ ...formData, salary: Number(formData.salary || 0) });
      }
      setStaffDialog(false);
      setEditingId('');
      setShowStaffPin(false);
      setStaffForm(emptyStaff());
      await loadData();
      if (formData.loginPin) {
        await deliverStaffCredentials({
          staffId: savedStaff.id,
          name: savedStaff.name,
          phone: formData.phone,
          email: formData.email,
          username: savedStaff.loginUsername || formData.loginUsername,
          pin: formData.loginPin,
          profileCreated: !currentEditingId,
          smsSent: false,
          emailSent: false,
        });
      } else {
        setNotice(currentEditingId ? 'Staff profile updated.' : 'Staff member added.');
      }
    } catch (err) {
      setError(err.message || 'Could not save the staff profile.');
    } finally {
      setBusy(false);
    }
  };

  const editStaff = person => {
    setEditingId(person.id);
    setShowStaffPin(false);
    setStaffForm({
      name: person.name || '',
      role: person.role || '',
      phone: person.phone || '',
      email: person.email || '',
      loginUsername: person.loginUsername || '',
      loginPin: '',
      hasLogin: person.hasLogin || false,
      trainerId: person.trainerId || '',
      joiningDate: person.joiningDate || localDate(),
      salary: String(person.salary || ''),
      status: person.status || 'active',
    });
    setStaffDialog(true);
  };

  const handleAttendance = async activeRecord => {
    if (!attendanceStaffId) {
      setError('Add a staff profile before recording attendance.');
      return;
    }
    await runAction(
      () => activeRecord
        ? apiCheckOutStaff(activeRecord.id)
        : apiCheckInStaff(attendanceStaffId),
      activeRecord ? 'Staff check-out recorded.' : 'Staff check-in recorded.',
    );
  };

  const saveLeave = event => {
    event.preventDefault();
    return runAction(() => apiCreateStaffLeaveRequest(leaveForm), 'Leave request recorded.');
  };

  const savePayroll = event => {
    event.preventDefault();
    return runAction(() => apiCreateStaffPayroll({ ...payrollForm, amount: Number(payrollForm.amount) }), 'Payroll record created.');
  };

  const saveShift = event => {
    event.preventDefault();
    return runAction(() => apiCreateStaffShift(shiftForm), 'Staff shift scheduled.');
  };

  const deleteStaff = person => {
    setDeleteTarget(person);
  };

  const confirmDeleteStaff = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await runAction(() => apiDeleteStaff(deleteTarget.id), `${deleteTarget.name} and their staff records were deleted.`);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const seedRoleDemoAccounts = async () => {
    if (!window.confirm('Replace only demo accounts created by this feature? Existing staff and gym records will be kept.')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiSeedRoleDemoAccounts();
      await loadData();
      setDemoCredentials(result.accounts);
      setDemoCredentialDialog(true);
      setNotice('Role demo accounts are ready. Save their PINs now; they are shown only to the Admin and are not stored in plain text.');
    } catch (err) {
      setError(err.message || 'Could not create role demo accounts.');
    } finally {
      setBusy(false);
    }
  };

  const pendingLeaveCount = leaveRequests.filter(request => request.status === 'pending').length;
  const tabClass = selected => `inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${tab === selected ? 'bg-primary-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gym-700'}`;

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{isTrainer ? 'Trainer attendance' : 'Staff Management'}</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{isTrainer ? 'Record your check-in and check-out, and review your tracked hours.' : 'Manage staff profiles, attendance, leave, payroll, and shifts.'}</p></div>
        {isOwnerAdmin && <div className="flex flex-wrap gap-2 self-start">
          <button type="button" disabled={busy || Boolean(credentialDelivery)} onClick={seedRoleDemoAccounts} className="inline-flex items-center gap-2 rounded-xl border border-primary-200 px-4 py-2.5 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-primary-800 dark:text-primary-300 dark:hover:bg-primary-950/40">Replace role demo accounts</button>
          <button type="button" disabled={busy || Boolean(credentialDelivery)} onClick={() => { setEditingId(''); setShowStaffPin(false); setStaffForm(emptyStaff()); setStaffDialog(true); }} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"><UserPlus className="h-4 w-4" />Add staff member</button>
        </div>}
      </header>

      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{error}</span>{credentialDelivery ? <button type="button" disabled={busy} onClick={retryCredentialDelivery} className="shrink-0 font-semibold underline disabled:opacity-50">Retry delivery</button> : <button type="button" onClick={() => { setError(''); setLoading(true); loadData(); }} className="shrink-0 font-semibold underline">Retry</button>}</div>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      {!isTrainer && <div className={`grid gap-3 ${canViewPayroll && canManageStaff ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <article className="rounded-2xl border border-gray-100 bg-white p-4 dark:border-gym-700 dark:bg-gym-800"><p className="text-sm text-gray-500 dark:text-gray-400">Active staff</p><p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{activeStaff.length}</p></article>
        {canManageStaff && <article className="rounded-2xl border border-amber-100 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30"><p className="text-sm text-amber-700 dark:text-amber-300">Leave requests awaiting review</p><p className="mt-1 text-2xl font-bold text-amber-800 dark:text-amber-200">{pendingLeaveCount}</p></article>}
        {canViewPayroll && <article className="rounded-2xl border border-primary-100 bg-primary-50 p-4 dark:border-primary-900/50 dark:bg-primary-950/30"><p className="text-sm text-primary-700 dark:text-primary-300">Unpaid payroll</p><p className="mt-1 text-2xl font-bold text-primary-800 dark:text-primary-200">{money(payrollPending)}</p></article>}
      </div>}

      <nav aria-label="Staff management sections" className="flex gap-2 overflow-x-auto rounded-2xl border border-gray-100 bg-white p-2 dark:border-gym-700 dark:bg-gym-800">
        {visibleTabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} onClick={() => navigate(id === 'directory' ? '/staff' : `/staff/${id}`)} className={tabClass(id)}><Icon className="h-4 w-4" />{label}{id === 'leave' && pendingLeaveCount > 0 && <span className="rounded-full bg-white/20 px-1.5 text-xs">{pendingLeaveCount}</span>}</button>)}
      </nav>

      {loading ? <div className="space-y-3"><div className="h-16 animate-pulse rounded-2xl bg-gray-100 dark:bg-gym-800" />{[1, 2, 3].map(item => <div key={item} className="h-24 animate-pulse rounded-2xl bg-gray-100 dark:bg-gym-800" />)}</div> : <>
        {tab === 'directory' && <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gym-700 dark:bg-gym-800">
            <label className="flex items-center gap-3 text-sm font-medium text-gray-700 dark:text-gray-300">
              Filter by role
              <select aria-label="Filter staff by role" value={staffRoleFilter} onChange={event => setStaffRoleFilter(event.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gym-700 dark:bg-gym-800 dark:text-gray-100">
                <option value="all">All roles</option>
                {availableStaffRoles.map(role => <option key={role} value={role}>{role}</option>)}
              </select>
            </label>
            <p className="text-sm text-gray-500 dark:text-gray-400">Showing {filteredStaff.length} of {staff.length} staff members</p>
          </div>
          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gym-700 dark:bg-gym-800">
          {filteredStaff.length ? <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left"><thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gym-700 dark:bg-gym-900/80 dark:text-gray-400"><tr><th className="p-4">Staff member</th><th className="p-4">Role</th><th className="p-4">Joining date</th>{canViewPayroll && <th className="p-4">Monthly salary</th>}<th className="p-4">Status</th><th className="p-4 text-right">Action</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gym-700">{filteredStaff.map(person => <tr key={person.id}>
            <td className="p-4"><p className="font-semibold text-gray-900 dark:text-gray-100">{person.name}</p><p className="mt-0.5 text-xs text-gray-500">{person.phone || 'No phone'}{person.email ? ` · ${person.email}` : ''}</p>{isOwnerAdmin && <p className={`mt-1 text-xs ${person.hasLogin ? 'text-emerald-600 dark:text-emerald-400' : 'font-semibold text-amber-700 dark:text-amber-300'}`}>{person.hasLogin ? 'Login enabled' : 'Sign-in not configured'}</p>}</td>
            <td className="p-4 text-sm text-gray-700 dark:text-gray-300">{person.role}</td><td className="p-4 text-sm text-gray-600 dark:text-gray-300">{displayDate(person.joiningDate)}</td>{canViewPayroll && <td className="p-4 text-sm text-gray-700 dark:text-gray-300">{money(person.salary)}</td>}
            <td className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${person.status === 'active' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>{person.status}</span></td>
            <td className="p-4 text-right">{isOwnerAdmin && <div className="flex justify-end gap-2">
              <button type="button" disabled={Boolean(credentialDelivery)} onClick={() => editStaff(person)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"><Edit3 className="h-4 w-4" />Edit</button>
              <button type="button" disabled={busy || Boolean(credentialDelivery)} onClick={() => deleteStaff(person)} aria-label={`Delete ${person.name}`} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/30"><Trash2 className="h-4 w-4" />Delete</button>
            </div>}</td>
          </tr>)}</tbody></table></div> : staff.length
            ? <EmptyState title="No staff match this role" message="Choose a different role to see matching staff members." />
            : <EmptyState title="No staff profiles yet" message="Add your staff to start managing attendance, leave, payroll, and shifts." />}
          </div>
        </>}

        {tab === 'attendance' && <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-primary-100 bg-primary-50 p-4 dark:border-primary-900/50 dark:bg-primary-950/30"><p className="text-sm font-medium text-primary-700 dark:text-primary-300">{isTrainer ? 'My hours this month' : 'Trainer hours this month'}</p><p className="mt-1 text-2xl font-bold text-primary-800 dark:text-primary-200">{Math.floor(trainerMonthlyMinutes / 60)}h {trainerMonthlyMinutes % 60}m</p></article>
            <article className="rounded-2xl border border-gray-100 bg-white p-4 dark:border-gym-700 dark:bg-gym-800"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">{isTrainer ? 'My shifts this month' : 'Trainer shifts this month'}</p><p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{trainerMonthlyAttendance.length}</p></article>
            <article className="rounded-2xl border border-amber-100 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30"><p className="text-sm font-medium text-amber-700 dark:text-amber-300">{isTrainer ? 'My active check-in' : 'Trainers currently checked in'}</p><p className="mt-1 text-2xl font-bold text-amber-800 dark:text-amber-200">{isTrainer ? (activeTrainerShifts ? 'Yes' : 'No') : activeTrainerShifts}</p></article>
          </div>
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gym-700 dark:bg-gym-800">
            {isTrainer
              ? <p className="min-w-60 flex-1 text-sm font-medium text-gray-700 dark:text-gray-300">Trainer profile: <span className="font-semibold">{staff[0]?.name || 'Not linked'}</span></p>
              : <label className="min-w-60 flex-1 text-sm font-medium text-gray-700 dark:text-gray-300">Staff member<select value={attendanceStaffId} onChange={event => setAttendanceStaffId(event.target.value)} className={inputClass}><option value="">Select staff</option>{activeStaff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
            {(() => {
              const activeRecord = attendance.find(item => item.staffId === attendanceStaffId && item.status === 'checked_in' && !item.checkOut);
              return <button type="button" disabled={busy || !activeStaff.length || !attendanceStaffId} onClick={() => handleAttendance(activeRecord)} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 ${activeRecord ? 'bg-amber-600 hover:bg-amber-700' : 'bg-primary-600 hover:bg-primary-700'}`}><CalendarCheck className="h-4 w-4" />{activeRecord ? 'Check out' : 'Check in'}</button>;
            })()}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gym-700 dark:bg-gym-800">
            <p className="text-sm text-gray-500 dark:text-gray-400">Showing {filteredAttendance.length} attendance records</p>
            {!isTrainer && <label className="flex items-center gap-3 text-sm font-medium text-gray-700 dark:text-gray-300">Filter by role<select aria-label="Filter attendance by role" value={attendanceRoleFilter} onChange={event => setAttendanceRoleFilter(event.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gym-700 dark:bg-gym-800 dark:text-gray-100"><option value="all">All roles</option><option value="trainers">Trainers only</option><option value="other">Other staff</option></select></label>}
          </div>
          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white dark:border-gym-700 dark:bg-gym-800">{filteredAttendance.length ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gym-900/80 dark:text-gray-400"><tr><th className="p-4">Staff</th><th className="p-4">Role</th><th className="p-4">Date</th><th className="p-4">Check-in</th><th className="p-4">Check-out</th><th className="p-4">Duration</th><th className="p-4">Status</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gym-700">{filteredAttendance.map(record => <tr key={record.id} className="text-sm"><td className="p-4 font-medium">{record.staffName}</td><td className="p-4">{staff.find(person => person.id === record.staffId)?.role || '—'}</td><td className="p-4">{displayDate(record.date)}</td><td className="p-4">{displayTime(record.checkIn)}</td><td className="p-4">{displayTime(record.checkOut)}</td><td className="p-4">{record.durationMinutes === null ? '—' : `${record.durationMinutes} min`}</td><td className="p-4 capitalize">{record.status.replace('_', ' ')}</td></tr>)}</tbody></table></div> : <EmptyState title="No attendance records" message="Use check-in above to record a staff shift start." />}</div>
        </div>}

        {tab === 'leave' && <div className="grid gap-4 xl:grid-cols-[minmax(280px,360px)_1fr]">
          <form onSubmit={saveLeave} className="h-fit rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Record leave request</h2>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Staff member<select required value={leaveForm.staffId} onChange={event => setLeaveForm({ ...leaveForm, staffId: event.target.value })} className={inputClass}><option value="">Select staff</option>{staff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-sm font-medium text-gray-700 dark:text-gray-300">From<input required type="date" value={leaveForm.startDate} onChange={event => setLeaveForm({ ...leaveForm, startDate: event.target.value })} className={inputClass} /></label><label className="text-sm font-medium text-gray-700 dark:text-gray-300">To<input required type="date" min={leaveForm.startDate} value={leaveForm.endDate} onChange={event => setLeaveForm({ ...leaveForm, endDate: event.target.value })} className={inputClass} /></label></div>
            <label className="mt-3 block text-sm font-medium text-gray-700 dark:text-gray-300">Leave type<select value={leaveForm.leaveType} onChange={event => setLeaveForm({ ...leaveForm, leaveType: event.target.value })} className={inputClass}><option value="annual">Annual</option><option value="sick">Sick</option><option value="personal">Personal</option><option value="unpaid">Unpaid</option></select></label>
            <label className="mt-3 block text-sm font-medium text-gray-700 dark:text-gray-300">Reason<textarea maxLength={1000} rows={3} value={leaveForm.reason} onChange={event => setLeaveForm({ ...leaveForm, reason: event.target.value })} className={inputClass} /></label>
            <button type="submit" disabled={busy || !staff.length} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><Plus className="h-4 w-4" />Submit request</button>
          </form>
          <div className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-3 font-semibold text-gray-900 dark:text-gray-100">Leave requests</h2>
            {leaveRequests.length ? <div className="divide-y divide-gray-100 dark:divide-gray-700">{leaveRequests.map(request => <article key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium text-gray-900 dark:text-gray-100">{request.staffName} · <span className="capitalize">{request.leaveType}</span></p><p className="mt-1 text-xs text-gray-500">{displayDate(request.startDate)} – {displayDate(request.endDate)}{request.reason ? ` · ${request.reason}` : ''}</p></div><div className="flex items-center gap-2"><span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs capitalize text-gray-700 dark:bg-gray-700 dark:text-gray-200">{request.status}</span>{request.status === 'pending' && <><button type="button" disabled={busy} onClick={() => runAction(() => apiReviewStaffLeaveRequest(request.id, 'approved'), 'Leave request approved.')} aria-label="Approve leave" className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30"><Check className="h-4 w-4" /></button><button type="button" disabled={busy} onClick={() => runAction(() => apiReviewStaffLeaveRequest(request.id, 'rejected'), 'Leave request rejected.')} aria-label="Reject leave" className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950/30"><X className="h-4 w-4" /></button></>}</div></article>)}</div> : <EmptyState title="No leave requests" message="New staff leave requests will appear here." />}
          </div>
        </div>}

        {tab === 'payroll' && <div className="grid gap-4 xl:grid-cols-[minmax(280px,360px)_1fr]">
          <form onSubmit={savePayroll} className="h-fit rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Create payroll record</h2>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Staff member<select required value={payrollForm.staffId} onChange={event => { const selected = staff.find(person => person.id === event.target.value); setPayrollForm({ ...payrollForm, staffId: event.target.value, amount: String(selected?.salary || '') }); }} className={inputClass}><option value="">Select staff</option>{staff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-sm font-medium text-gray-700 dark:text-gray-300">Pay period<input required type="month" value={payrollForm.period} onChange={event => setPayrollForm({ ...payrollForm, period: event.target.value })} className={inputClass} /></label><label className="text-sm font-medium text-gray-700 dark:text-gray-300">Amount (₹)<input required type="number" min="0.01" step="0.01" value={payrollForm.amount} onChange={event => setPayrollForm({ ...payrollForm, amount: event.target.value })} className={inputClass} /></label></div>
            <button type="submit" disabled={busy || !staff.length} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><Plus className="h-4 w-4" />Create payroll</button>
          </form>
          <div className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-3 font-semibold text-gray-900 dark:text-gray-100">Payroll history</h2>
            {payroll.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left"><thead className="text-xs uppercase text-gray-500"><tr><th className="pb-3 pr-4">Staff</th><th className="pb-3 pr-4">Period</th><th className="pb-3 pr-4">Amount</th><th className="pb-3 pr-4">Status</th><th className="pb-3">Action</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-700">{payroll.map(record => <tr key={record.id}><td className="py-3 pr-4 font-medium">{record.staffName}</td><td className="py-3 pr-4">{record.period}</td><td className="py-3 pr-4">{money(record.amount)}</td><td className="py-3 pr-4 capitalize">{record.status}{record.paidAt ? <span className="ml-1 text-xs text-gray-500">· {displayDate(record.paidAt)}</span> : ''}</td><td className="py-3">{record.status === 'pending' && <button type="button" disabled={busy} onClick={() => runAction(() => apiMarkStaffPayrollPaid(record.id), 'Payroll marked as paid.')} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-50 dark:border-gray-600 dark:text-primary-300">Mark paid</button>}</td></tr>)}</tbody></table></div> : <EmptyState title="No payroll records" message="Create a payroll record for a staff member and pay period." />}
          </div>
        </div>}

        {tab === 'shifts' && <div className="grid gap-4 xl:grid-cols-[minmax(280px,360px)_1fr]">
          <form onSubmit={saveShift} className="h-fit rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">Schedule a shift</h2>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Staff member<select required value={shiftForm.staffId} onChange={event => setShiftForm({ ...shiftForm, staffId: event.target.value })} className={inputClass}><option value="">Select active staff</option>{activeStaff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="mt-3 block text-sm font-medium text-gray-700 dark:text-gray-300">Date<input required type="date" value={shiftForm.date} onChange={event => setShiftForm({ ...shiftForm, date: event.target.value })} className={inputClass} /></label>
            <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-sm font-medium text-gray-700 dark:text-gray-300">Start<input required type="time" value={shiftForm.startTime} onChange={event => setShiftForm({ ...shiftForm, startTime: event.target.value })} className={inputClass} /></label><label className="text-sm font-medium text-gray-700 dark:text-gray-300">End<input required type="time" value={shiftForm.endTime} onChange={event => setShiftForm({ ...shiftForm, endTime: event.target.value })} className={inputClass} /></label></div>
            <label className="mt-3 block text-sm font-medium text-gray-700 dark:text-gray-300">Notes<input maxLength={500} value={shiftForm.notes} onChange={event => setShiftForm({ ...shiftForm, notes: event.target.value })} className={inputClass} /></label>
            <button type="submit" disabled={busy || !activeStaff.length} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><Plus className="h-4 w-4" />Schedule shift</button>
          </form>
          <div className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-3 font-semibold text-gray-900 dark:text-gray-100">Scheduled shifts</h2>
            {shifts.length ? <div className="divide-y divide-gray-100 dark:divide-gray-700">{shifts.map(shift => <article key={shift.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium text-gray-900 dark:text-gray-100">{shift.staffName}</p><p className="mt-1 text-sm text-gray-500">{displayDate(shift.date)} · {shift.startTime}–{shift.endTime}{shift.notes ? ` · ${shift.notes}` : ''}</p></div><button type="button" disabled={busy} onClick={() => { if (window.confirm('Remove this scheduled shift?')) runAction(() => apiDeleteStaffShift(shift.id), 'Shift removed.'); }} aria-label="Remove shift" className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:hover:bg-red-950/30"><X className="h-4 w-4" /></button></article>)}</div> : <EmptyState title="No shifts scheduled" message="Create a shift to add it to the schedule." />}
          </div>
        </div>}

        {tab === 'roles' && <div className="space-y-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200"><strong>Role-based access is enforced.</strong> Staff sign in with their account username and PIN; page access and API operations are checked against their role.</div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{roles.map(role => <article key={role.name} className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gym-700 dark:bg-gym-800"><h2 className="font-semibold text-gray-900 dark:text-gray-100">{role.name}</h2><p className="mt-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Enforced permissions</p><div className="mt-2 flex flex-wrap gap-2">{role.suggestedAccess.map(scope => <span key={scope} className="rounded-full bg-primary-50 px-2.5 py-1 text-xs text-primary-700 dark:bg-primary-950/70 dark:text-primary-200">{scope}</span>)}</div></article>)}</div>
        </div>}
      </>}

      {staffDialog && <div role="dialog" aria-modal="true" aria-labelledby="staff-dialog-title" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"><form onSubmit={saveStaff} className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-800">
        <div className="flex items-center justify-between"><h2 id="staff-dialog-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">{editingId ? 'Edit staff profile' : 'Add staff member'}</h2><button type="button" disabled={busy} onClick={() => setStaffDialog(false)} aria-label="Close staff form" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button></div>
        {editingId && !staffForm.hasLogin && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">This profile has no sign-in credentials yet. Set a username and 4-digit PIN to enable login.</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Full name<input required maxLength={120} value={staffForm.name} onChange={event => setStaffForm({ ...staffForm, name: event.target.value })} className={inputClass} /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Role<select required value={staffForm.role} onChange={event => setStaffForm({ ...staffForm, role: event.target.value })} className={inputClass}><option value="" disabled>Select role</option>{roles.map(role => <option key={role.name} value={role.name}>{role.name}</option>)}</select></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Login username<input required minLength={3} maxLength={30} pattern="[A-Za-z0-9._-]+" autoComplete="username" value={staffForm.loginUsername} onChange={event => setStaffForm({ ...staffForm, loginUsername: event.target.value })} className={inputClass} /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Login PIN
            <span className="relative mt-1.5 block">
              <input required={!editingId || !staffForm.hasLogin} type={showStaffPin ? 'text' : 'password'} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" value={staffForm.loginPin} onChange={event => setStaffForm({ ...staffForm, loginPin: event.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={editingId && staffForm.hasLogin ? 'Leave blank to keep current PIN' : 'Set a 4-digit PIN'} className={`${inputClass} pr-11`} />
              <button type="button" onClick={() => setShowStaffPin(visible => !visible)} aria-label={showStaffPin ? 'Hide login PIN' : 'Show login PIN'} aria-pressed={showStaffPin} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
                {showStaffPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>
          {staffForm.role === 'Trainer' && <p className="text-xs text-gray-500 dark:text-gray-400 sm:col-span-2">A trainer profile will be created and linked automatically.</p>}
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Phone{(!editingId || !staffForm.hasLogin || staffForm.loginPin) && <span className="ml-1 text-rose-500">*</span>}<input required={!editingId || !staffForm.hasLogin || Boolean(staffForm.loginPin)} type="tel" value={staffForm.phone} onChange={event => setStaffForm({ ...staffForm, phone: event.target.value })} className={inputClass} /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Email{(!editingId || !staffForm.hasLogin || staffForm.loginPin) && <span className="ml-1 text-rose-500">*</span>}<input required={!editingId || !staffForm.hasLogin || Boolean(staffForm.loginPin)} type="email" value={staffForm.email} onChange={event => setStaffForm({ ...staffForm, email: event.target.value })} className={inputClass} /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Joining date<input required type="date" value={staffForm.joiningDate} onChange={event => setStaffForm({ ...staffForm, joiningDate: event.target.value })} className={inputClass} /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Monthly salary (₹)<input type="number" min="0" step="0.01" value={staffForm.salary} onChange={event => setStaffForm({ ...staffForm, salary: event.target.value })} className={inputClass} /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Status<select value={staffForm.status} onChange={event => setStaffForm({ ...staffForm, status: event.target.value })} className={inputClass}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        </div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setStaffDialog(false)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300">Cancel</button><button type="submit" disabled={busy} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : editingId ? 'Save changes' : 'Add staff'}</button></div>
      </form></div>}

      {demoCredentialDialog && isOwnerAdmin && <div role="dialog" aria-modal="true" aria-labelledby="demo-credentials-title" className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-800">
          <div className="flex items-center justify-between gap-3"><h2 id="demo-credentials-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">Role demo accounts</h2><button type="button" onClick={() => { setDemoCredentialDialog(false); setDemoCredentials([]); }} aria-label="Close demo credentials" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button></div>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">These active sample accounts use role-based permissions. Save the generated PINs now; they are not stored in plain text and cannot be viewed again.</p>
          <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
            <table className="w-full text-left text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-900/60 dark:text-gray-400"><tr><th className="p-3">Role</th><th className="p-3">Username</th><th className="p-3">PIN</th></tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-700">{demoCredentials.map(account => <tr key={account.username}><td className="p-3 text-gray-700 dark:text-gray-200">{account.role}</td><td className="p-3 font-mono text-gray-700 dark:text-gray-200">{account.username}</td><td className="p-3 font-mono font-bold text-gray-900 dark:text-gray-100">{account.pin}</td></tr>)}</tbody></table>
          </div>
          <div className="mt-5 flex justify-end"><button type="button" onClick={() => { setDemoCredentialDialog(false); setDemoCredentials([]); }} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700">Done</button></div>
        </div>
      </div>}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'staff member'}?`}
        message={`Permanently delete ${deleteTarget?.name || 'this staff member'} (${deleteTarget?.role || 'staff'})? Their attendance, leave, shift, and payroll history will also be deleted.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteStaff}
      />
    </section>
  );
}

function EmptyState({ title, message }) {
  return <div className="p-10 text-center"><UsersRound className="mx-auto h-8 w-8 text-gray-400" /><p className="mt-3 font-medium text-gray-700 dark:text-gray-200">{title}</p><p className="mt-1 text-sm text-gray-500">{message}</p></div>;
}
