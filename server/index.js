const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors    = require('cors');

const { initializeLocalData, dataFile } = require('./lib/jsonStore');
const { authenticateRequest } = require('./lib/authSessions');
const { authorizeApiRequest } = require('./lib/roleAccess');

const app  = express();
const PORT = process.env.PORT || 3001;
const fs = require('fs');
const distPath = path.join(__dirname, '..', 'dist');
const hasDist  = fs.existsSync(distPath);
const isProd   = process.env.NODE_ENV === 'production' || hasDist;
const apiStartedAt = Date.now();
const apiSourceFiles = [
  __filename,
  require.resolve('./routes/auth'),
  require.resolve('./routes/gymJson'),
  require.resolve('./routes/gymStaffJson'),
  require.resolve('./routes/gymDietPlansJson'),
  require.resolve('./routes/sms'),
  require.resolve('./lib/authSessions'),
  require.resolve('./lib/roleAccess'),
];

function apiSourceIsStale() {
  return apiSourceFiles.some(file => fs.statSync(file).mtimeMs > apiStartedAt);
}

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ─── API Routes ───────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    env: process.env.NODE_ENV || 'production',
    timestamp: new Date().toISOString(),
    apiCodeVersion: 1,
    sourceStale: apiSourceIsStale(),
  });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api', authenticateRequest, authorizeApiRequest);
app.use('/api/expenses',   require('./routes/expenses'));
app.use('/api/payments',   require('./routes/payments'));
app.use('/api/sms',        require('./routes/sms'));
app.use('/api/gym',        require('./routes/gymJson'));

app.use('/api', (req, res) => {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
});

// ─── Serve React build (production) ──────────────────────────────────────────
if (hasDist) {
  app.use(express.static(distPath));
  // SPA fallback — all non-API routes serve index.html
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
  });
}

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

// ─── Init local JSON storage then Start ──────────────────────────────────────
initializeLocalData()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`✅ Gym Management running on http://localhost:${PORT}`);
      console.log(`   Local JSON data: ${dataFile}`);
      if (isProd) console.log(`   Open this URL in your browser to use the app.`);
      else console.log(`   Dev mode — frontend served by Vite on port 5173`);
    });
  })
  .catch((err) => {
    console.error('❌ Failed to initialize local JSON storage:', err.message);
    process.exit(1);
  });
