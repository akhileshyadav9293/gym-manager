import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  LogOut,
  QrCode,
  Search,
  UserCheck,
  UsersRound,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiCheckInMember,
  apiCheckOutMember,
  apiGetAttendanceStats,
  apiGetGymMembers,
  apiGetTodayAttendance,
  apiScanMemberQr,
} from '../../lib/api';
import { localDate } from '../../lib/dates';

const today = () => localDate();
const clockTime = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};
const durationLabel = record => {
  if (record.durationMinutes == null && record.status !== 'checked_in') return '—';
  const minutes = record.durationMinutes ?? Math.max(0, Math.floor((Date.now() - Date.parse(record.checkIn)) / 60_000));
  if (!Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
const badgeClasses = {
  checked_in: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  checked_out: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
};

function Skeleton() {
  return (
    <section aria-label="Loading attendance" className="animate-pulse">
      <div className="mb-6 flex justify-between">
        <div className="space-y-2"><div className="h-7 w-40 rounded bg-gray-200 dark:bg-gray-700" /><div className="h-4 w-72 rounded bg-gray-200 dark:bg-gray-700" /></div>
        <div className="h-10 w-40 rounded-xl bg-gray-200 dark:bg-gray-700" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map(item => <div key={item} className="h-28 rounded-2xl bg-gray-100 dark:bg-gray-800" />)}
      </div>
      <div className="mt-5 h-96 rounded-2xl bg-gray-100 dark:bg-gray-800" />
    </section>
  );
}

function StatCard({ label, value, icon: Icon, tone }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span>
      </div>
      <p className="mt-3 text-3xl font-bold text-gray-900 dark:text-gray-100">{value}</p>
    </div>
  );
}

