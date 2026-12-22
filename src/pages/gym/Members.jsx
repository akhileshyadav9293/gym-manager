import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Pencil,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiArchiveGymMember,
  apiChangeGymMemberStatus,
  apiGetGymMemberStats,
  apiGetGymMembers,
  apiGetGymResource,
} from '../../lib/api';

const moneyDate = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—';
const statusClass = {
  active: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  expired: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  suspended: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  pending: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
};

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(content, filename) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function StatCard({ label, value, tint, loading }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl ${tint}`}><UserRound className="h-5 w-5" /></div>
      <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
      {loading ? <div className="mt-2 h-8 w-16 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-700" /> : <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{value}</p>}
    </div>
  );
}

export default function Members() {
  const canManageMembers = localStorage.getItem('app_role') !== 'Trainer';
  const [members, setMembers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [stats, setStats] = useState({ totalMembers: 0, activeMembers: 0, expiredMembers: 0, suspendedMembers: 0 });
  const [filters, setFilters] = useState({
    search: '',
    status: 'all',
    membershipPlanId: '',
    joiningFrom: '',
    joiningTo: '',
    expiryFrom: '',
    expiryTo: '',
    sortBy: 'joiningDate',
    sortOrder: 'desc',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyMember, setBusyMember] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const requestId = useRef(0);

  const loadData = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError('');
    const params = { ...filters, page: String(page), pageSize: String(pageSize) };
    Object.keys(params).forEach(key => { if (!params[key] || params[key] === 'all') delete params[key]; });
    try {
      const [result, summary, planRows] = await Promise.all([
        apiGetGymMembers(params),
        apiGetGymMemberStats(),
        apiGetGymResource('plans'),
      ]);
      if (currentRequest !== requestId.current) return;
      setMembers(result.items);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setStats(summary);
      setPlans(planRows);
    } catch (err) {
      if (currentRequest === requestId.current) setError(err.message || 'Could not load members.');
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [filters, page, pageSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadData(), filters.search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadData, filters.search]);

  const changeFilter = (key, value) => {
    setPage(1);
    setExportError('');
    setExportNotice('');
    setFilters(current => ({ ...current, [key]: value }));
  };

  const updateStatus = async member => {
    const nextStatus = member.status === 'active' ? 'suspended' : 'active';
    setBusyMember(member.id);
    setError('');
    try {
      await apiChangeGymMemberStatus(member.id, nextStatus);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update membership status.');
    } finally {
      setBusyMember('');
    }
  };

  const archiveMember = async member => {
    if (!window.confirm(`Archive ${member.name}? Their membership and payment history will be retained.`)) return;
    setBusyMember(member.id);
    setError('');
    try {
      await apiArchiveGymMember(member.id);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not archive member.');
    } finally {
      setBusyMember('');
    }
  };

  const planNames = new Map(plans.map(plan => [plan.id, plan.name]));

  const getAllFilteredMembers = async () => {
    const params = { ...filters, page: '1', pageSize: '100' };
    Object.keys(params).forEach(key => { if (!params[key] || params[key] === 'all') delete params[key]; });
    const firstPage = await apiGetGymMembers(params);
    if (!Array.isArray(firstPage.items) || !Number.isInteger(firstPage.totalPages) || firstPage.totalPages < 0) {
      throw new Error('The members service returned an invalid export response.');
    }

    const allMembers = [...firstPage.items];
    for (let requestedPage = 2; requestedPage <= firstPage.totalPages; requestedPage += 1) {
      const result = await apiGetGymMembers({ ...params, page: String(requestedPage) });
      if (!Array.isArray(result.items)) {
        throw new Error('The members service returned an invalid export response.');
      }
      allMembers.push(...result.items);
    }
    return allMembers;
  };

  const buildMembersCsv = allMembers => {
    const rows = [
      ['Member ID', 'Member Name', 'Mobile Number', 'Email', 'Membership Plan', 'Joining Date', 'Expiry Date', 'Status'],
      ...allMembers.map(member => [
        member.memberCode,
        member.name,
        member.phone,
        member.email,
        member.membershipPlanName || planNames.get(member.membershipPlanId) || '',
        member.joiningDate || member.createdAt?.slice(0, 10) || '',
        member.endDate,
        member.status,
      ]),
    ];
    const content = `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`;
    return {
      content,
      filename: `fitgm-members-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  };

  const exportCsv = async () => {
    setExporting(true);
    setExportError('');
    setExportNotice('');
    try {
      const allMembers = await getAllFilteredMembers();
      if (!allMembers.length) {
        setExportNotice('No members match the current filters.');
        return;
      }
      const csv = buildMembersCsv(allMembers);
      downloadCsv(csv.content, csv.filename);
      setExportNotice(`Downloaded ${allMembers.length} filtered member${allMembers.length === 1 ? '' : 's'} as CSV.`);
    } catch (exportFailure) {
      setExportError(exportFailure.message || 'Could not export members.');
    } finally {
      setExporting(false);
    }
  };

  const shareCsv = async () => {
    setSharing(true);
    setExportError('');
    setExportNotice('');
    try {
      const allMembers = await getAllFilteredMembers();
      if (!allMembers.length) {
        setExportNotice('No members match the current filters.');
        return;
      }
      const csv = buildMembersCsv(allMembers);
      if (typeof File === 'function'
        && typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function'
      ) {
        const file = new File([csv.content], csv.filename, { type: 'text/csv;charset=utf-8' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'FitGM members',
            text: `Member list with ${allMembers.length} filtered record${allMembers.length === 1 ? '' : 's'}.`,
          });
          setExportNotice('Members CSV shared.');
          return;
        }
      }
      downloadCsv(csv.content, csv.filename);
      setExportNotice('File sharing is unavailable; the filtered CSV was downloaded instead.');
    } catch (shareFailure) {
      if (shareFailure.name !== 'AbortError') {
        setExportError(shareFailure.message || 'Could not share members CSV.');
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary-600 dark:text-primary-400">Gym management</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">Members</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Manage gym members, memberships and member activities.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportCsv} disabled={loading || !total || exporting || sharing} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700">
            <Download className="h-4 w-4" />{exporting ? 'Downloading…' : 'Download CSV'}
          </button>
          <button type="button" onClick={shareCsv} disabled={loading || !total || exporting || sharing} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">
            <Share2 className="h-4 w-4" />{sharing ? 'Preparing…' : 'Share CSV'}
          </button>
          {canManageMembers && <Link to="/members/new" className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
            <Plus className="h-4 w-4" /> Add member
          </Link>}
        </div>
      </div>

      {exportError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{exportError}</p>}
      {exportNotice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{exportNotice}</p>}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total members" value={stats.totalMembers} loading={loading && !stats.totalMembers} tint="bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" />
        <StatCard label="Active members" value={stats.activeMembers} loading={loading && !stats.totalMembers} tint="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
        <StatCard label="Expired members" value={stats.expiredMembers} loading={loading && !stats.totalMembers} tint="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" />
        <StatCard label="Suspended members" value={stats.suspendedMembers} loading={loading && !stats.totalMembers} tint="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" />
      </div>

      <div className="mb-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 dark:border-gray-600">
            <Search className="h-4 w-4 shrink-0 text-gray-400" />
            <input value={filters.search} onChange={event => changeFilter('search', event.target.value)} placeholder="Search name, mobile or member ID" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none dark:text-gray-100" />
          </label>
          <select aria-label="Membership status" value={filters.status} onChange={event => changeFilter('status', event.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100">
            <option value="all">All statuses</option><option value="active">Active</option><option value="expired">Expired</option><option value="suspended">Suspended</option><option value="pending">Pending</option>
          </select>
          <select aria-label="Membership plan" value={filters.membershipPlanId} onChange={event => changeFilter('membershipPlanId', event.target.value)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100">
            <option value="">All membership plans</option>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 dark:border-gray-600">
            <ArrowDownUp className="h-4 w-4 shrink-0 text-gray-400" />
            <select aria-label="Sort members" value={`${filters.sortBy}:${filters.sortOrder}`} onChange={event => {
              const [sortBy, sortOrder] = event.target.value.split(':');
              setPage(1);
              setExportError('');
              setExportNotice('');
              setFilters(current => ({ ...current, sortBy, sortOrder }));
            }} className="w-full bg-transparent py-2.5 text-sm outline-none dark:text-gray-100">
              <option value="joiningDate:desc">Newest joining date</option><option value="joiningDate:asc">Oldest joining date</option><option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option>
            </select>
          </label>
        </div>
        <details className="mt-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium text-gray-600 dark:text-gray-300"><CalendarDays className="h-4 w-4 text-primary-600" /> Date filters</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-medium text-gray-500">Joining from<input type="date" value={filters.joiningFrom} onChange={event => changeFilter('joiningFrom', event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
            <label className="text-xs font-medium text-gray-500">Joining to<input type="date" value={filters.joiningTo} onChange={event => changeFilter('joiningTo', event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
            <label className="text-xs font-medium text-gray-500">Expiry from<input type="date" value={filters.expiryFrom} onChange={event => changeFilter('expiryFrom', event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
            <label className="text-xs font-medium text-gray-500">Expiry to<input type="date" value={filters.expiryTo} onChange={event => changeFilter('expiryTo', event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
          </div>
        </details>
      </div>

      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{error}</span><button onClick={() => loadData()} className="font-semibold underline">Try again</button></div>}

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] text-left">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800/80 dark:text-gray-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Member ID</th><th className="px-4 py-3 font-semibold">Member name</th><th className="px-4 py-3 font-semibold">Mobile number</th><th className="px-4 py-3 font-semibold">Email</th><th className="px-4 py-3 font-semibold">Membership plan</th><th className="px-4 py-3 font-semibold">Joining date</th><th className="px-4 py-3 font-semibold">Expiry date</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index}><td colSpan="9" className="px-4 py-4"><div className="h-7 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-700" /></td></tr>) :
                members.length === 0 ? <tr><td colSpan="9" className="px-5 py-14 text-center"><div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 text-gray-400 dark:bg-gray-700"><UserRound className="h-6 w-6" /></div><p className="font-semibold text-gray-800 dark:text-gray-100">{filters.search || filters.status !== 'all' || filters.membershipPlanId ? 'No matching members' : 'No members yet'}</p><p className="mt-1 text-sm text-gray-500">{filters.search || filters.status !== 'all' || filters.membershipPlanId ? 'Try adjusting your search or filters.' : canManageMembers ? 'Add your first member to get started.' : 'Assigned members will appear here.'}</p>{canManageMembers && !filters.search && filters.status === 'all' && !filters.membershipPlanId && <Link to="/members/new" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />Add member</Link>}</td></tr> :
                  members.map(member => (
                    <tr key={member.id} className="text-sm text-gray-700 dark:text-gray-200">
                      <td className="whitespace-nowrap px-4 py-4 font-mono text-xs font-semibold text-primary-700 dark:text-primary-300">{member.memberCode}</td>
                      <td className="whitespace-nowrap px-4 py-4"><div className="flex items-center gap-2.5">{member.profilePhoto ? <img src={member.profilePhoto} alt="" className="h-9 w-9 rounded-xl object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"><UserRound className="h-4 w-4" /></span>}<span className="font-semibold">{member.name}</span></div></td>
                      <td className="whitespace-nowrap px-4 py-4">{member.phone}</td><td className="whitespace-nowrap px-4 py-4">{member.email || '—'}</td><td className="whitespace-nowrap px-4 py-4">{member.membershipPlanName || planNames.get(member.membershipPlanId) || '—'}</td><td className="whitespace-nowrap px-4 py-4">{moneyDate(member.joiningDate || member.createdAt?.slice(0, 10))}</td><td className="whitespace-nowrap px-4 py-4">{moneyDate(member.endDate)}</td>
                      <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusClass[member.status] || statusClass.pending}`}>{member.status}</span></td>
                      <td className="whitespace-nowrap px-4 py-4 text-right">
                        <div className="flex justify-end gap-1">
                          <Link to={`/members/${member.id}`} aria-label={`View ${member.name}`} title="View details" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><Eye className="h-4 w-4" /></Link>
                          {canManageMembers && <Link to={`/members/${member.id}/edit`} aria-label={`Edit ${member.name}`} title="Edit member" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><Pencil className="h-4 w-4" /></Link>}
                          {canManageMembers && <Link to={`/members/${member.id}/renew`} aria-label={`Renew ${member.name}`} title="Renew membership" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><CalendarDays className="h-4 w-4" /></Link>}
                          {canManageMembers && member.status !== 'expired' && <button disabled={busyMember === member.id} onClick={() => updateStatus(member)} aria-label={`${member.status === 'active' ? 'Suspend' : 'Activate'} ${member.name}`} title={member.status === 'active' ? 'Suspend member' : 'Activate member'} className="rounded-lg p-2 text-gray-500 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50 dark:hover:bg-gray-700">{member.status === 'active' ? <ShieldOff className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}</button>}
                          <button disabled={busyMember === member.id} onClick={() => archiveMember(member)} aria-label={`Archive ${member.name}`} title="Archive member" className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-gray-700"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 text-sm dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-gray-500 dark:text-gray-400">Showing {total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} of {total} members</p>
          <div className="flex items-center gap-2">
            <label className="text-xs text-gray-500">Rows<select value={pageSize} onChange={event => { setPage(1); setPageSize(Number(event.target.value)); }} className="ml-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"><option value="10">10</option><option value="25">25</option><option value="50">50</option></select></label>
            <button disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} aria-label="Previous page" className="rounded-lg border border-gray-200 p-2 text-gray-600 disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"><ChevronLeft className="h-4 w-4" /></button>
            <span className="min-w-16 text-center text-xs text-gray-500">Page {totalPages ? page : 0} of {totalPages}</span>
            <button disabled={page >= totalPages || loading} onClick={() => setPage(current => current + 1)} aria-label="Next page" className="rounded-lg border border-gray-200 p-2 text-gray-600 disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
