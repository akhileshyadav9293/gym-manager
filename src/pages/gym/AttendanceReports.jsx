import { useCallback, useEffect, useState } from 'react';
import { Activity, CalendarRange, Clock3, Download, Share2, TrendingUp, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiDownloadAttendanceCsv, apiGetAttendanceCsv, apiGetAttendanceReports } from '../../lib/api';
import { localDate } from '../../lib/dates';

const today = () => localDate();
const monthStart = () => `${today().slice(0, 7)}-01`;
const displayDate = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'Never';

function Metric({ label, value, icon: Icon, tone }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center justify-between"><p className="text-sm text-gray-500 dark:text-gray-400">{label}</p><span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span></div>
      <p className="mt-3 text-3xl font-bold text-gray-900 dark:text-gray-100">{value}</p>
    </div>
  );
}

function ReportCard({ title, children }) {
  return <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800"><h2 className="mb-4 font-semibold text-gray-900 dark:text-gray-100">{title}</h2>{children}</section>;
}

function downloadCsv(blob, filename) {
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

export default function AttendanceReports() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [inactiveDays, setInactiveDays] = useState(30);
  const [lowAttendanceThreshold, setLowAttendanceThreshold] = useState(2);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    try {
      setData(await apiGetAttendanceReports({
        from,
        to,
        inactiveDays,
        lowAttendanceThreshold,
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      }));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load attendance reports.');
    } finally {
      setLoading(false);
    }
  }, [from, inactiveDays, lowAttendanceThreshold, to]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      await apiDownloadAttendanceCsv({ from, to });
      setNotice('Attendance report CSV downloaded.');
    } catch (err) {
      setError(err.message || 'Could not export attendance report.');
    } finally {
      setExporting(false);
    }
  };

  const shareCsv = async () => {
    setSharing(true);
    setError('');
    setNotice('');
    try {
      const { blob, filename } = await apiGetAttendanceCsv({ from, to });
      if (typeof File === 'function'
        && typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function'
      ) {
        const file = new File([blob], filename, { type: 'text/csv;charset=utf-8' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'FitGM attendance report',
            text: `Attendance records from ${from} through ${to}.`,
          });
          setNotice('Attendance CSV shared.');
          return;
        }
      }
      downloadCsv(blob, filename);
      setNotice('File sharing is unavailable; the attendance CSV was downloaded instead.');
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'Could not share attendance report.');
    } finally {
      setSharing(false);
    }
  };

  const maxDailyVisits = Math.max(1, ...(data?.dailyVisits || []).map(day => day.visits));

  return (
    <section>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link to="/attendance" className="text-sm font-medium text-primary-600 hover:text-primary-700">← Daily attendance</Link>
          <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100">Attendance reports</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Analyze visit trends and member attendance from recorded check-ins.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={exporting || sharing} onClick={exportCsv} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"><Download className="h-4 w-4" />{exporting ? 'Exporting…' : 'Export CSV'}</button>
          <button type="button" disabled={exporting || sharing} onClick={shareCsv} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50">{sharing ? <Download className="h-4 w-4 animate-pulse" /> : <Share2 className="h-4 w-4" />}{sharing ? 'Preparing…' : 'Share CSV'}</button>
        </div>
      </div>

      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{error}</span>{!data && <button type="button" onClick={() => { setLoading(true); loadData(); }} className="font-semibold underline">Retry</button>}</div>}
      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:flex-row sm:items-center">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200"><CalendarRange className="h-4 w-4" />Date range</span>
        <label className="text-sm text-gray-600 dark:text-gray-300">From<input type="date" value={from} onChange={event => setFrom(event.target.value)} className="ml-2 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
        <label className="text-sm text-gray-600 dark:text-gray-300">To<input type="date" value={to} onChange={event => setTo(event.target.value)} className="ml-2 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
        <label className="text-sm text-gray-600 dark:text-gray-300">Low attendance at or below<input type="number" min="0" max="100" value={lowAttendanceThreshold} onChange={event => setLowAttendanceThreshold(Number(event.target.value))} className="ml-2 w-20 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
        <label className="text-sm text-gray-600 dark:text-gray-300">Recent inactivity days<input type="number" min="1" max="365" value={inactiveDays} onChange={event => setInactiveDays(Number(event.target.value))} className="ml-2 w-20 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
      </div>

      {loading && !data ? (
        <div aria-label="Loading attendance reports" className="animate-pulse">
          <div className="grid gap-4 sm:grid-cols-3">{[1, 2, 3].map(item => <div key={item} className="h-28 rounded-2xl bg-gray-100 dark:bg-gray-800" />)}</div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">{[1, 2, 3, 4].map(item => <div key={item} className="h-64 rounded-2xl bg-gray-100 dark:bg-gray-800" />)}</div>
        </div>
      ) : data ? (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-3">
            <Metric label="Total visits" value={data.totalVisits} icon={UsersRound} tone="bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" />
            <Metric label="Average visits per day" value={data.averageDailyVisits} icon={TrendingUp} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
            <Metric label="Peak hour" value={data.peakHours.length ? `${String(data.peakHours[0].hour).padStart(2, '0')}:00` : '—'} icon={Clock3} tone="bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300" />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ReportCard title="Daily visits">
              {data.dailyVisits.length ? <div className="max-h-80 space-y-3 overflow-y-auto">{data.dailyVisits.map(day => <div key={day.date} className="grid grid-cols-[90px_1fr_40px] items-center gap-3 text-sm"><span className="text-gray-500">{displayDate(day.date)}</span><div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700"><div className="h-full rounded-full bg-primary-600" style={{ width: `${Math.max(3, (day.visits / maxDailyVisits) * 100)}%` }} /></div><span className="text-right font-semibold text-gray-800 dark:text-gray-200">{day.visits}</span></div>)}</div> : <p className="py-10 text-center text-sm text-gray-500">No visits in this date range.</p>}
            </ReportCard>

            <ReportCard title="Most frequent visitors">
              {data.mostFrequentVisitors.length ? <div className="divide-y divide-gray-100 dark:divide-gray-700">{data.mostFrequentVisitors.map(member => <Link key={member.id} to={`/members/${member.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><span><span className="block font-medium text-gray-900 dark:text-gray-100">{member.name}</span><span className="text-xs text-gray-500">{member.memberCode}</span></span><span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700 dark:bg-primary-950/40 dark:text-primary-300">{member.visits} visits</span></Link>)}</div> : <p className="py-10 text-center text-sm text-gray-500">No visitors in this date range.</p>}
            </ReportCard>

            <ReportCard title={`Low attendance (≤ ${lowAttendanceThreshold} visits)`}>
              {data.lowAttendance.length ? <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700">{data.lowAttendance.map(member => <Link key={member.id} to={`/members/${member.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><span><span className="block font-medium text-gray-900 dark:text-gray-100">{member.name}</span><span className="text-xs text-gray-500">{member.memberCode}</span></span><span className="text-sm font-semibold text-amber-700 dark:text-amber-300">{member.visits} visits</span></Link>)}</div> : <p className="py-10 text-center text-sm text-gray-500">No low-attendance members found.</p>}
            </ReportCard>

            <ReportCard title={`Not visited in ${inactiveDays}+ days`}>
              {data.notVisitedRecently.length ? <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-700">{data.notVisitedRecently.map(member => <Link key={member.id} to={`/members/${member.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><span><span className="block font-medium text-gray-900 dark:text-gray-100">{member.name}</span><span className="text-xs text-gray-500">{member.memberCode}</span></span><span className="text-right text-xs text-gray-500">Last visit<br />{displayDate(member.lastVisitDate)}</span></Link>)}</div> : <p className="py-10 text-center text-sm text-gray-500">All active members have visited recently.</p>}
            </ReportCard>

            <ReportCard title="Peak attendance periods">
              {data.peakHours.length ? <div className="space-y-3">{data.peakHours.map(period => <div key={period.hour} className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-700/50"><span className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200"><Activity className="h-4 w-4 text-primary-600" />{String(period.hour).padStart(2, '0')}:00–{String((period.hour + 1) % 24).padStart(2, '0')}:00</span><span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{period.visits} visits</span></div>)}</div> : <p className="py-10 text-center text-sm text-gray-500">No peak hours to display.</p>}
            </ReportCard>
          </div>
          <p className="mt-4 text-xs text-gray-500">Reports use attendance records from {displayDate(data.from)} through {displayDate(data.to)}. Inactivity is evaluated against the selected end date.</p>
        </>
      ) : null}
    </section>
  );
}
