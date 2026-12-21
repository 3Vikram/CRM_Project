const express = require('express');
const AccountsEmployee = require('../models/AccountsEmployee');
const {
  createAccountsToken,
  getAuthConfig,
  getBearerToken,
  getAccountsTokenClaims,
  requireAccountsAuth,
  requireConfiguredAuth,
} = require('../middleware/accountsAuth');
const { verifyAccountsPassword } = require('../utils/accountsEmployeePassword');

const router = express.Router();

router.post('/login', async (req, res) => {
  const config = getAuthConfig();
  if (!requireConfiguredAuth(res, config)) return;

  const email = typeof req.body?.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  try {
    const employee = await AccountsEmployee.findOne({ email }).select('+passwordHash');
    const validPassword = employee?.isActive
      ? await verifyAccountsPassword(password, employee.passwordHash)
      : false;

    if (!employee || !validPassword) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = createAccountsToken(process.env.ACCOUNTS_AUTH_SECRET, {
      role: 'employee',
      employeeId: employee.id,
    });
    return res.json({
      token,
      user: {
        id: employee.id,
        name: employee.employeeName,
        email: employee.email,
        role: 'employee',
      },
    });
  } catch (error) {
    console.error('[Accounts] Unable to sign in:', error.message);
    return res.status(500).json({ error: 'Unable to sign in. Please try again.' });
  }
});

router.get('/session', requireAccountsAuth, (req, res) => {
  return res.json({ authenticated: true, user: req.accountsUser });
});

router.post('/logout', (req, res) => {
  const config = getAuthConfig();
  if (!requireConfiguredAuth(res, config)) return;
  const claims = getAccountsTokenClaims(getBearerToken(req), config.secret);
  if (!claims) return res.status(401).json({ error: 'Accounts sign-in required.' });
  return res.status(204).end();
});

module.exports = router;
