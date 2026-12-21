const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const authRoutes = require('../routes/authRoutes');
const Customer = require('../models/Customer');
const {
  JWT_SECRET,
  authMiddleware,
  requirePermission,
  requireAnyPermission,
} = require('../middleware/authMiddleware');
const { getCustomerSummary } = require('../controllers/customerController');
const { getInventoryProductOptions } = require('../controllers/inventoryProductController');

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const createSalesToken = ({ role = 'employee', permissions = {} } = {}) => jwt.sign({
  id: role === 'admin' ? 'admin' : 'sales-employee-id',
  name: role === 'admin' ? 'Admin' : 'Sales Employee',
  role,
  permissions,
}, JWT_SECRET, { expiresIn: '1h' });

const authenticate = (token, req, res) => {
  req.method = 'GET';
  req.headers = { authorization: `Bearer ${token}` };
  let nextCalled = false;
  authMiddleware(req, res, () => {
    nextCalled = true;
  });
  return nextCalled;
};

const runPermission = (middleware, req, res) => {
  let nextCalled = false;
  middleware(req, res, () => {
    nextCalled = true;
  });
  return nextCalled;
};

test('Sales admin can pass the Sales Dashboard authentication and permission checks', () => {
  const req = {};
  const res = makeResponse();
  assert.equal(authenticate(createSalesToken({ role: 'admin' }), req, res), true);
  assert.equal(runPermission(requirePermission('dashboard'), req, res), true);
});

test('CRM Admin session endpoint accepts only a valid Admin session', async (context) => {
  const app = express();
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const endpoint = `http://127.0.0.1:${address.port}/api/auth/admin-session`;
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const adminResponse = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${createSalesToken({ role: 'admin' })}` },
  });
  assert.equal(adminResponse.status, 200);
  assert.equal((await adminResponse.json()).user.role, 'admin');

  const employeeResponse = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${createSalesToken()}` },
  });
  assert.equal(employeeResponse.status, 403);

  const invalidResponse = await fetch(endpoint, {
    headers: { Authorization: 'Bearer invalid.token.value' },
  });
  assert.equal(invalidResponse.status, 401);
});

test('Sales employee can pass permitted customer and quotation access checks', () => {
  const req = {};
  const res = makeResponse();
  const token = createSalesToken({
    permissions: {
      customers: { view: true },
      quotations: { create: true },
    },
  });
  assert.equal(authenticate(token, req, res), true);
  assert.equal(runPermission(requirePermission('customers'), req, res), true);
  assert.equal(runPermission(requireAnyPermission([
    { moduleName: 'quotations', action: 'view' },
    { moduleName: 'quotations', action: 'create' },
  ]), req, res), true);
});

test('Sales employee with quotation permission can load Inventory products through service auth', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  process.env.INVENTORY_API_URL = 'http://127.0.0.1:5000';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = 'test-service-secret-that-is-long-enough';
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:5000/api/products');
    assert.match(options.headers.Authorization, /^Bearer /);
    return { ok: true, json: async () => [] };
  };

  try {
    const req = {};
    const res = makeResponse();
    const token = createSalesToken({
      permissions: { quotations: { create: true } },
    });
    const quotationPermission = requireAnyPermission([
      { moduleName: 'quotations', action: 'view' },
      { moduleName: 'quotations', action: 'create' },
    ]);

    assert.equal(authenticate(token, req, res), true);
    assert.equal(runPermission(quotationPermission, req, res), true);
    await getInventoryProductOptions(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, []);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});

test('Sales employee without a module permission is denied', () => {
  const req = {};
  const res = makeResponse();
  assert.equal(authenticate(createSalesToken(), req, res), true);
  assert.equal(runPermission(requirePermission('customers'), req, res), false);
  assert.equal(res.statusCode, 403);
});

test('invalid Sales JWT is rejected as a Sales session error', () => {
  const req = {};
  const res = makeResponse();
  assert.equal(authenticate('malformed.jwt.token', req, res), false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'Session expired or invalid.');
});

test('Sales-authenticated employee can load customer summary without an Inventory identity', async () => {
  const originalCountDocuments = Customer.countDocuments;
  const counts = [8, 6, 2, 3];
  Customer.countDocuments = async () => counts.shift();

  try {
    const req = {
      query: {},
      headers: {},
      user: undefined,
      inventoryUser: undefined,
    };
    const res = makeResponse();
    const token = createSalesToken({
      permissions: { customers: { view: true } },
    });

    assert.equal(authenticate(token, req, res), true);
    assert.equal(runPermission(requirePermission('customers'), req, res), true);
    await getCustomerSummary(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data, {
      total: 8,
      active: 6,
      inactive: 2,
      newThisMonth: 3,
    });
  } finally {
    Customer.countDocuments = originalCountDocuments;
  }
});
