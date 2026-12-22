const express = require('express');
const router  = express.Router();
const { readState, updateState } = require('../lib/jsonStore');

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

async function getApiKey() {
  const state = await readState();
  const savedKey = String(state.settings.fast2sms_api_key || '').trim();
  if (savedKey) return { apiKey: savedKey, source: 'settings' };
  const environmentKey = String(process.env.FAST2SMS_API_KEY || '').trim();
  return environmentKey
    ? { apiKey: environmentKey, source: 'environment' }
    : { apiKey: '', source: null };
}

// GET /api/sms/config — check if Fast2SMS key is present & fetch wallet balance
router.get('/config', async (req, res) => {
  let config;
  try {
    config = await getApiKey();
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
  const { apiKey, source } = config;
  if (!apiKey) {
    return res.json({
      hasKey: false,
      maskedKey: '',
      walletBalance: null,
      keySource: null,
      credentialValid: null,
      validationMessage: '',
    });
  }

  const maskedKey = apiKey.length > 8
    ? apiKey.slice(0, 4) + '...' + apiKey.slice(-4)
    : '***';

  let walletBalance = null;
  let credentialValid = null;
  let validationMessage = '';
  try {
    const response = await fetch('https://www.fast2sms.com/dev/wallet', {
      headers: { authorization: apiKey },
    });
    const data = await response.json().catch(() => null);
    const providerMessage = Array.isArray(data?.message)
      ? data.message.join(', ')
      : String(data?.message || '');
    const rejectedKey = response.status === 401
      || response.status === 403
      || /invalid authentication|invalid api key|unauthori[sz]ed/i.test(providerMessage);

    if (rejectedKey) {
      credentialValid = false;
      validationMessage = 'Fast2SMS rejected this API key. Replace it in SMS Settings before sending bills.';
    } else if (response.ok && data && data.return !== false) {
      credentialValid = true;
      walletBalance = data?.wallet !== undefined ? data.wallet : null;
    } else {
      validationMessage = 'Could not verify the Fast2SMS API key. Check your connection and gateway settings.';
    }
  } catch (err) {
    console.error('Fast2SMS balance check error:', err.message);
    validationMessage = 'Could not verify the Fast2SMS API key. Check your connection and gateway settings.';
  }

  res.json({
    hasKey: true,
    maskedKey,
    walletBalance,
    keySource: source,
    credentialValid,
    validationMessage,
  });
});

// POST /api/sms/config — save Fast2SMS API key
router.post('/config', async (req, res) => {
  const { apiKey } = req.body;
  if (!apiKey || !apiKey.trim()) {
    return res.status(400).json({ error: 'API key is required' });
  }

  try {
    await updateState(state => { state.settings.fast2sms_api_key = apiKey.trim(); });
    res.json({ success: true, message: 'Fast2SMS API key saved successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/sms/send — send direct SMS to Indian mobile number
router.post('/send', async (req, res) => {
  const { phone, message } = req.body;
  if (!String(phone || '').trim()) {
    return res.status(400).json({ error: 'Customer phone number is required' });
  }
  const smsMessage = typeof message === 'string' ? message.trim() : '';
  if (!smsMessage) {
    return res.status(400).json({ error: 'Message content is required' });
  }

  const cleanPhone = normalizePhone(phone);
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number' });
  }

  if (req.auth.role === 'Trainer') {
    try {
      const state = await readState();
      const assignedMember = state.members.some(member =>
        !member.deletedAt
        && member.trainerId === req.auth.trainerId
        && normalizePhone(member.phone) === cleanPhone);
      if (!assignedMember) {
        return res.status(403).json({ error: 'Trainers can message only their assigned members.' });
      }
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  let config;
  try {
    config = await getApiKey();
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
  const { apiKey } = config;
  if (!apiKey) {
    return res.status(400).json({
      error: 'Fast2SMS API Key is not configured. Please add your key in SMS Settings.',
      needsConfig: true,
    });
  }

  try {
    const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        'authorization': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'q',
        message: smsMessage,
        language: [...smsMessage].some(character => character.codePointAt(0) > 127) ? 'unicode' : 'english',
        flash: 0,
        numbers: cleanPhone,
      }),
    });

    const data = await response.json().catch(() => null);

    if (response.ok && (data?.return === true || data?.status_code === 200)) {
      return res.json({
        success: true,
        message: `SMS sent successfully to +91 ${cleanPhone}!`,
        requestId: data?.request_id,
      });
    } else {
      const errMsg = Array.isArray(data?.message)
        ? data.message.join(', ')
        : (data?.message || (response.ok ? 'Fast2SMS returned an invalid response.' : `Provider returned HTTP ${response.status}`));
      if (/invalid authentication|invalid api key|unauthori[sz]ed/i.test(String(errMsg))) {
        return res.status(401).json({
          error: 'Fast2SMS rejected the API key. Replace it in SMS Settings, then retry.',
          code: 'FAST2SMS_INVALID_KEY',
        });
      }
      return res.status(400).json({ error: `Fast2SMS Error: ${errMsg}` });
    }
  } catch (err) {
    console.error('Fast2SMS send error:', err);
    return res.status(500).json({ error: `Server error sending SMS: ${err.message}` });
  }
});

module.exports = router;
