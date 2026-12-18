const express = require('express');
const router  = express.Router();
const { db, toArr } = require('../db/database');

// ─── GET /api/deliveries/month/:prefix ───────────────────────────────────────
router.get('/month/:prefix', async (req, res) => {
  try {
    const result = await db.execute({
      sql:  'SELECT * FROM deliveries WHERE date LIKE ?',
      args: [req.params.prefix + '%'],
    });
    // Convert flat array → { date: { customerId: { lunch, dinner } } }
    const map = {};
    for (const row of result.rows) {
      if (!map[row.date]) map[row.date] = {};
      map[row.date][row.customerId] = { lunch: !!row.lunch, dinner: !!row.dinner };
    }
    res.json(map);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── GET /api/deliveries/:date ────────────────────────────────────────────────
router.get('/:date', async (req, res) => {
  try {
    const result = await db.execute({
      sql:  'SELECT * FROM deliveries WHERE date = ?',
      args: [req.params.date],
    });
    const map = {};
    for (const row of result.rows) {
      map[row.customerId] = { lunch: !!row.lunch, dinner: !!row.dinner };
    }
    res.json(map);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── PUT /api/deliveries/:date ────────────────────────────────────────────────
router.put('/:date', async (req, res) => {
  try {
    const { date } = req.params;
    const deliveriesMap = req.body; // { customerId: { lunch, dinner } }

    // Use batch for atomic upserts
    const statements = Object.entries(deliveriesMap).map(([customerId, val]) => ({
      sql: `INSERT INTO deliveries (date, customerId, lunch, dinner)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(date, customerId) DO UPDATE SET
              lunch  = excluded.lunch,
              dinner = excluded.dinner`,
      args: [date, customerId, val.lunch ? 1 : 0, val.dinner ? 1 : 0],
    }));

    if (statements.length > 0) {
      await db.batch(statements, 'write');
    }

    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
