const express = require('express');
const router  = express.Router();
const { db, toArr } = require('../db/database');

const newId = () => Date.now().toString() + Math.random().toString(36).slice(2, 6);

// GET /api/payments
router.get('/', async (req, res) => {
  try {
    const result = await db.execute('SELECT * FROM payments ORDER BY date DESC');
    res.json(toArr(result.rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/payments/customer/:customerId
router.get('/customer/:customerId', async (req, res) => {
  try {
    const result = await db.execute({
      sql:  'SELECT * FROM payments WHERE customerId = ? ORDER BY date DESC',
      args: [req.params.customerId],
    });
    res.json(toArr(result.rows));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/payments
router.post('/', async (req, res) => {
  try {
    const payment = {
      id:          newId(),
      customerId:  req.body.customerId || '',
      amount:      Number(req.body.amount) || 0,
      date:        req.body.date || new Date().toISOString(),
      description: req.body.description || '',
      createdAt:   new Date().toISOString(),
    };
    await db.execute({
      sql:  'INSERT INTO payments (id, customerId, amount, date, description, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      args: [payment.id, payment.customerId, payment.amount, payment.date, payment.description, payment.createdAt],
    });
    res.status(201).json(payment);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
