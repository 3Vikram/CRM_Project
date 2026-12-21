const bcrypt = require('bcryptjs');

const SALT_ROUNDS = 12;

async function hashAccountsPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

async function verifyAccountsPassword(password, passwordHash) {
  if (!passwordHash || !/^\$2[aby]\$/.test(passwordHash)) return false;
  return bcrypt.compare(password, passwordHash);
}

module.exports = { hashAccountsPassword, verifyAccountsPassword };
