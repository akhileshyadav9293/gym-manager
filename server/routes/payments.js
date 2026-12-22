const express = require('express');
const router  = express.Router();
const { randomUUID } = require('crypto');
const { readState, updateState } = require('../lib/jsonStore');

// GET /api/payments
router.get('/', async (req, res) => {
  try {
    const state = await readState();
    res.json([...state.membershipPayments].sort((a, b) => String(b.date).localeCompare(String(a.date))));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/payments/customer/:customerId
router.get('/customer/:customerId', async (req, res) => {
  try {
    const state = await readState();
    res.json(state.membershipPayments
      .filter(payment => payment.customerId === req.params.customerId)
      .sort((a, b) => String(b.date).localeCompare(String(a.date))));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/payments
router.post('/', async (req, res) => {
  try {
    const payment = {
      id:          randomUUID(),
      customerId:  req.body.customerId || '',
      amount:      Number(req.body.amount) || 0,
      date:        req.body.date || new Date().toISOString(),
      description: req.body.description || '',
      createdAt:   new Date().toISOString(),
    };
    await updateState(state => { state.membershipPayments.push(payment); });
    res.status(201).json(payment);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
