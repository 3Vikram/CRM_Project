const { createHmac, timingSafeEqual } = require('node:crypto');
const AccountsEmployee = require('../models/AccountsEmployee');

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

function getAuthConfig() {
  return {
    secret: process.env.ACCOUNTS_AUTH_SECRET,
  };
}

function isConfigured(config = getAuthConfig()) {
  return Boolean(config.secret && config.secret.length >= 32);
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function signPayload(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function createAccountsToken(secret, claims) {
  const payload = Buffer.from(JSON.stringify({
    ...claims,
    exp: Date.now() + SESSION_DURATION_MS,
  })).toString('base64url');
  return `${payload}.${signPayload(payload, secret)}`;
}

function getAccountsTokenClaims(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;

  const expected = signPayload(payload, secret);
  if (!safeEqual(signature, expected)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Number.isFinite(claims.exp) || claims.exp <= now) return null;
    if (claims.role !== 'employee' || !claims.employeeId) return null;
    return claims;
  } catch {
    return null;
  }
}

function getBearerToken(req) {
  const authorization = req.get('authorization') || '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
}

function requireConfiguredAuth(res, config) {
  if (isConfigured(config)) return true;
  res.status(503).json({ error: 'Accounts sign-in is not configured. Contact your administrator.' });
  return false;
}

async function requireAccountsAuth(req, res, next) {
  const config = getAuthConfig();
  if (!requireConfiguredAuth(res, config)) return;

  const claims = getAccountsTokenClaims(getBearerToken(req), config.secret);
  if (!claims) return res.status(401).json({ error: 'Accounts sign-in required.' });

  if (claims.role === 'employee') {
    try {
      const employee = await AccountsEmployee.findById(claims.employeeId);
      if (!employee?.isActive) return res.status(401).json({ error: 'Accounts sign-in required.' });
      req.accountsUser = {
        id: employee.id,
        name: employee.employeeName,
        email: employee.email,
        role: 'employee',
      };
    } catch (error) {
      console.error('[Accounts] Unable to verify employee session:', error.message);
      return res.status(500).json({ error: 'Unable to verify Accounts session.' });
    }
  }

  return next();
}

async function requireAccountsEmployeeManagementAuth(req, res, next) {
  const token = getBearerToken(req);
  if (!token || token.split('.').length !== 3) {
    return res.status(401).json({ error: 'CRM administrator sign-in required.' });
  }

  const url = process.env.CRM_ADMIN_SESSION_URL
    || 'http://127.0.0.1:5001/api/auth/admin-session';
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3000),
    });
    if (response.status === 401) {
      return res.status(401).json({ error: 'CRM administrator sign-in required.' });
    }
    if (response.status === 403) {
      return res.status(403).json({ error: 'CRM administrator access required.' });
    }
    if (!response.ok) {
      return res.status(503).json({ error: 'Unable to verify CRM administrator session.' });
    }

    const data = await response.json();
    if (!data.authenticated || data.user?.role !== 'admin') {
      return res.status(403).json({ error: 'CRM administrator access required.' });
    }
    req.accountsUser = {
      id: data.user.id,
      name: data.user.name || 'Admin',
      email: data.user.email || '',
      role: 'admin',
    };
    return next();
  } catch (error) {
    console.error('[Accounts] CRM Admin session verification failed:', error.message);
    return res.status(503).json({ error: 'Unable to verify CRM administrator session.' });
  }
}

module.exports = {
  createAccountsToken,
  getAccountsTokenClaims,
  getAuthConfig,
  getBearerToken,
  isConfigured,
  requireAccountsAuth,
  requireAccountsEmployeeManagementAuth,
  requireConfiguredAuth,
  safeEqual,
};
