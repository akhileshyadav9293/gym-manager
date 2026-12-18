const express = require('express');
const router  = express.Router();
const { db, toObj, toArr } = require('../db/database');

const newId = () => Date.now().toString() + Math.random().toString(36).slice(2, 6);

// GET /api/expenses
router.get('/', async (req, res) => {
  try {
    const result = await db.execute('SELECT * FROM expenses ORDER BY date DESC, createdAt DESC');
    res.json(toArr(result.rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/expenses
router.post('/', async (req, res) => {
  try {
    const expense = {
      id:          newId(),
      amount:      Number(req.body.amount) || 0,
      category:    req.body.category || 'other',
      description: req.body.description || '',
      date:        req.body.date || new Date().toISOString().split('T')[0],
      createdAt:   new Date().toISOString(),
    };
    await db.execute({
      sql:  'INSERT INTO expenses (id, amount, category, description, date, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      args: [expense.id, expense.amount, expense.category, expense.description, expense.date, expense.createdAt],
    });
    res.status(201).json(expense);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /api/expenses/:id
router.delete('/:id', async (req, res) => {
  try {
    const result = await db.execute({ sql: 'SELECT id FROM expenses WHERE id = ?', args: [req.params.id] });
    if (!result.rows[0]) return res.status(404).json({ error: 'Expense not found' });
    await db.execute({ sql: 'DELETE FROM expenses WHERE id = ?', args: [req.params.id] });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