function RecordAttendanceModal({ onClose, onCheckedIn }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [selectedMember, setSelectedMember] = useState(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (query.trim().length < 2) {
      return () => { active = false; };
    }

    const timer = window.setTimeout(async () => {
      try {
        const page = await apiGetGymMembers({
          page: 1,
          pageSize: 8,
          search: query.trim(),
          sortBy: 'name',
          sortOrder: 'asc',
        });
        if (active) {
          setResults(page.items);
          setError('');
        }
      } catch (err) {
        if (active) setError(err.message || 'Could not search members.');
      } finally {
        if (active) setSearching(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const confirmCheckIn = async () => {
    if (!selectedMember) return;
    setSaving(true);
    setError('');
    try {
      const result = await apiCheckInMember(selectedMember.id);
      onCheckedIn(result);
    } catch (err) {
      setError(err.message || 'Could not check in this member.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div role="dialog" aria-modal="true" aria-labelledby="record-attendance-title" className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-800 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="record-attendance-title" className="text-lg font-bold text-gray-900 dark:text-gray-100">Record attendance</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Search by name, mobile number, or member ID.</p>
          </div>
          <button type="button" aria-label="Close dialog" onClick={onClose} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-5 w-5" /></button>
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 dark:border-gray-600">
          <Search className="h-4 w-4 text-gray-400" />
          <input autoFocus value={query} onChange={event => {
            const value = event.target.value;
            setQuery(value);
            setSelectedMember(null);
            if (value.trim().length < 2) {
              setResults([]);
              setSearching(false);
            } else {
              setSearching(true);
            }
          }} placeholder="Search members..." className="w-full bg-transparent py-3 text-sm outline-none dark:text-gray-100" />
        </label>

        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

        {selectedMember ? (
          <div className="mt-4 rounded-xl border border-primary-200 bg-primary-50/60 p-4 dark:border-primary-800 dark:bg-primary-950/20">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-gray-900 dark:text-gray-100">{selectedMember.name}</p>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{selectedMember.memberCode} · {selectedMember.phone}</p>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{selectedMember.membershipPlanName || 'No plan assigned'} · <span className="capitalize">{selectedMember.status}</span></p>
              </div>
              <button type="button" onClick={() => setSelectedMember(null)} className="text-xs font-semibold text-primary-700 dark:text-primary-300">Change</button>
            </div>
            <p className="mt-3 text-xs text-gray-500">The server checks membership eligibility and records the check-in time.</p>
          </div>
        ) : (
          <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-gray-100 dark:border-gray-700">
            {searching ? <p className="p-5 text-center text-sm text-gray-500">Searching members…</p> : query.trim().length < 2 ? (
              <p className="p-5 text-center text-sm text-gray-500">Enter at least two characters to search.</p>
            ) : results.length ? results.map(member => (
              <button key={member.id} type="button" onClick={() => { setSelectedMember(member); setError(''); }} className="flex w-full items-center justify-between border-b border-gray-100 px-4 py-3 text-left last:border-0 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/50">
                <span><span className="block font-medium text-gray-900 dark:text-gray-100">{member.name}</span><span className="mt-0.5 block text-xs text-gray-500">{member.memberCode} · {member.phone}</span></span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${member.status === 'active' ? badgeClasses.checked_in : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'}`}>{member.status}</span>
              </button>
            )) : <p className="p-5 text-center text-sm text-gray-500">No matching members found.</p>}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">Cancel</button>
          <button type="button" disabled={!selectedMember || selectedMember.status !== 'active' || saving} onClick={confirmCheckIn} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">
            <Check className="h-4 w-4" />{saving ? 'Checking in…' : 'Confirm check-in'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Attendance() {
  const [date, setDate] = useState(today());
  const [stats, setStats] = useState(null);
  const [pageData, setPageData] = useState({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [busyAttendance, setBusyAttendance] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const scannerBusy = useRef(false);
  const loadDataRef = useRef(null);
  const refreshTodayRef = useRef(null);

  const loadData = useCallback(async () => {
    try {
      const params = {
        date,
        page,
        pageSize,
        search,
        sortBy: 'checkIn',
        sortOrder,
      };
      if (status) params.status = status;
      const [rows, statistics] = await Promise.all([
        apiGetTodayAttendance(params),
        apiGetAttendanceStats(date),
      ]);
      setPageData(rows);
      setStats(statistics);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }, [date, page, pageSize, search, sortOrder, status]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    refreshTodayRef.current = () => {
      if (date !== today() || page !== 1 || search || status) {
        setDate(today());
        setPage(1);
        setSearch('');
        setStatus('');
      } else {
        loadDataRef.current?.();
      }
    };
  }, [date, page, search, status]);

  useEffect(() => {
    if (!scannerOpen) return undefined;
    let active = true;
    let scanner;
    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;
        scanner = new Html5Qrcode('gym-attendance-qr-reader');
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          async qrToken => {
            if (!active || scannerBusy.current) return;
            scannerBusy.current = true;
            setScanMessage('');
            try {
              const result = await apiScanMemberQr(qrToken);
              const action = result.action === 'checked_out' ? 'checked out' : 'checked in';
              const name = result.member?.name || 'Member';
              setScanMessage(`${name} ${action} successfully.`);
              refreshTodayRef.current?.();
            } catch (err) {
              setScanMessage(err.message || 'Could not process this QR code.');
            } finally {
              window.setTimeout(() => { scannerBusy.current = false; }, 1200);
            }
          },
        );
      } catch (err) {
        if (active) {
          setError(`Camera could not start: ${err.message || 'Check camera permission and try again.'}`);
          setScannerOpen(false);
        }
      }
    };
    startScanner();
    return () => {
      active = false;
      if (scanner?.isScanning) {
        scanner.stop().then(() => scanner.clear()).catch(err => console.error('Could not stop QR scanner:', err));
      }
    };
  }, [scannerOpen]);

  const checkOutMember = async record => {
    setBusyAttendance(record.id);
    setError('');
    setNotice('');
    try {
      const result = await apiCheckOutMember(record.id);
      setNotice(`${record.memberName} checked out. Visit duration: ${durationLabel(result.attendance)}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not check out this member.');
    } finally {
      setBusyAttendance('');
    }
  };

  const confirmCheckIn = async result => {
    const name = result.member?.name || 'Member';
    setNotice(`${name} checked in at ${clockTime(result.attendance.checkIn)}.`);
    setModalOpen(false);
    const alreadyShowingToday = date === today() && page === 1;
    setDate(today());
    setPage(1);
    setSearch('');
    setStatus('');
    if (alreadyShowingToday && !search && !status) await loadData();
  };

  const totalPages = pageData.totalPages || 0;
  const startRow = pageData.total ? (page - 1) * pageSize + 1 : 0;
  const endRow = Math.min(page * pageSize, pageData.total);

  if (loading && !stats) return <Skeleton />;

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary-600 dark:text-primary-400">Gym management</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">Attendance</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Track member check-ins, check-outs and daily gym visits.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setNotice(''); setModalOpen(true); }} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
            <CalendarCheck className="h-4 w-4" />Record attendance
          </button>
          <button type="button" onClick={() => { setError(''); setScanMessage(''); setScannerOpen(value => !value); }} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700">
            <QrCode className="h-4 w-4" />{scannerOpen ? 'Close scanner' : 'Scan QR'}
          </button>
          <Link to="/attendance/history" className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700">
            <History className="h-4 w-4" />History
          </Link>
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      {scannerOpen && (
        <div className="mb-5 max-w-md rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-gray-800 dark:text-gray-100"><QrCode className="h-4 w-4 text-primary-600" />Scan member QR code</div>
            <button type="button" onClick={() => setScannerOpen(false)} aria-label="Close QR scanner" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button>
          </div>
          <div id="gym-attendance-qr-reader" className="overflow-hidden rounded-xl" />
          {scanMessage && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{scanMessage}</p>}
          <p className="mt-3 text-xs text-gray-500">Scanning an active visit checks the member out; otherwise it attempts a membership-validated check-in.</p>
        </div>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's check-ins" value={stats?.todaysCheckIns ?? '—'} icon={CalendarCheck} tone="bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" />
        <StatCard label="Currently inside gym" value={stats?.currentlyInside ?? '—'} icon={UserCheck} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
        <StatCard label="Members not checked in" value={stats?.membersNotCheckedIn ?? '—'} icon={UsersRound} tone="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" />
        <StatCard label="Visits this month" value={stats?.totalVisitsThisMonth ?? '—'} icon={CalendarClock} tone="bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300" />
      </div>

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <label className="text-sm font-medium text-gray-600 dark:text-gray-300">
            Attendance date
            <input type="date" value={date} onChange={event => { setDate(event.target.value); setPage(1); }} className="ml-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" />
          </label>
          <label className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-gray-200 px-3 dark:border-gray-600">
            <Search className="h-4 w-4 text-gray-400" />
            <input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, mobile, member ID" className="w-full bg-transparent py-2 text-sm outline-none dark:text-gray-100" />
          </label>
          <select aria-label="Filter by attendance status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100">
            <option value="">All statuses</option>
            <option value="checked_in">Checked in</option>
            <option value="checked_out">Checked out</option>
          </select>
          <button type="button" onClick={() => setSortOrder(value => value === 'desc' ? 'asc' : 'desc')} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700">
            <ArrowDownUp className="h-4 w-4" />{sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}
          </button>
        </div>
        <Link to="/attendance/reports" className="text-sm font-semibold text-primary-600 hover:text-primary-700">Attendance reports</Link>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-700/50 dark:text-gray-400">
              <tr>
                <th className="px-4 py-3 font-medium">Member ID</th>
                <th className="px-4 py-3 font-medium">Member name</th>
                <th className="px-4 py-3 font-medium">Mobile number</th>
                <th className="px-4 py-3 font-medium">Check-in time</th>
                <th className="px-4 py-3 font-medium">Check-out time</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                [1, 2, 3, 4].map(row => <tr key={row}><td colSpan="8" className="px-4 py-6"><div className="h-4 animate-pulse rounded bg-gray-100 dark:bg-gray-700" /></td></tr>)
              ) : pageData.items.length ? pageData.items.map(record => (
                <tr key={record.id} className="text-gray-700 dark:text-gray-200">
                  <td className="px-4 py-3 font-mono text-xs">{record.memberCode}</td>
                  <td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-100">{record.memberName}</td>
                  <td className="px-4 py-3">{record.memberPhone || '—'}</td>
                  <td className="px-4 py-3">{clockTime(record.checkIn)}</td>
                  <td className="px-4 py-3">{clockTime(record.checkOut)}</td>
                  <td className="px-4 py-3">{durationLabel(record)}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${badgeClasses[record.status] || badgeClasses.checked_out}`}>{record.status.replace('_', ' ')}</span></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Link to={`/members/${record.memberId}`} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700">View</Link>
                      {record.status === 'checked_in' && <button type="button" disabled={busyAttendance === record.id} onClick={() => checkOutMember(record)} className="inline-flex items-center gap-1 rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><LogOut className="h-3.5 w-3.5" />{busyAttendance === record.id ? 'Saving…' : 'Check out'}</button>}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan="8" className="px-4 py-16 text-center">
                  <Clock3 className="mx-auto mb-2 h-7 w-7 text-gray-300" />
                  <p className="font-medium text-gray-700 dark:text-gray-200">No attendance for this date</p>
                  <p className="mt-1 text-sm text-gray-500">Check-ins will appear here after they are recorded.</p>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 text-sm text-gray-500 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
          <span>Showing {startRow}–{endRow} of {pageData.total} visits</span>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2">Rows
              <select aria-label="Rows per page" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }} className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100">
                {[10, 25, 50].map(size => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border border-gray-200 p-1.5 disabled:opacity-40 dark:border-gray-600"><ChevronLeft className="h-4 w-4" /></button>
            <span>Page {pageData.total ? page : 0} of {totalPages}</span>
            <button type="button" aria-label="Next page" disabled={!totalPages || page >= totalPages} onClick={() => setPage(value => value + 1)} className="rounded-lg border border-gray-200 p-1.5 disabled:opacity-40 dark:border-gray-600"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>

      {modalOpen && <RecordAttendanceModal onClose={() => setModalOpen(false)} onCheckedIn={confirmCheckIn} />}
    </section>
  );
}
