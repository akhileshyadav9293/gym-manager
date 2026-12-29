import { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import {
  apiAddGymResource,
  apiDeleteGymResource,
  apiGetGymResource,
  apiUpdateGymResource,
} from '../../lib/api';

const resourceConfig = {
  plans: {
    title: 'Membership plans',
    description: 'Set the prices and durations available to members.',
    singular: 'plan',
    columns: ['name', 'durationDays', 'price', 'active'],
    fields: [
      { name: 'name', label: 'Plan name', required: true },
      { name: 'durationDays', label: 'Duration (days)', type: 'number', required: true },
      { name: 'price', label: 'Price (₹)', type: 'number', required: true },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'active', label: 'Available for new members', type: 'checkbox' },
    ],
    initial: { durationDays: 30, price: 0, active: 1 },
  },
  trainers: {
    title: 'Trainers',
    description: 'Manage trainer profiles and specialties.',
    singular: 'trainer',
    columns: ['name', 'specialization', 'phone', 'status'],
    fields: [
      { name: 'name', label: 'Full name', required: true },
      { name: 'phone', label: 'Phone' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'specialization', label: 'Specialization' },
      { name: 'status', label: 'Status', type: 'select', options: ['active', 'inactive'] },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ],
    initial: { status: 'active' },
  },
  classes: {
    title: 'Group classes',
    description: 'Schedule classes, assign trainers, and set capacity.',
    singular: 'class',
    columns: ['name', 'trainerId', 'schedule', 'capacity', 'status'],
    fields: [
      { name: 'name', label: 'Class name', required: true },
      { name: 'trainerId', label: 'Trainer', type: 'trainer' },
      { name: 'schedule', label: 'Schedule', placeholder: 'Mon, Wed, Fri · 7:00 AM' },
      { name: 'capacity', label: 'Capacity', type: 'number' },
      { name: 'room', label: 'Room / area' },
      { name: 'status', label: 'Status', type: 'select', options: ['active', 'paused'] },
    ],
    initial: { capacity: 15, status: 'active' },
  },
  equipment: {
    title: 'Equipment',
    description: 'Track gym equipment and maintenance condition.',
    singular: 'equipment item',
    columns: ['name', 'category', 'quantity', 'condition', 'purchaseDate'],
    fields: [
      { name: 'name', label: 'Equipment name', required: true },
      { name: 'category', label: 'Category', type: 'select', options: ['cardio', 'strength', 'free weights', 'accessories', 'other'] },
      { name: 'quantity', label: 'Quantity', type: 'number', required: true },
      { name: 'condition', label: 'Condition', type: 'select', options: ['good', 'needs maintenance', 'out of service'] },
      { name: 'purchaseDate', label: 'Purchase date', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ],
    initial: { category: 'other', quantity: 1, condition: 'good' },
  },
};

const inputClass = 'w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-800 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:focus:ring-primary-900';

function displayValue(field, value, trainers, record) {
  if (field === 'active') return value ? 'Available' : 'Hidden';
  if (field === 'trainerId') return record.trainerName || trainers.find(trainer => trainer.id === value)?.name || 'Unassigned';
  if (!value) return '—';
  return String(value).replace(/\b\w/g, char => char.toUpperCase());
}

export default function ResourceManager({ resource }) {
  const config = resourceConfig[resource];
  const canManageResources = ['Owner/Admin', 'Manager'].includes(localStorage.getItem('app_role'));
  const [records, setRecords] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(config.initial);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadRecords = async () => {
    setLoading(true);
    setError('');
    try {
      const [items, trainerItems] = await Promise.all([
        apiGetGymResource(resource),
        resource === 'classes' && canManageResources ? apiGetGymResource('trainers') : Promise.resolve([]),
      ]);
      setRecords(items);
      setTrainers(trainerItems);
    } catch (err) {
      setError(err.message || 'Could not load records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, [resource]);

  const openNew = () => {
    setEditing(null);
    setForm({ ...config.initial });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (record) => {
    setEditing(record.id);
    setForm({ ...config.initial, ...record });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const data = { ...form };
    for (const field of config.fields) {
      if (field.type === 'number' && data[field.name] !== '') data[field.name] = Number(data[field.name]);
      if (field.type === 'checkbox') data[field.name] = data[field.name] ? 1 : 0;
    }

    try {
      if (editing) {
        await apiUpdateGymResource(resource, { ...data, id: editing });
      } else {
        await apiAddGymResource(resource, data);
      }
      setModalOpen(false);
      await loadRecords();
    } catch (err) {
      setError(err.message || `Could not save ${config.singular}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record) => {
    setDeleteTarget(record);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await apiDeleteGymResource(resource, deleteTarget.id);
      setDeleteTarget(null);
      await loadRecords();
    } catch (err) {
      setError(err.message || `Could not delete ${config.singular}.`);
    } finally {
      setDeleting(false);
    }
  };

  const filteredRecords = records.filter(record =>
    config.fields.some(field => String(record[field.name] ?? '').toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <section>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{config.title}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{config.description}</p>
        </div>
        {canManageResources && <button onClick={openNew} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700">
          <Plus className="h-4 w-4" /> Add {config.singular}
        </button>}
      </div>

      <div className="mb-4 flex max-w-sm items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 dark:border-gray-700 dark:bg-gray-800">
        <Search className="h-4 w-4 text-gray-400" />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${config.title.toLowerCase()}...`} className="w-full bg-transparent py-2.5 text-sm outline-none dark:text-gray-100" />
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800/80 dark:text-gray-400">
              <tr>
                {config.columns.map(field => <th key={field} className="px-5 py-3 font-semibold">{field === 'durationDays' ? 'Duration' : field === 'trainerId' ? 'Trainer' : field}</th>)}
                {canManageResources && <th className="px-5 py-3 text-right font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                <tr><td colSpan={config.columns.length + Number(canManageResources)} className="px-5 py-10 text-center text-sm text-gray-500">Loading...</td></tr>
              ) : filteredRecords.length === 0 ? (
                <tr><td colSpan={config.columns.length + Number(canManageResources)} className="px-5 py-10 text-center text-sm text-gray-500">No records yet.{canManageResources ? ` Add your first ${config.singular}.` : ''}</td></tr>
              ) : filteredRecords.map(record => (
                <tr key={record.id} className="text-sm text-gray-700 dark:text-gray-200">
                  {config.columns.map(field => (
                    <td key={field} className="px-5 py-4">
                      {field === 'price' ? `₹${Number(record[field] || 0).toLocaleString('en-IN')}` :
                        field === 'durationDays' ? `${record[field]} days` :
                          displayValue(field, record[field], trainers, record)}
                    </td>
                  ))}
                  {canManageResources && <td className="px-5 py-4 text-right">
                    <button onClick={() => openEdit(record)} aria-label={`Edit ${record.name}`} className="mr-1 rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-gray-700"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => handleDelete(record)} aria-label={`Delete ${record.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-gray-950/70 p-3 backdrop-blur-sm sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <div className="my-auto max-h-[calc(100vh-1.5rem)] w-full max-w-xl overflow-y-auto rounded-2xl bg-[var(--fitgm-elevated)] p-4 shadow-2xl sm:max-h-[90vh] sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">{editing ? 'Edit' : 'Add'} {config.singular}</h2>
              <button onClick={() => setModalOpen(false)} aria-label="Close dialog" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {config.fields.map(field => (
                  <label key={field.name} className={`block text-sm font-medium text-gray-700 dark:text-gray-300 ${field.type === 'textarea' || field.type === 'checkbox' ? 'sm:col-span-2' : ''}`}>
                    {field.type === 'checkbox' ? (
                      <span className="flex items-center gap-2">
                        <input type="checkbox" checked={Boolean(form[field.name])} onChange={event => setForm({ ...form, [field.name]: event.target.checked })} />
                        {field.label}
                      </span>
                    ) : (
                      <>
                        <span className="mb-1.5 block">{field.label}</span>
                        {field.type === 'textarea' ? (
                          <textarea rows="3" value={form[field.name] ?? ''} onChange={event => setForm({ ...form, [field.name]: event.target.value })} className={inputClass} />
                        ) : field.type === 'select' || field.type === 'trainer' ? (
                          <select required={field.required} value={form[field.name] ?? ''} onChange={event => setForm({ ...form, [field.name]: event.target.value })} className={inputClass}>
                            <option value="">{field.type === 'trainer' ? 'Unassigned' : 'Select...'}</option>
                            {(field.type === 'trainer' ? trainers.filter(trainer => trainer.status === 'active') : field.options).map(option => (
                              <option key={field.type === 'trainer' ? option.id : option} value={field.type === 'trainer' ? option.id : option}>
                                {field.type === 'trainer' ? option.name : option.replace(/\b\w/g, char => char.toUpperCase())}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input type={field.type || 'text'} min={field.type === 'number' ? '0' : undefined} required={field.required} placeholder={field.placeholder} value={form[field.name] ?? ''} onChange={event => setForm({ ...form, [field.name]: event.target.value })} className={inputClass} />
                        )}

                      </>
                    )}
                  </label>
                ))}
              </div>
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-600 dark:text-gray-300">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">{saving ? 'Saving...' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${config.singular}?`}
        message={`Delete "${deleteTarget?.name || 'this record'}"? This action cannot be undone.`}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </section>
  );
}
