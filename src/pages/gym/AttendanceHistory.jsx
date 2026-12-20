import { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, CalendarRange, ChevronLeft, ChevronRight, Download, FileClock, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiDownloadAttendanceCsv, apiGetAttendanceHistory } from '../../lib/api';
import { localDate } from '../../lib/dates';

const today = () => localDate();
const monthStart = () => `${today().slice(0, 7)}-01`;
const displayDate = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—';
const displayTime = value => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
const duration = record => {
  if (record.durationMinutes == null) return record.status === 'checked_in' ? 'In progress' : '—';
  return record.durationMinutes < 60
    ? `${record.durationMinutes} min`
    : `${Math.floor(record.durationMinutes / 60)}h ${record.durationMinutes % 60}m`;
};

function getWeekRange() {
  const end = new Date();
  const start = new Date(end);
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysSinceMonday);
  return { from: localDate(start), to: localDate(end) };
}

export default function AttendanceHistory() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 25, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    try {
      const params = {
        from,
        to,
        page,
        pageSize,
        search,
        sortBy: 'checkIn',
        sortOrder,
      };
      if (status) params.status = status;
      if (method) params.method = method;
      setData(await apiGetAttendanceHistory(params));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load attendance history.');
    } finally {
      setLoading(false);
    }
  }, [from, method, page, pageSize, search, sortOrder, status, to]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const setRange = preset => {
    if (preset === 'day') {
      setFrom(today());
      setTo(today());
    } else if (preset === 'week') {
      const range = getWeekRange();
      setFrom(range.from);
      setTo(range.to);
    } else {
      setFrom(monthStart());
      setTo(today());
    }
    setPage(1);
  };

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const params = { from, to, search, sortBy: 'checkIn', sortOrder };
      if (status) params.status = status;
      if (method) params.method = method;
      await apiDownloadAttendanceCsv(params);
      setNotice('Attendance CSV downloaded.');
    } catch (err) {
      setError(err.message || 'Could not export attendance history.');
    } finally {
      setExporting(false);
    }
  };

  const firstRow = data.total ? (page - 1) * pageSize + 1 : 0;
  const lastRow = Math.min(page * pageSize, data.total);

  return (
    <section>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link to="/attendance" className="text-sm font-medium text-primary-600 hover:text-primary-700">← Daily attendance</Link>
          <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100">Attendance history</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Review visits by date, member, check-in method, and status.</p>
        </div>
        <button type="button" disabled={exporting} onClick={exportCsv} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
          <Download className="h-4 w-4" />{exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      <div className="mb-4 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 inline-flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200"><CalendarRange className="h-4 w-4" />Period</span>
          {[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([value, label]) => (
            <button type="button" key={value} onClick={() => setRange(value)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:border-primary-300 hover:text-primary-700 dark:border-gray-600 dark:text-gray-300">
              {label}
            </button>
          ))}
          <span className="text-xs text-gray-400">or choose a custom date range</span>
        </div>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="text-sm text-gray-600 dark:text-gray-300">From<input type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} className="ml-2 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
          <label className="text-sm text-gray-600 dark:text-gray-300">To<input type="date" value={to} onChange={event => { setTo(event.target.value); setPage(1); }} className="ml-2 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
          <label className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-gray-200 px-3 dark:border-gray-600"><Search className="h-4 w-4 text-gray-400" /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, phone, member ID" className="w-full bg-transparent py-2 text-sm outline-none dark:text-gray-100" /></label>
          <select aria-label="Filter by status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"><option value="">All statuses</option><option value="checked_in">Checked in</option><option value="checked_out">Checked out</option></select>
          <select aria-label="Filter by method" value={method} onChange={event => { setMethod(event.target.value); setPage(1); }} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"><option value="">All methods</option><option value="manual">Manual</option><option value="qr">QR code</option></select>
          <button type="button" onClick={() => setSortOrder(value => value === 'desc' ? 'asc' : 'desc')} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 dark:border-gray-600 dark:text-gray-300"><ArrowDownUp className="h-4 w-4" />{sortOrder === 'desc' ? 'Newest' : 'Oldest'}</button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-700/50 dark:text-gray-400">
              <tr><th className="px-4 py-3 font-medium">Member ID</th><th className="px-4 py-3 font-medium">Member name</th><th className="px-4 py-3 font-medium">Mobile</th><th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Check-in</th><th className="px-4 py-3 font-medium">Check-out</th><th className="px-4 py-3 font-medium">Duration</th><th className="px-4 py-3 font-medium">Method</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Member</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? [1, 2, 3, 4].map(row => <tr key={row}><td colSpan="10" className="px-4 py-6"><div className="h-4 animate-pulse rounded bg-gray-100 dark:bg-gray-700" /></td></tr>) : data.items.length ? data.items.map(record => (
                <tr key={record.id} className="text-gray-700 dark:text-gray-200">
                  <td className="px-4 py-3 font-mono text-xs">{record.memberCode}</td><td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-100">{record.memberName}</td><td className="px-4 py-3">{record.memberPhone || '—'}</td><td className="px-4 py-3">{displayDate(record.date)}</td><td className="px-4 py-3">{displayTime(record.checkIn)}</td><td className="px-4 py-3">{displayTime(record.checkOut)}</td><td className="px-4 py-3">{duration(record)}</td><td className="px-4 py-3 capitalize">{record.attendanceMethod === 'qr' ? 'QR code' : 'Manual'}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${record.status === 'checked_in' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200'}`}>{record.status.replace('_', ' ')}</span></td><td className="px-4 py-3"><Link to={`/members/${record.memberId}`} className="font-semibold text-primary-600 hover:text-primary-700">View</Link></td>
                </tr>
              )) : <tr><td colSpan="10" className="px-4 py-16 text-center"><FileClock className="mx-auto mb-2 h-7 w-7 text-gray-300" /><p className="font-medium text-gray-700 dark:text-gray-200">No attendance records found</p><p className="mt-1 text-sm text-gray-500">Try another date range or clear your filters.</p></td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 text-sm text-gray-500 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
          <span>Showing {firstRow}–{lastRow} of {data.total} visits</span>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2">Rows<select aria-label="Rows per page" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }} className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100">{[10, 25, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
            <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border border-gray-200 p-1.5 disabled:opacity-40 dark:border-gray-600"><ChevronLeft className="h-4 w-4" /></button><span>Page {data.total ? page : 0} of {data.totalPages}</span><button type="button" aria-label="Next page" disabled={!data.totalPages || page >= data.totalPages} onClick={() => setPage(value => value + 1)} className="rounded-lg border border-gray-200 p-1.5 disabled:opacity-40 dark:border-gray-600"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
