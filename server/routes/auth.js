const express = require('express');
const router  = express.Router();
const { db } = require('../db/database');

// Helper: get a single setting value
async function getSetting(key) {
  const result = await db.execute({ sql: 'SELECT value FROM settings WHERE key = ?', args: [key] });
  return result.rows[0] ? result.rows[0].value : '';
}

// Helper: set a single setting value
async function setSetting(key, value) {
  await db.execute({
    sql:  `INSERT INTO settings (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [key, String(value || '')],
  });
}

// GET /api/auth/status — check if an admin account has been configured
router.get('/status', async (req, res) => {
  try {
    const pin      = await getSetting('app_pin');
    const username = (await getSetting('app_username')) || 'Admin';
    res.json({
      isSetup: Boolean(pin && pin.length === 4),
      username,
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/auth/setup — initial setup of username & 4-digit PIN
router.post('/setup', async (req, res) => {
  try {
    const { username, pin } = req.body;
    if (!username || !username.trim()) {
      return res.status(400).json({ error: 'Username is required' });
    }
    if (!pin || pin.length !== 4) {
      return res.status(400).json({ error: '4-digit PIN is required' });
    }

    await setSetting('app_username', username.trim());
    await setSetting('app_pin', String(pin));

    res.json({
      success: true,
      message: 'Admin account configured successfully',
      username: username.trim(),
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/auth/login — verify PIN
router.post('/login', async (req, res) => {
  try {
    const { pin } = req.body;
    const savedPin = await getSetting('app_pin');
    const username = (await getSetting('app_username')) || 'Admin';

    if (!savedPin) {
      return res.status(400).json({ error: 'Admin account not set up yet', needsSetup: true });
    }

    if (String(pin) === String(savedPin)) {
      res.json({ success: true, username, token: 'sst_' + Date.now() });
    } else {
      res.status(401).json({ error: 'Incorrect PIN. Please try again.' });
    }
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/auth/reset — reset admin credentials
router.post('/reset', async (req, res) => {
  try {
    await setSetting('app_pin', '');
    await setSetting('app_username', '');
    res.json({ success: true, message: 'Admin profile reset successfully' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
