import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Download, Edit3, IndianRupee, Search, Trash2, Wallet, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { deleteExpense, getExpenses, updateExpense } from '../../lib/store';
import ConfirmDialog from '../../components/ConfirmDialog';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const quarters = ['Q1 (Jan-Mar)', 'Q2 (Apr-Jun)', 'Q3 (Jul-Sep)', 'Q4 (Oct-Dec)'];
const halfYears = ['H1 (Jan-Jun)', 'H2 (Jul-Dec)'];
const inputClass = 'rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
const EMPTY_EXPENSES = [];
const expenseForm = expense => ({
  amount: String(expense.amount ?? ''),
  category: expense.category || 'other',
  description: expense.description || '',
  date: String(expense.date || '').slice(0, 10),
});
const displayDate = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : '—';

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function ExpenseHistory() {
  const [expenses, setExpenses] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const now = new Date();
  const currentYear = now.getFullYear();
  const [filterMode, setFilterMode] = useState('monthly');
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedQuarter, setSelectedQuarter] = useState(Math.floor(now.getMonth() / 3));
  const [selectedHalf, setSelectedHalf] = useState(Math.floor(now.getMonth() / 6));
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const data = await getExpenses();
      if (!Array.isArray(data)) throw new Error('The expenses service returned an invalid response.');
      setExpenses(data.slice().sort((a, b) =>
        String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt))));
    } catch (err) {
      setError(err.message || 'Could not load expenses.');
      setExpenses([]);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const records = expenses || EMPTY_EXPENSES;
  const loading = expenses === null;
  const availableYears = useMemo(() => {
    const years = [...new Set(records.map(expense => Number(String(expense.date).slice(0, 4))).filter(Number.isInteger))].sort((a, b) => b - a);
    if (!years.includes(currentYear)) years.unshift(currentYear);
    return years;
  }, [records, currentYear]);
  const categories = useMemo(() => [...new Set(records.map(expense => expense.category).filter(Boolean))].sort(), [records]);

  const getFilterLabel = () => {
    if (dateFrom || dateTo) return `${dateFrom || 'Any date'} – ${dateTo || 'Any date'}`;
    if (filterMode === 'all') return 'All Time';
    if (filterMode === 'yearly') return String(selectedYear);
    if (filterMode === 'half_yearly') return `${halfYears[selectedHalf]} ${selectedYear}`;
    if (filterMode === 'quarterly') return `${quarters[selectedQuarter].split(' ')[0]} ${selectedYear}`;
    return `${months[selectedMonth]} ${selectedYear}`;
  };

  const filteredExpenses = useMemo(() => records.filter(expense => {
    const date = String(expense.date || '').slice(0, 10);
    if (dateFrom || dateTo) {
      if (dateFrom && date < dateFrom) return false;
      if (dateTo && date > dateTo) return false;
    } else if (filterMode !== 'all') {
      const [yearText, monthText] = date.split('-');
      const year = Number(yearText);
      const month = Number(monthText) - 1;
      if (year !== selectedYear) return false;
      if (filterMode === 'monthly' && month !== selectedMonth) return false;
      if (filterMode === 'quarterly' && Math.floor(month / 3) !== selectedQuarter) return false;
      if (filterMode === 'half_yearly' && Math.floor(month / 6) !== selectedHalf) return false;
    }
    if (category !== 'all' && expense.category !== category) return false;
    const query = search.trim().toLocaleLowerCase();
    return !query || [expense.category, expense.description, expense.date, expense.amount]
      .some(value => String(value ?? '').toLocaleLowerCase().includes(query));
  }), [records, filterMode, selectedYear, selectedMonth, selectedQuarter, selectedHalf, dateFrom, dateTo, category, search]);

  const filteredTotal = filteredExpenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
  const categoryTotals = filteredExpenses.reduce((totals, expense) => {
    totals[expense.category] = (totals[expense.category] || 0) + Number(expense.amount || 0);
    return totals;
  }, {});

  const handleDelete = async expense => {
    setDeleteTarget(expense);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await deleteExpense(deleteTarget.id);
      setExpenses(current => current.filter(item => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      setNotice('Expense deleted.');
    } catch (err) {
      setError(err.message || 'Could not delete the expense.');
    } finally {
      setDeleting(false);
    }
  };

  const beginEdit = expense => {
    setEditing(expense);
    setEditForm(expenseForm(expense));
    setError('');
    setNotice('');
  };

  const saveEdit = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await updateExpense(editing.id, { ...editForm, amount: Number(editForm.amount) });
      setExpenses(current => current.map(item => item.id === updated.id ? updated : item)
        .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt))));
      setEditing(null);
      setEditForm(null);
      setNotice('Expense updated.');
    } catch (err) {
      setError(err.message || 'Could not update the expense.');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Date', 'Category', 'Description', 'Amount'],
      ...filteredExpenses.map(expense => [String(expense.date).slice(0, 10), expense.category, expense.description, Number(expense.amount || 0).toFixed(2)]),
    ];
    const blob = new Blob([`\uFEFF${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fitgm-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Gym Expenses</h1><p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Search, review, and manage facility and operating costs.</p></div>
        <Link to="/expenses/add" className="inline-flex items-center gap-2 self-start rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"><Wallet className="h-4 w-4" /> Add expense</Link>
      </header>

      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{error}</span><button type="button" onClick={() => { setError(''); setExpenses(null); loadData(); }} className="shrink-0 font-semibold underline">Retry</button></div>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <article className="rounded-2xl border border-red-100 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-700 dark:text-red-300">{getFilterLabel()} expense total</p>
          <p className="mt-1 flex items-center text-2xl font-bold text-red-800 dark:text-red-200"><IndianRupee className="h-5 w-5" />{filteredTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
          <p className="mt-1 text-sm text-red-700/80 dark:text-red-300/80">{filteredExpenses.length} record{filteredExpenses.length === 1 ? '' : 's'}</p>
        </article>
        <article className="rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Category breakdown</p>
          {Object.keys(categoryTotals).length ? <div className="mt-2 flex flex-wrap gap-2">{Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]).map(([name, amount]) => <span key={name} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs capitalize text-gray-700 dark:bg-gray-700 dark:text-gray-200">{name}: ₹{amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>)}</div> : <p className="mt-2 text-sm text-gray-500">No expense totals in this view.</p>}
        </article>
      </div>

      <div className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800 sm:grid-cols-2 xl:grid-cols-6">
        <label className="relative sm:col-span-2"><span className="sr-only">Search expenses</span><Search className="absolute left-3 top-1/2 h-4 w-4 text-gray-400" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search category, description, amount…" className={`${inputClass} w-full pl-9`} /></label>
        <label className="sr-only" htmlFor="expense-period">Period</label>
        <select id="expense-period" value={filterMode} onChange={event => { setFilterMode(event.target.value); setDateFrom(''); setDateTo(''); }} className={inputClass}><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="half_yearly">Half Yearly</option><option value="yearly">Yearly</option><option value="all">All Time</option></select>
        {filterMode !== 'all' && <>
          {filterMode === 'monthly' && <select aria-label="Filter by month" value={selectedMonth} onChange={event => setSelectedMonth(Number(event.target.value))} className={inputClass}>{months.map((month, index) => <option key={month} value={index}>{month}</option>)}</select>}
          {filterMode === 'quarterly' && <select aria-label="Filter by quarter" value={selectedQuarter} onChange={event => setSelectedQuarter(Number(event.target.value))} className={inputClass}>{quarters.map((quarter, index) => <option key={quarter} value={index}>{quarter}</option>)}</select>}
          {filterMode === 'half_yearly' && <select aria-label="Filter by half year" value={selectedHalf} onChange={event => setSelectedHalf(Number(event.target.value))} className={inputClass}>{halfYears.map((half, index) => <option key={half} value={index}>{half}</option>)}</select>}
          <select aria-label="Filter by year" value={selectedYear} onChange={event => setSelectedYear(Number(event.target.value))} className={inputClass}>{availableYears.map(year => <option key={year} value={year}>{year}</option>)}</select>
        </>}
        <select aria-label="Filter by category" value={category} onChange={event => setCategory(event.target.value)} className={inputClass}><option value="all">All categories</option>{categories.map(value => <option key={value} value={value}>{value}</option>)}</select>
        <div className="flex gap-2 sm:col-span-2 xl:col-span-3">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 px-2 dark:border-gray-600"><Calendar className="h-4 w-4 shrink-0 text-gray-400" /><span className="sr-only">Start date</span><input aria-label="Start date" type="date" value={dateFrom} max={dateTo || undefined} onChange={event => { setDateFrom(event.target.value); if (event.target.value) setFilterMode('all'); }} className="min-w-0 flex-1 bg-transparent py-2 text-sm text-gray-700 outline-none dark:text-gray-200" /></label>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-200 px-2 dark:border-gray-600"><Calendar className="h-4 w-4 shrink-0 text-gray-400" /><span className="sr-only">End date</span><input aria-label="End date" type="date" value={dateTo} min={dateFrom || undefined} onChange={event => { setDateTo(event.target.value); if (event.target.value) setFilterMode('all'); }} className="min-w-0 flex-1 bg-transparent py-2 text-sm text-gray-700 outline-none dark:text-gray-200" /></label>
          <button type="button" onClick={exportCsv} disabled={!filteredExpenses.length} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"><Download className="h-4 w-4" /><span className="hidden sm:inline">CSV</span></button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        {loading ? <div className="space-y-3 p-5"><div className="h-5 w-40 animate-pulse rounded bg-gray-100 dark:bg-gray-700" />{[1, 2, 3].map(item => <div key={item} className="h-12 animate-pulse rounded bg-gray-100 dark:bg-gray-700" />)}</div>
          : filteredExpenses.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left">
            <thead className="border-b border-gray-100 bg-gray-50 text-xs uppercase text-gray-500 dark:border-gray-700 dark:bg-gray-800/80 dark:text-gray-400"><tr><th className="p-4">Date</th><th className="p-4">Category</th><th className="p-4">Description</th><th className="p-4 text-right">Amount</th><th className="p-4 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">{filteredExpenses.map(expense => <tr key={expense.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/30">
              <td className="p-4 text-sm text-gray-600 dark:text-gray-300">{displayDate(expense.date)}</td><td className="p-4"><span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium capitalize text-gray-700 dark:bg-gray-700 dark:text-gray-200">{expense.category}</span></td><td className="p-4 text-sm text-gray-600 dark:text-gray-300">{expense.description || '—'}</td>
              <td className="p-4 text-right font-semibold text-red-700 dark:text-red-300">₹{Number(expense.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td><td className="p-4 text-right"><div className="inline-flex gap-1"><button type="button" aria-label={`Edit ${expense.description || expense.category}`} onClick={() => beginEdit(expense)} className="rounded-lg p-2 text-gray-500 hover:bg-primary-50 hover:text-primary-700 dark:hover:bg-primary-950/30 dark:hover:text-primary-300"><Edit3 className="h-4 w-4" /></button><button type="button" aria-label={`Delete ${expense.description || expense.category}`} onClick={() => handleDelete(expense)} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30 dark:hover:text-red-300"><Trash2 className="h-4 w-4" /></button></div></td>
            </tr>)}</tbody>
          </table></div>
          : <div className="p-10 text-center"><Wallet className="mx-auto h-8 w-8 text-gray-400" /><p className="mt-3 font-medium text-gray-700 dark:text-gray-200">No expenses found</p><p className="mt-1 text-sm text-gray-500">Adjust your filters or add an expense to get started.</p></div>}
      </div>

      {editing && editForm && <div role="dialog" aria-modal="true" aria-labelledby="edit-expense-title" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
        <form onSubmit={saveEdit} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-800">
          <div className="flex items-center justify-between"><h2 id="edit-expense-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">Edit expense</h2><button type="button" onClick={() => setEditing(null)} aria-label="Close edit expense" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button></div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Amount (₹)<input required type="number" min="0.01" step="0.01" value={editForm.amount} onChange={event => setEditForm(current => ({ ...current, amount: event.target.value }))} className={`${inputClass} mt-1.5 w-full`} /></label>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Date<input required type="date" value={editForm.date} onChange={event => setEditForm(current => ({ ...current, date: event.target.value }))} className={`${inputClass} mt-1.5 w-full`} /></label>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Category<input required maxLength={80} value={editForm.category} onChange={event => setEditForm(current => ({ ...current, category: event.target.value }))} className={`${inputClass} mt-1.5 w-full`} /></label>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 sm:col-span-2">Description<textarea maxLength={500} rows={3} value={editForm.description} onChange={event => setEditForm(current => ({ ...current, description: event.target.value }))} className={`${inputClass} mt-1.5 w-full`} /></label>
          </div>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setEditing(null)} disabled={saving} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</button><button type="submit" disabled={saving} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save changes'}</button></div>
        </form>
      </div>}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete expense?"
        message={`Delete "${deleteTarget?.description || deleteTarget?.category || 'this expense'}"? This action cannot be undone.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </section>
  );
}
