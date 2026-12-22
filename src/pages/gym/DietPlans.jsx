import { useCallback, useEffect, useState } from 'react';
import { Archive, ClipboardList, Edit3, Plus, Salad, UsersRound, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiArchiveGymDietPlan,
  apiCreateGymDietPlan,
  apiGetGymDietPlans,
  apiUpdateGymDietPlan,
} from '../../lib/api';

const emptyPlan = { name: '', goal: '', description: '', meals: '' };
const inputClass = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';

export default function DietPlans() {
  const isTrainer = localStorage.getItem('app_role') === 'Trainer';
  const [plans, setPlans] = useState(null);
  const [form, setForm] = useState(emptyPlan);
  const [editingId, setEditingId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPlans = useCallback(async () => {
    try {
      setPlans(await apiGetGymDietPlans());
    } catch (err) {
      setError(err.message || 'Could not load diet plans.');
      setPlans([]);
    }
  }, []);

  useEffect(() => { loadPlans(); }, [loadPlans]);

  const planRows = plans || [];
  const loading = plans === null;
  const resetForm = () => {
    setForm(emptyPlan);
    setEditingId('');
  };

  const submitPlan = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingId) {
        await apiUpdateGymDietPlan(editingId, form);
        setNotice('Diet plan updated.');
      } else {
        await apiCreateGymDietPlan(form);
        setNotice('Diet plan created.');
      }
      resetForm();
      await loadPlans();
    } catch (err) {
      setError(err.message || 'Could not save this diet plan.');
    } finally {
      setSaving(false);
    }
  };

  const editPlan = plan => {
    setEditingId(plan.id);
    setForm({
      name: plan.name || '',
      goal: plan.goal || '',
      description: plan.description || '',
      meals: plan.meals || '',
    });
    setNotice('');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const archivePlan = async plan => {
    if (!window.confirm(`Archive "${plan.name}"? Existing member diet history will be retained.`)) return;
    setError('');
    setNotice('');
    try {
      await apiArchiveGymDietPlan(plan.id);
      setPlans(current => current.filter(item => item.id !== plan.id));
      setNotice(`"${plan.name}" archived. Existing assignments are unchanged.`);
      if (editingId === plan.id) resetForm();
    } catch (err) {
      setError(err.message || 'Could not archive this diet plan.');
    }
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Diet Plans</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{isTrainer ? 'Create your own meal plans, use shared plans, and assign them to your members from their profiles.' : 'Create reusable meal plans and assign them from a member profile.'}</p>
        </div>
        <Link to="/members" className="inline-flex items-center gap-2 self-start rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
          <UsersRound className="h-4 w-4" /> View members
        </Link>
      </header>

      {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"><span>{error}</span><button type="button" onClick={() => { setError(''); setPlans(null); loadPlans(); }} className="shrink-0 font-semibold underline">Retry</button></div>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      <form onSubmit={submitPlan} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100"><Salad className="h-5 w-5 text-primary-600" />{editingId ? 'Edit diet plan' : 'Create a diet plan'}</h2>
          {editingId && <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-100"><X className="h-4 w-4" /> Cancel edit</button>}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Plan name<input required maxLength={120} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} className={inputClass} placeholder="e.g. Balanced muscle gain" /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Goal<input maxLength={100} value={form.goal} onChange={event => setForm(current => ({ ...current, goal: event.target.value }))} className={inputClass} placeholder="Weight loss, muscle gain, maintenance…" /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300 md:col-span-2">Description<textarea maxLength={2000} rows={2} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} className={inputClass} placeholder="Guidance, dietary notes, or constraints" /></label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300 md:col-span-2">Meals and schedule<textarea maxLength={6000} rows={5} value={form.meals} onChange={event => setForm(current => ({ ...current, meals: event.target.value }))} className={inputClass} placeholder={'Breakfast: ...\nLunch: ...\nDinner: ...'} /></label>
        </div>
        <button type="submit" disabled={saving} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><Plus className="h-4 w-4" />{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create plan'}</button>
      </form>

      <div>
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-gray-900 dark:text-gray-100"><ClipboardList className="h-5 w-5 text-primary-600" />Saved diet plans</h2>
        {loading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map(item => <div key={item} className="h-44 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />)}</div>
          : planRows.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {planRows.map(plan => <article key={plan.id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="font-semibold text-gray-900 dark:text-gray-100">{plan.name}</h3><p className="mt-1 text-sm text-primary-700 dark:text-primary-300">{plan.goal || 'General wellness'}</p>{isTrainer && plan.canEdit && <span className="mt-2 inline-flex rounded-full bg-primary-50 px-2 py-0.5 text-xs font-medium text-primary-700 dark:bg-primary-950/40 dark:text-primary-300">Created by you</span>}</div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300"><UsersRound className="h-3.5 w-3.5" />{plan.assignedMemberCount || 0}</span>
              </div>
              {plan.description && <p className="mt-3 line-clamp-3 text-sm text-gray-600 dark:text-gray-300">{plan.description}</p>}
              {plan.meals && <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm text-gray-500 dark:text-gray-400">{plan.meals}</p>}
              {plan.canEdit && <div className="mt-4 flex gap-2 border-t border-gray-100 pt-3 dark:border-gray-700">
                <button type="button" onClick={() => editPlan(plan)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"><Edit3 className="h-4 w-4" />Edit</button>
                <button type="button" onClick={() => archivePlan(plan)} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"><Archive className="h-4 w-4" />Archive</button>
              </div>}
            </article>)}
          </div>
          : <div className="rounded-2xl border border-dashed border-gray-300 px-5 py-12 text-center dark:border-gray-600"><Salad className="mx-auto h-8 w-8 text-gray-400" /><p className="mt-3 font-medium text-gray-700 dark:text-gray-200">No diet plans yet</p><p className="mt-1 text-sm text-gray-500">Create a plan above, then assign it from a member profile.</p></div>}
      </div>
    </section>
  );
}
