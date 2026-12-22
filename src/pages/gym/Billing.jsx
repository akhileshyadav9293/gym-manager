import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileText, MessageSquare, RefreshCw, Search, Wallet, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import SmsSettingsModal from '../../components/SmsSettingsModal';
import { apiGetMembershipBillingDues, apiGetSmsConfig, apiSendDirectSms } from '../../lib/api';

const phoneDigits = phone => String(phone || '').replace(/\D/g, '');
const hasValidMobile = phone => /^[6-9]\d{9}$/.test(phoneDigits(phone).slice(-10));

function daysUntil(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').slice(0, 10));
  if (!match) return null;
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((target - today) / 86400000);
}

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function makeBillMessage(member, currency) {
  const amount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(member.balance);
  const plans = member.planNames.length > 1
    ? `${member.planNames[0]} + ${member.planNames.length - 1} more`
    : member.planNames[0] || 'membership';
  return `FitGM bill: ${member.memberName}, ID ${member.memberCode}. Balance ${currency} ${amount} for ${plans}. Contact the gym to pay.`;
}

export default function Billing() {
  const [dues, setDues] = useState(null);
  const [currency, setCurrency] = useState('INR');
  const [smsConfig, setSmsConfig] = useState(null);
  const [smsConfigError, setSmsConfigError] = useState('');
  const [loadingError, setLoadingError] = useState('');
  const [search, setSearch] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [expiryFilter, setExpiryFilter] = useState('all');
  const [smsFilter, setSmsFilter] = useState('all');
  const [confirmation, setConfirmation] = useState(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ sent: 0, failed: 0, total: 0 });
  const [deliveryStatus, setDeliveryStatus] = useState({});
  const [deliveryError, setDeliveryError] = useState('');
  const [smsSettingsOpen, setSmsSettingsOpen] = useState(false);

  const loadDues = useCallback(async () => {
    try {
      const response = await apiGetMembershipBillingDues();
      if (!response || !Array.isArray(response.items)) throw new Error('The billing service returned an invalid response.');
      setDues(response.items);
      setCurrency(/^[A-Z]{3}$/.test(response.currency || '') ? response.currency : 'INR');
    } catch (error) {
      setDues([]);
      setLoadingError(error.message || 'Could not load membership bills.');
    }
  }, []);

  const loadSmsConfig = useCallback(async () => {
    try {
      setSmsConfig(await apiGetSmsConfig());
    } catch (error) {
      setSmsConfig(null);
      setSmsConfigError(error.message || 'Could not check SMS gateway configuration.');
    }
  }, []);

  useEffect(() => {
    loadDues();
    loadSmsConfig();
  }, [loadDues, loadSmsConfig]);

  const members = useMemo(() => {
    const grouped = new Map();
    for (const due of dues || []) {
      let member = grouped.get(due.memberId);
      if (!member) {
        member = {
          memberId: due.memberId,
          memberCode: due.memberCode,
          memberName: due.memberName,
          phone: due.memberPhone,
          billedAmount: 0,
          paidAmount: 0,
          balance: 0,
          planNames: [],
          endDates: [],
          subscriptionIds: [],
        };
        grouped.set(due.memberId, member);
      }
      member.billedAmount += Number(due.billedAmount || 0);
      member.paidAmount += Number(due.paidAmount || 0);
      member.balance += Number(due.balance || 0);
      if (due.membershipPlanName && !member.planNames.includes(due.membershipPlanName)) member.planNames.push(due.membershipPlanName);
      if (due.endDate) member.endDates.push(due.endDate);
      member.subscriptionIds.push(due.id);
    }
    return [...grouped.values()].map(member => ({
      ...member,
      billedAmount: Math.round(member.billedAmount * 100) / 100,
      paidAmount: Math.round(member.paidAmount * 100) / 100,
      balance: Math.round(member.balance * 100) / 100,
      endDate: member.endDates.sort()[0] || '',
    })).sort((left, right) => left.memberName.localeCompare(right.memberName));
  }, [dues]);

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return members.filter(member => {
      const matchesSearch = !query || [
        member.memberName,
        member.memberCode,
        member.phone,
        ...member.planNames,
      ].some(value => String(value || '').toLocaleLowerCase().includes(query));
      const matchesPlan = planFilter === 'all' || member.planNames.includes(planFilter);
      const matchesPayment = paymentFilter === 'all'
        || (paymentFilter === 'unpaid' && member.paidAmount <= 0)
        || (paymentFilter === 'partial' && member.paidAmount > 0);
      const remainingDays = daysUntil(member.endDate);
      const matchesExpiry = expiryFilter === 'all'
        || (expiryFilter === 'expired' && remainingDays !== null && remainingDays < 0)
        || (expiryFilter === 'next_7' && remainingDays !== null && remainingDays >= 0 && remainingDays <= 7)
        || (expiryFilter === 'next_30' && remainingDays !== null && remainingDays >= 0 && remainingDays <= 30)
        || (expiryFilter === 'no_date' && remainingDays === null);
      const memberSmsState = deliveryStatus[member.memberId]?.state || 'not_sent';
      const matchesSms = smsFilter === 'all' || memberSmsState === smsFilter;
      return matchesSearch && matchesPlan && matchesPayment && matchesExpiry && matchesSms;
    });
  }, [members, search, planFilter, paymentFilter, expiryFilter, smsFilter, deliveryStatus]);

  const totalOutstanding = members.reduce((sum, member) => sum + member.balance, 0);
  const smsEligible = members.filter(member => hasValidMobile(member.phone));
  const availablePlans = [...new Set(members.flatMap(member => member.planNames))].sort((a, b) => a.localeCompare(b));
  const formatMoney = amount => new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(amount || 0));
  const formatDate = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : '—';

  const startConfirmation = (selectedMembers, bulk) => {
    if (!selectedMembers.length) return;
    setDeliveryError('');
    setConfirmation({ members: selectedMembers, bulk });
    setProgress({ sent: 0, failed: 0, total: selectedMembers.length });
  };

  const sendBills = async () => {
    if (!confirmation || !smsConfig?.hasKey || smsConfig.credentialValid === false) return;
    setSending(true);
    setDeliveryError('');
    const batch = confirmation.members;
    let sent = 0;
    let failed = 0;
    let credentialRejected = false;
    for (const member of batch) {
      setDeliveryStatus(current => ({ ...current, [member.memberId]: { state: 'sending', message: '' } }));
      try {
        await apiSendDirectSms(member.phone, makeBillMessage(member, currency));
        sent += 1;
        setDeliveryStatus(current => ({ ...current, [member.memberId]: { state: 'sent', message: '' } }));
      } catch (error) {
        failed += 1;
        setDeliveryStatus(current => ({ ...current, [member.memberId]: { state: 'failed', message: error.message || 'SMS delivery failed' } }));
        if (error.code === 'FAST2SMS_INVALID_KEY') {
          credentialRejected = true;
          setSmsConfig(current => current ? {
            ...current,
            credentialValid: false,
            validationMessage: error.message,
          } : current);
        }
      }
      setProgress({ sent, failed, total: batch.length });
      if (credentialRejected) break;
    }
    setDeliveryError(credentialRejected
      ? `${sent} bill${sent === 1 ? '' : 's'} sent; Fast2SMS rejected the API key. Remaining bills were not attempted. Replace the key before retrying.`
      : failed
        ? `${sent} bill${sent === 1 ? '' : 's'} sent; ${failed} failed. Failed sends are marked in the list and can be retried individually.`
      : `${sent} bill${sent === 1 ? '' : 's'} sent successfully.`);
    setConfirmation(null);
    setSending(false);
  };

  const buildCsv = () => {
    const rows = [
      ['Member ID', 'Member Name', 'Phone', 'Membership Plans', 'Total Billed', 'Paid', 'Balance Due', 'Membership Through', 'SMS Eligible', 'SMS Status', 'SMS Error'],
      ...filteredMembers.map(member => {
        const status = deliveryStatus[member.memberId];
        return [
          member.memberCode,
          member.memberName,
          member.phone,
          member.planNames.join(', '),
          member.billedAmount.toFixed(2),
          member.paidAmount.toFixed(2),
          member.balance.toFixed(2),
          member.endDate,
          hasValidMobile(member.phone) ? 'Yes' : 'No',
          status?.state || 'not sent',
          status?.message || '',
        ];
      }),
    ];
    return {
      content: `\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`,
      filename: `fitgm-billing-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  };

  const downloadCsv = ({ content, filename }) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportCsv = () => downloadCsv(buildCsv());

  const shareCsv = async () => {
    const csv = buildCsv();
    try {
      if (typeof File === 'function'
        && typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function'
      ) {
        const file = new File([csv.content], csv.filename, { type: 'text/csv;charset=utf-8' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'FitGM billing data',
            text: `Billing data for ${filteredMembers.length} filtered member${filteredMembers.length === 1 ? '' : 's'}.`,
          });
          setExportNotice('Billing CSV shared.');
          return;
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.error('Failed to share billing CSV:', error);
    }

    downloadCsv(csv);
    setExportNotice('File sharing is unavailable; the filtered CSV was downloaded instead.');
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Membership Billing</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Review outstanding membership balances and send bills by SMS.</p></div>
        <button type="button" onClick={() => startConfirmation(smsEligible, true)} disabled={!smsConfig?.hasKey || smsConfig.credentialValid === false || !smsEligible.length || !members.length || sending} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"><MessageSquare className="h-4 w-4" />Send bills to all ({smsEligible.length})</button>
      </header>

      {loadingError && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{loadingError}</span><button type="button" onClick={() => { setLoadingError(''); setDues(null); loadDues(); }} className="font-semibold underline">Retry</button></div>}
      {smsConfigError && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{smsConfigError}</p>}
      {smsConfig && !smsConfig.hasKey && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><span>Configure Fast2SMS before sending a bill. No messages will be sent until you confirm.</span><button type="button" onClick={() => setSmsSettingsOpen(true)} className="font-semibold underline">Open SMS settings</button></div>}
      {smsConfig?.credentialValid === false && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{smsConfig.validationMessage || 'Fast2SMS rejected the configured API key. Replace it before sending bills.'}</span><button type="button" onClick={() => setSmsSettingsOpen(true)} className="font-semibold underline">Update SMS key</button></div>}
      {deliveryError && <p role="status" className={`rounded-xl border p-3 text-sm ${deliveryError.includes('failed') ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200' : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'}`}>{deliveryError}</p>}
      {exportNotice && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">{exportNotice}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-red-100 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30"><p className="text-sm font-medium text-red-700 dark:text-red-300">Outstanding balance</p><p className="mt-2 text-2xl font-bold text-red-800 dark:text-red-200">{formatMoney(totalOutstanding)}</p></article>
        <article className="rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">Members with a balance</p><p className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100">{members.length}</p></article>
        <article className="rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"><p className="text-sm font-medium text-gray-500 dark:text-gray-400">Ready for SMS</p><p className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100">{smsEligible.length}</p></article>
      </div>

      <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-2 xl:grid-cols-6">
        <label className="relative sm:col-span-2"><span className="sr-only">Search bills</span><Search className="absolute left-3 top-1/2 h-4 w-4 text-gray-400" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search member, ID, phone, or plan" className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
        <select aria-label="Filter by membership plan" value={planFilter} onChange={event => setPlanFilter(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"><option value="all">All plans</option>{availablePlans.map(plan => <option key={plan} value={plan}>{plan}</option>)}</select>
        <select aria-label="Filter by payment status" value={paymentFilter} onChange={event => setPaymentFilter(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"><option value="all">All payment states</option><option value="unpaid">No payments yet</option><option value="partial">Partially paid</option></select>
        <select aria-label="Filter by membership expiry" value={expiryFilter} onChange={event => setExpiryFilter(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"><option value="all">Any expiry</option><option value="expired">Expired</option><option value="next_7">Expires in 7 days</option><option value="next_30">Expires in 30 days</option><option value="no_date">No expiry date</option></select>
        <select aria-label="Filter by SMS status" value={smsFilter} onChange={event => setSmsFilter(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"><option value="all">All SMS statuses</option><option value="not_sent">Not sent</option><option value="sent">Sent</option><option value="failed">Failed</option></select>
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 xl:col-span-6">
          <p className="text-xs text-gray-500 dark:text-gray-400">Showing {filteredMembers.length} of {members.length} members with balances</p>
          <div className="flex flex-wrap items-center gap-3">
            {(search || planFilter !== 'all' || paymentFilter !== 'all' || expiryFilter !== 'all' || smsFilter !== 'all') && <button type="button" onClick={() => { setSearch(''); setPlanFilter('all'); setPaymentFilter('all'); setExpiryFilter('all'); setSmsFilter('all'); }} className="text-sm font-semibold text-gray-600 hover:underline dark:text-gray-300">Clear filters</button>}
            <button type="button" onClick={exportCsv} disabled={dues === null || !filteredMembers.length} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"><Download className="h-4 w-4" />Export filtered CSV</button>
            <button type="button" onClick={shareCsv} disabled={dues === null || !filteredMembers.length} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"><MessageSquare className="h-4 w-4" />Share CSV</button>
            <Link to="/payments" className="inline-flex items-center gap-2 text-sm font-semibold text-primary-700 hover:underline dark:text-primary-300"><Wallet className="h-4 w-4" />Record payment</Link>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        {dues === null ? <div className="space-y-3 p-5"><div className="h-5 w-48 animate-pulse rounded bg-gray-100 dark:bg-gray-700" />{[1, 2, 3].map(item => <div key={item} className="h-12 animate-pulse rounded bg-gray-100 dark:bg-gray-700" />)}</div>
          : filteredMembers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left">
            <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-700 dark:bg-gray-800/80 dark:text-gray-400"><tr><th className="p-4">Member</th><th className="p-4">Plan(s)</th><th className="p-4">Total billed</th><th className="p-4">Paid</th><th className="p-4">Balance due</th><th className="p-4">Membership through</th><th className="p-4">SMS status</th><th className="p-4 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">{filteredMembers.map(member => {
              const status = deliveryStatus[member.memberId];
              const validPhone = hasValidMobile(member.phone);
              return <tr key={member.memberId} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/30">
                <td className="p-4"><Link to={`/members/${member.memberId}`} className="font-semibold text-gray-900 hover:text-primary-700 dark:text-gray-100 dark:hover:text-primary-300">{member.memberName}</Link><p className="mt-0.5 text-xs text-gray-500">{member.memberCode} · {member.phone || 'No phone number'}</p></td>
                <td className="p-4 text-sm text-gray-700 dark:text-gray-300">{member.planNames.join(', ') || 'Membership'}</td>
                <td className="p-4 text-sm text-gray-700 dark:text-gray-300">{formatMoney(member.billedAmount)}</td>
                <td className="p-4 text-sm text-gray-700 dark:text-gray-300">{formatMoney(member.paidAmount)}</td>
                <td className="p-4 font-semibold text-red-700 dark:text-red-300">{formatMoney(member.balance)}</td>
                <td className="p-4 text-sm text-gray-600 dark:text-gray-300">{formatDate(member.endDate)}</td>
                <td className="p-4 text-xs">{status?.state === 'sent' ? <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />Sent</span> : status?.state === 'sending' ? <span className="inline-flex items-center gap-1 text-primary-700 dark:text-primary-300"><RefreshCw className="h-4 w-4 animate-spin" />Sending</span> : status?.state === 'failed' ? <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300" title={status.message}><AlertCircle className="h-4 w-4" />Failed</span> : <span className="text-gray-400">Not sent</span>}{status?.state === 'failed' && <p className="mt-1 max-w-48 truncate text-gray-500" title={status.message}>{status.message}</p>}</td>
                <td className="p-4 text-right"><button type="button" disabled={!smsConfig?.hasKey || smsConfig.credentialValid === false || !validPhone || sending} onClick={() => startConfirmation([member], false)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-primary-300 dark:hover:bg-primary-950/30"><MessageSquare className="h-4 w-4" />Send bill</button></td>
              </tr>;
            })}</tbody>
          </table></div>
          : <div className="p-10 text-center"><FileText className="mx-auto h-8 w-8 text-gray-400" /><p className="mt-3 font-medium text-gray-700 dark:text-gray-200">{members.length ? 'No matching bills' : 'No membership balances due'}</p><p className="mt-1 text-sm text-gray-500">{members.length ? 'Clear or adjust your filters.' : 'Bills appear here when a membership has an outstanding balance.'}</p></div>}
      </div>

      {confirmation && <div role="dialog" aria-modal="true" aria-labelledby="billing-confirm-title" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-800">
          <div className="flex items-start justify-between gap-3"><div><h2 id="billing-confirm-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">{confirmation.bulk ? 'Send bills to all eligible members?' : `Send bill to ${confirmation.members[0].memberName}?`}</h2><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{confirmation.members.length} SMS message{confirmation.members.length === 1 ? '' : 's'} will be sent using Fast2SMS.</p></div><button type="button" disabled={sending} onClick={() => setConfirmation(null)} aria-label="Close confirmation" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button></div>
          <div className="mt-4 rounded-xl bg-gray-50 p-4 dark:bg-gray-700/50"><p className="text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">Message preview (individual amounts are personalized)</p><p className="mt-2 text-sm text-gray-800 dark:text-gray-200">{makeBillMessage(confirmation.members[0], currency)}</p></div>
          {sending && <p role="status" className="mt-3 text-sm text-primary-700 dark:text-primary-300">Progress: {progress.sent + progress.failed} of {progress.total} processed · {progress.sent} sent · {progress.failed} failed.</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={sending} onClick={() => setConfirmation(null)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300">Cancel</button><button type="button" disabled={sending || !smsConfig?.hasKey || smsConfig.credentialValid === false} onClick={sendBills} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{sending ? `Sending ${progress.sent + progress.failed}/${progress.total}…` : `Confirm and send ${confirmation.members.length}`}</button></div>
        </div>
      </div>}
      <SmsSettingsModal isOpen={smsSettingsOpen} onClose={() => { setSmsSettingsOpen(false); setSmsConfigError(''); loadSmsConfig(); }} />
    </section>
  );
}
