const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const AccountsEmployee = require('../models/AccountsEmployee');
const accountsAuthRoutes = require('../routes/accountsAuth');
const accountsEmployeeRoutes = require('../routes/accountsEmployees');
const {
  requireAccountsAuth,
  requireAccountsEmployeeManagementAuth,
} = require('../middleware/accountsAuth');

test('Accounts API creates employees, authenticates them, and keeps management admin-only', async (context) => {
  const previousEnvironment = {
    ACCOUNTS_AUTH_SECRET: process.env.ACCOUNTS_AUTH_SECRET,
    CRM_ADMIN_SESSION_URL: process.env.CRM_ADMIN_SESSION_URL,
  };
  process.env.ACCOUNTS_AUTH_SECRET = 'a'.repeat(48);
  process.env.CRM_ADMIN_SESSION_URL = 'http://sales.test/api/auth/admin-session';
  const originalFetch = global.fetch;

  const employees = new Map();
  const originalMethods = {
    create: AccountsEmployee.create,
    find: AccountsEmployee.find,
    findById: AccountsEmployee.findById,
    findByIdAndUpdate: AccountsEmployee.findByIdAndUpdate,
    findOne: AccountsEmployee.findOne,
  };

  AccountsEmployee.create = async (input) => {
    if (employees.has(input.email)) {
      const error = new Error('Duplicate email');
      error.code = 11000;
      throw error;
    }
    const employee = {
      ...input,
      _id: 'accounts-employee-1',
      id: 'accounts-employee-1',
      isActive: true,
      createdAt: new Date(),
    };
    employees.set(input.email, employee);
    return employee;
  };
  AccountsEmployee.find = () => ({
    sort: async () => Array.from(employees.values()),
  });
  AccountsEmployee.findOne = ({ email }) => ({
    select: async () => employees.get(email) || null,
  });
  AccountsEmployee.findById = async (id) => (
    Array.from(employees.values()).find((employee) => employee.id === id) || null
  );
  AccountsEmployee.findByIdAndUpdate = async (id, updates) => {
    const employee = Array.from(employees.values()).find((item) => item.id === id);
    if (!employee) return null;
    if (updates.email && updates.email !== employee.email) {
      if (employees.has(updates.email)) {
        const error = new Error('Duplicate email');
        error.code = 11000;
        throw error;
      }
      employees.delete(employee.email);
    }
    Object.assign(employee, updates);
    if (updates.email) employees.set(updates.email, employee);
    return employee;
  };

  const app = express();
  app.use(express.json());
  app.use('/api/accounts/auth', accountsAuthRoutes);
  app.use('/api/accounts/employees', requireAccountsEmployeeManagementAuth, accountsEmployeeRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const apiUrl = `http://127.0.0.1:${address.port}/api/accounts`;
  global.fetch = async (url, options) => {
    if (String(url).startsWith(apiUrl)) return originalFetch(url, options);
    if (options.headers.Authorization === 'Bearer sales.admin.token') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          authenticated: true,
          user: { id: 'admin', name: 'Admin', email: 'admin@synov.example', role: 'admin' },
        }),
      };
    }
    return { ok: false, status: 403, json: async () => ({}) };
  };

  context.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Object.assign(AccountsEmployee, originalMethods);
    global.fetch = originalFetch;
    Object.entries(previousEnvironment).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  });

  const request = (path, { token, ...options } = {}) => fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const adminToken = 'sales.admin.token';

  const create = await request('/employees', {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({
      employeeName: 'Accounts User',
      email: 'employee@accounts.example',
      password: 'employee-password',
    }),
  });
  assert.equal(create.status, 201);
  const created = await create.json();
  assert.equal(created.data.passwordHash, undefined);
  assert.match(employees.get('employee@accounts.example').passwordHash, /^\$2[aby]\$/);

  const duplicate = await request('/employees', {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({
      employeeName: 'Duplicate User',
      email: 'EMPLOYEE@ACCOUNTS.EXAMPLE',
      password: 'employee-password',
    }),
  });
  assert.equal(duplicate.status, 409);

  const employeeLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'employee@accounts.example', password: 'employee-password' }),
  });
  assert.equal(employeeLogin.status, 200);
  let { token: employeeToken } = await employeeLogin.json();

  const invalidLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'employee@accounts.example', password: 'wrong-password' }),
  });
  assert.equal(invalidLogin.status, 401);

  const employeeManagement = await request('/employees', { token: employeeToken });
  assert.equal(employeeManagement.status, 401);

  const employeeSession = await request('/auth/session', { token: employeeToken });
  assert.equal(employeeSession.status, 200);
  assert.equal((await employeeSession.json()).user.role, 'employee');

  const employeeList = await request('/employees', { token: adminToken });
  assert.equal(employeeList.status, 200);
  assert.equal((await employeeList.json()).data.length, 1);

  const update = await request('/employees/accounts-employee-1', {
    method: 'PUT',
    token: adminToken,
    body: JSON.stringify({
      email: 'updated@accounts.example',
      password: 'updated-password',
    }),
  });
  assert.equal(update.status, 200);
  assert.equal((await update.json()).data.email, 'updated@accounts.example');

  const updatedLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'updated@accounts.example', password: 'updated-password' }),
  });
  assert.equal(updatedLogin.status, 200);
  employeeToken = (await updatedLogin.json()).token;

  const deactivate = await request('/employees/accounts-employee-1/deactivate', {
    method: 'PATCH',
    token: adminToken,
  });
  assert.equal(deactivate.status, 200);
  const revokedSession = await request('/auth/session', { token: employeeToken });
  assert.equal(revokedSession.status, 401);
});
