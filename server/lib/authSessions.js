const {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} = require('crypto');

const sessions = new Map();
const sessionLifetimeMs = 12 * 60 * 60 * 1000;

function hashPin(pin, salt = randomBytes(16).toString('hex')) {
  return {
    salt,
    hash: scryptSync(String(pin), salt, 64).toString('hex'),
  };
}

function verifyPin(pin, salt, hash) {
  if (!salt || !hash || !/^[a-f\d]{128}$/i.test(hash)) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(String(pin), salt, expected.length);
  return timingSafeEqual(actual, expected);
}

function tokenDigest(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createSession(user) {
  const now = Date.now();
  for (const [digest, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(digest);
  }
  const token = randomBytes(32).toString('hex');
  sessions.set(tokenDigest(token), {
    ...user,
    expiresAt: now + sessionLifetimeMs,
  });
  return token;
}

function authenticateRequest(req, res, next) {
  const authorization = String(req.get('authorization') || '');
  const match = /^Bearer ([a-f\d]{64})$/i.exec(authorization);
  if (!match) return res.status(401).json({ error: 'Sign in to continue.', code: 'AUTH_REQUIRED' });

  const digest = tokenDigest(match[1]);
  const session = sessions.get(digest);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(digest);
    return res.status(401).json({ error: 'Your session expired. Please sign in again.', code: 'AUTH_EXPIRED' });
  }

  req.auth = { ...session };
  req.authTokenDigest = digest;
  return next();
}

function requireOwnerAdmin(req, res, next) {
  if (req.auth?.role !== 'Owner/Admin') {
    return res.status(403).json({ error: 'Only an Owner/Admin can perform this action.', code: 'ROLE_FORBIDDEN' });
  }
  return next();
}

function revokeSession(req) {
  if (req.authTokenDigest) sessions.delete(req.authTokenDigest);
}

function revokeStaffSessions(staffId) {
  for (const [digest, session] of sessions) {
    if (session.staffId === staffId) sessions.delete(digest);
  }
}

module.exports = {
  authenticateRequest,
  createSession,
  hashPin,
  requireOwnerAdmin,
  revokeSession,
  revokeStaffSessions,
  verifyPin,
};
