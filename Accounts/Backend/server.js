const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const mongoose = require('mongoose');
const accountsAuthRoutes = require('./routes/accountsAuth');
const accountsEmployeeRoutes = require('./routes/accountsEmployees');
const AccountsEmployee = require('./models/AccountsEmployee');
const {
  requireAccountsEmployeeManagementAuth,
} = require('./middleware/accountsAuth');

const app = express();
const port = Number(process.env.PORT) || 5002;
const mongoUri = process.env.ACCOUNTS_MONGO_URI || process.env.MONGO_URI;

if (!mongoUri) {
  console.error('[Accounts] ACCOUNTS_MONGO_URI or MONGO_URI is required.');
  process.exit(1);
}

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.get('/health', (_req, res) => res.json({ status: 'ok', module: 'accounts' }));
app.use('/api/accounts/auth', accountsAuthRoutes);
app.use(
  '/api/accounts/employees',
  requireAccountsEmployeeManagementAuth,
  accountsEmployeeRoutes
);

mongoose.connect(mongoUri)
  .then(() => {
    return AccountsEmployee.init();
  })
  .then(() => {
    app.listen(port, '127.0.0.1', () => {
      console.log(`[Accounts] Backend listening on http://127.0.0.1:${port}`);
    });
  })
  .catch((error) => {
    console.error('[Accounts] Unable to connect to MongoDB:', error.message);
    process.exit(1);
  });
