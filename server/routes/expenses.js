const express = require('express');
const router  = express.Router();
const { readState, updateState } = require('../lib/jsonStore');
const { randomUUID } = require('crypto');

function validateExpense(body, { partial = false } = {}) {
  const data = {};
  if (!partial || body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) return { error: 'Amount must be greater than zero' };
    data.amount = amount;
  }
  if (!partial || body.category !== undefined) {
    const category = String(body.category || '').trim();
    if (!category || category.length > 80) return { error: 'Category is required and must be 80 characters or fewer' };
    data.category = category;
  }
  if (!partial || body.description !== undefined) {
    const description = String(body.description || '').trim();
    if (description.length > 500) return { error: 'Description cannot exceed 500 characters' };
    data.description = description;
  }
  if (!partial || body.date !== undefined) {
    const date = String(body.date || '');
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
      return { error: 'Enter a valid expense date' };
    }
    data.date = date;
  }
  return { data };
}

// GET /api/expenses
router.get('/', async (req, res) => {
  try {
    const state = await readState();
    res.json([...state.expenses].sort((a, b) =>
      String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt))));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/expenses
router.post('/', async (req, res) => {
  const validated = validateExpense(req.body || {});
  if (validated.error) return res.status(400).json({ error: validated.error });
  try {
    const expense = {
      id:          randomUUID(),
      ...validated.data,
      createdAt:   new Date().toISOString(),
    };
    await updateState(state => { state.expenses.push(expense); });
    res.status(201).json(expense);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/expenses/:id
router.put('/:id', async (req, res) => {
  const validated = validateExpense(req.body || {});
  if (validated.error) return res.status(400).json({ error: validated.error });
  try {
    const updated = await updateState(state => {
      const expense = state.expenses.find(item => item.id === req.params.id);
      if (!expense) return null;
      Object.assign(expense, validated.data, { updatedAt: new Date().toISOString() });
      return expense;
    });
    if (!updated) return res.status(404).json({ error: 'Expense not found' });
    res.json(updated);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/expenses/:id
router.delete('/:id', async (req, res) => {
  try {
    const removed = await updateState(state => {
      const index = state.expenses.findIndex(expense => expense.id === req.params.id);
      if (index < 0) return false;
      state.expenses.splice(index, 1);
      return true;
    });
    if (!removed) return res.status(404).json({ error: 'Expense not found' });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
