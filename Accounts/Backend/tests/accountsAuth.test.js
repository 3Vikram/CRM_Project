const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createAccountsToken,
  getAccountsTokenClaims,
} = require('../middleware/accountsAuth');
const {
  hashAccountsPassword,
  verifyAccountsPassword,
} = require('../utils/accountsEmployeePassword');

test('Accounts session tokens are signed, scoped, and expire', () => {
  const secret = 'a'.repeat(32);
  const token = createAccountsToken(secret, { role: 'employee', employeeId: 'employee-1' });
  const adminToken = createAccountsToken(secret, { role: 'admin', email: 'admin@example.com' });

  assert.deepEqual(getAccountsTokenClaims(token, secret).role, 'employee');
  assert.equal(getAccountsTokenClaims(adminToken, secret), null);
  assert.equal(getAccountsTokenClaims(token, 'b'.repeat(32)), null);
  assert.equal(getAccountsTokenClaims(token, secret, Date.now() + (9 * 60 * 60 * 1000)), null);
});

test('employee passwords are stored as bcrypt hashes and verified', async () => {
  const passwordHash = await hashAccountsPassword('secure-pass-123');

  assert.match(passwordHash, /^\$2[aby]\$/);
  assert.equal(passwordHash.includes('secure-pass-123'), false);
  assert.equal(await verifyAccountsPassword('secure-pass-123', passwordHash), true);
  assert.equal(await verifyAccountsPassword('incorrect-pass', passwordHash), false);
});
