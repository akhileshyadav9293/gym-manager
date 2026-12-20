import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, Clock3, LogOut, QrCode, Search, UserCheck, X } from 'lucide-react';
import {
  apiCheckInMember,
  apiCheckOutMember,
  apiGetAttendance,
  apiGetGymResource,
  apiScanMemberQr,
} from '../../lib/api';
import { localDate } from '../../lib/dates';

const today = () => localDate();
const clockTime = (value) => value ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';

export default function Attendance() {
  const [date, setDate] = useState(today());
  const [members, setMembers] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyMember, setBusyMember] = useState('');
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const scannerBusy = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [memberRows, attendanceRows] = await Promise.all([
        apiGetGymResource('members'),
        apiGetAttendance(date),
      ]);
      setMembers(memberRows.filter(member => member.status === 'active'));
      setAttendance(attendanceRows);
    } catch (err) {
      setError(err.message || 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!scannerOpen) return undefined;
    let active = true;
    let scanner;

    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;
        scanner = new Html5Qrcode('gym-member-qr-reader');
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          async qrToken => {
            if (!active || scannerBusy.current) return;
            scannerBusy.current = true;
            setScanMessage('');
            try {
              const result = await apiScanMemberQr(qrToken, date);
              const name = result.member?.name || 'Member';
              setScanMessage(result.alreadyPresent ? `${name} is already checked in.` : `${name} checked in successfully.`);
              await loadData();
            } catch (err) {
              setScanMessage(err.message || 'Could not check in this member.');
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
  }, [scannerOpen, date, loadData]);

  const attendanceByMember = useMemo(() => new Map(attendance.map(item => [item.memberId, item])), [attendance]);
  const visibleMembers = members.filter(member => `${member.name} ${member.phone}`.toLowerCase().includes(search.toLowerCase()));
  const eligibleMembers = members.filter(member => !member.endDate || member.endDate >= date);
  const checkedInCount = attendance.length;

  const runAttendanceAction = async (member, record) => {
    setBusyMember(member.id);
    setError('');
    try {
      if (!record) await apiCheckInMember(member.id, date);
      else await apiCheckOutMember(record.id);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update attendance.');
    } finally {
      setBusyMember('');
    }
  };

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Attendance</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Check members in and record their visit times.</p>
        </div>
        <label className="text-sm font-medium text-gray-600 dark:text-gray-300">Attendance date<input type="date" value={date} max={today()} onChange={event => setDate(event.target.value)} className="mt-1 block rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100" /></label>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">Eligible members</p><p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{eligibleMembers.length}</p>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">Visits recorded</p><p className="mt-1 text-2xl font-bold text-emerald-600">{checkedInCount}</p>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-sm text-gray-500 dark:text-gray-400">Not checked in</p><p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{Math.max(0, eligibleMembers.length - checkedInCount)}</p>
        </div>
      </div>

      <div className="mb-4">
        {!scannerOpen ? (
          <button onClick={() => { setError(''); setScanMessage(''); setScannerOpen(true); }} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"><QrCode className="h-4 w-4" />Scan member QR</button>
        ) : (
          <div className="max-w-md rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 font-semibold text-gray-800 dark:text-gray-100"><Camera className="h-4 w-4 text-primary-600" />Scan a member card</div><button onClick={() => setScannerOpen(false)} aria-label="Close QR scanner" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button></div>
            <div id="gym-member-qr-reader" className="overflow-hidden rounded-xl" />
            {scanMessage && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{scanMessage}</p>}
          </div>
        )}
      </div>

      <label className="mb-4 flex max-w-md items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 dark:border-gray-700 dark:bg-gray-800">
        <Search className="h-4 w-4 text-gray-400" />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a member..." className="w-full bg-transparent py-2.5 text-sm outline-none dark:text-gray-100" />
      </label>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        {loading ? <p className="p-8 text-center text-sm text-gray-500">Loading attendance...</p> : visibleMembers.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">No active members found.</p>
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            {visibleMembers.map(member => {
              const record = attendanceByMember.get(member.id);
              const busy = busyMember === member.id;
              const expired = Boolean(member.endDate && member.endDate < date);
              return (
                <div key={member.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${record ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-700'}`}>
                      {record ? <UserCheck className="h-5 w-5" /> : <Clock3 className="h-5 w-5" />}
                    </div>
                    <div><p className="font-semibold text-gray-900 dark:text-gray-100">{member.name}</p><p className="text-xs text-gray-500">{member.phone || 'No phone number'}</p></div>
                  </div>
                  <div className="flex items-center gap-5">
                    {record && <div className="text-xs text-gray-500"><span>In {clockTime(record.checkIn)}</span><span className="mx-2">·</span><span>Out {clockTime(record.checkOut)}</span></div>}
                    {!record ? (
                      expired ? <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">Membership expired</span> :
                        <button disabled={busy} onClick={() => runAttendanceAction(member, record)} className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"><Check className="h-4 w-4" />{busy ? 'Saving...' : 'Check in'}</button>
                    ) : record.checkOut ? (
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Visit complete</span>
                    ) : (
                      <button disabled={busy} onClick={() => runAttendanceAction(member, record)} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-60"><LogOut className="h-4 w-4" />{busy ? 'Saving...' : 'Check out'}</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
