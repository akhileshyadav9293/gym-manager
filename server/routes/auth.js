const express = require('express');
const { readState, updateState } = require('../lib/jsonStore');
const {
  authenticateRequest,
  createSession,
  hashPin,
  requireOwnerAdmin,
  revokeSession,
  verifyPin,
} = require('../lib/authSessions');

const router = express.Router();
const loginAttempts = new Map();
const maxAttempts = 5;
const lockoutMs = 15 * 60 * 1000;
const staffRoles = ['Owner/Admin', 'Manager', 'Front Desk', 'Trainer', 'Accountant'];

function isConfigured(settings) {
  return Boolean(settings.app_pinHash || settings.app_pin);
}

function accountUser(username, role, staffId = null, trainerId = null, displayName = username) {
  return { username, displayName, role, staffId, trainerId };
}

function recordLoginFailure(key) {
  const now = Date.now();
  const attempt = loginAttempts.get(key);
  if (!attempt || now >= attempt.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + lockoutMs });
    return;
  }
  attempt.count += 1;
}

function clearLoginFailure(key) {
  loginAttempts.delete(key);
}

router.get('/status', async (req, res) => {
  try {
    const state = await readState();
    res.json({
      isSetup: isConfigured(state.settings),
      username: state.settings.app_username || 'Admin',
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/setup', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const pin = String(req.body?.pin || '');
  if (!username || username.length > 50) {
    return res.status(400).json({ error: 'Username is required and must be 50 characters or fewer' });
  }
  if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'Use a 4-digit PIN' });

  try {
    const credentials = hashPin(pin);
    const created = await updateState(state => {
      if (isConfigured(state.settings)) return 'configured';
      if (state.staff.some(staff =>
        String(staff.loginUsername || '').toLowerCase() === username.toLowerCase())) return 'username-taken';
      state.settings.app_username = username;
      state.settings.app_pinHash = credentials.hash;
      state.settings.app_pinSalt = credentials.salt;
      state.settings.app_pin = '';
      return 'created';
    });
    if (created === 'configured') return res.status(409).json({ error: 'The Owner/Admin account is already set up. Sign in instead.' });
    if (created === 'username-taken') return res.status(409).json({ error: 'That username is already in use by a staff account.' });

    const user = accountUser(username, 'Owner/Admin');
    res.status(201).json({ success: true, ...user, token: createSession(user) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/login', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const pin = String(req.body?.pin || '');
  if (!username || username.length > 50 || !/^\d{4}$/.test(pin)) {
    return res.status(400).json({ error: 'Enter a valid username and 4-digit PIN' });
  }

  const key = `${req.ip || 'unknown'}:${username.toLowerCase()}`;
  const attempt = loginAttempts.get(key);
  if (attempt && Date.now() < attempt.resetAt && attempt.count >= maxAttempts) {
    return res.status(429).json({ error: 'Too many failed sign-in attempts. Try again in 15 minutes.' });
  }

  try {
    const state = await readState();
    const adminName = String(state.settings.app_username || 'Admin');
    let user = null;
    if (username.toLowerCase() === adminName.toLowerCase()) {
      const validAdminPin = state.settings.app_pinHash
        ? verifyPin(pin, state.settings.app_pinSalt, state.settings.app_pinHash)
        : String(state.settings.app_pin || '') === pin;
      if (validAdminPin) {
        user = accountUser(adminName, 'Owner/Admin');
        if (!state.settings.app_pinHash) {
          const credentials = hashPin(pin);
          await updateState(current => {
            current.settings.app_pinHash = credentials.hash;
            current.settings.app_pinSalt = credentials.salt;
            current.settings.app_pin = '';
          });
        }
      }
    } else {
      const staff = state.staff.find(item =>
        String(item.loginUsername || '').toLowerCase() === username.toLowerCase()
        && String(item.status || '').toLowerCase() === 'active'
        && staffRoles.includes(item.role)
        && verifyPin(pin, item.loginPinSalt, item.loginPinHash));
      if (staff) user = accountUser(staff.loginUsername, staff.role, staff.id, staff.trainerId || null, staff.name);
    }

    if (!user) {
      recordLoginFailure(key);
      return res.status(401).json({ error: 'Incorrect username or PIN.' });
    }
    clearLoginFailure(key);
    res.json({ success: true, ...user, token: createSession(user) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/logout', authenticateRequest, (req, res) => {
  revokeSession(req);
  res.json({ success: true });
});

router.post('/reset', authenticateRequest, requireOwnerAdmin, async (req, res) => {
  const pin = String(req.body?.pin || '');
  if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'Use a 4-digit PIN' });
  try {
    const credentials = hashPin(pin);
    await updateState(state => {
      state.settings.app_pinHash = credentials.hash;
      state.settings.app_pinSalt = credentials.salt;
      state.settings.app_pin = '';
    });
    revokeSession(req);
    res.json({ success: true, message: 'Owner/Admin PIN updated. Sign in again.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
