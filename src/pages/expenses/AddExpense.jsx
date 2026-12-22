import { useState } from 'react';
import { addExpense } from '../../lib/store';
import { Wallet, Tag, FileText, Calendar } from 'lucide-react';
import { localDate } from '../../lib/dates';

export default function AddExpense() {
  const [formData, setFormData] = useState({
    amount: '',
    category: 'utilities',
    description: '',
    date: localDate()
  });
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess(false);
    try {
      await addExpense({ ...formData, amount: Number(formData.amount) });
      setSuccess(true);
      setFormData({ amount: '', category: 'utilities', description: '', date: localDate() });
    } catch (err) {
      setError(err.message || 'Could not save this expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">Add Gym Expense</h2>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Record operating and facility costs</p>
      </div>

      {success && (
        <div className="mb-6 p-4 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 rounded-lg flex items-center">
          Expense recorded successfully!
        </div>
      )}
      {error && <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">{error}</div>}

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center">
                <Wallet className="w-4 h-4 mr-1 text-gray-400 dark:text-gray-500" /> Amount (₹)
              </label>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={formData.amount}
                onChange={e => setFormData({ ...formData, amount: e.target.value })}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="e.g. 500.00"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center">
                <Calendar className="w-4 h-4 mr-1 text-gray-400 dark:text-gray-500" /> Date
              </label>
              <input
                required
                type="date"
                value={formData.date}
                onChange={e => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center">
              <Tag className="w-4 h-4 mr-1 text-gray-400 dark:text-gray-500" /> Category
            </label>
            <select
              value={formData.category}
              onChange={e => setFormData({ ...formData, category: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
            >
              <option value="rent">Rent</option>
              <option value="utilities">Utilities</option>
              <option value="staff">Staff and trainer payroll</option>
              <option value="equipment">Equipment and maintenance</option>
              <option value="cleaning">Cleaning and supplies</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center">
              <FileText className="w-4 h-4 mr-1 text-gray-400 dark:text-gray-500" /> Description
            </label>
            <textarea
              rows="3"
              value={formData.description}
              onChange={e => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-primary-500 outline-none resize-none"
              maxLength={500}
              placeholder="e.g. Monthly electricity bill"
            ></textarea>
          </div>

          <div className="pt-2">
            <button type="submit" disabled={saving} className="w-full rounded-xl bg-primary-600 py-3 font-bold text-white shadow-sm transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
