const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createHmac } = require('node:crypto');
const {
  JWT_SECRET,
  salesOrInventoryAuthMiddleware,
  requireSalesPermissionOrInventory,
} = require('../middleware/authMiddleware');

const createResponse = () => ({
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

const runMiddleware = (middleware, req) => {
  const res = createResponse();
  let nextCalled = false;
  middleware(req, res, () => {
    nextCalled = true;
  });
  return { req, res, nextCalled };
};

const createSalesToken = (permissions) => jwt.sign({
  id: 'sales-employee-id',
  role: 'employee',
  permissions,
}, JWT_SECRET, { expiresIn: '1h' });

const createInventoryToken = (secret) => {
  const payload = Buffer.from(JSON.stringify({
    exp: Date.now() + 60_000,
    role: 'employee',
    employeeId: 'inventory-employee-id',
  })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
};

test('Sales employee with module view permission can use Sales-only auth', () => {
  const token = createSalesToken({ customers: { view: true } });
  const req = { method: 'GET', headers: { authorization: `Bearer ${token}` } };

  const authentication = runMiddleware(salesOrInventoryAuthMiddleware, req);
  assert.equal(authentication.nextCalled, true);
  assert.equal(req.user.id, 'sales-employee-id');

  const permission = runMiddleware(requireSalesPermissionOrInventory('customers'), req);
  assert.equal(permission.nextCalled, true);
  assert.equal(permission.res.statusCode, 200);
});

test('Sales employee without the requested module permission is denied', () => {
  const token = createSalesToken({ suppliers: { view: false } });
  const req = { method: 'GET', headers: { authorization: `Bearer ${token}` } };

  const authentication = runMiddleware(salesOrInventoryAuthMiddleware, req);
  assert.equal(authentication.nextCalled, true);

  const permission = runMiddleware(requireSalesPermissionOrInventory('suppliers'), req);
  assert.equal(permission.nextCalled, false);
  assert.equal(permission.res.statusCode, 403);
});

test('existing Inventory session tokens remain accepted for Inventory clients', () => {
  const originalSecret = process.env.INVENTORY_AUTH_SECRET;
  const secret = 'inventory-auth-test-secret-that-is-long-enough';
  process.env.INVENTORY_AUTH_SECRET = secret;
  try {
    const token = createInventoryToken(secret);
    const req = { method: 'GET', headers: { authorization: `Bearer ${token}` } };
    const result = runMiddleware(salesOrInventoryAuthMiddleware, req);

    assert.equal(result.nextCalled, true);
    assert.equal(req.inventoryUser.employeeId, 'inventory-employee-id');
    const permission = runMiddleware(requireSalesPermissionOrInventory('customers'), req);
    assert.equal(permission.nextCalled, true);
  } finally {
    if (originalSecret === undefined) delete process.env.INVENTORY_AUTH_SECRET;
    else process.env.INVENTORY_AUTH_SECRET = originalSecret;
  }
});

test('missing credentials use the Sales authentication response', () => {
  const result = runMiddleware(salesOrInventoryAuthMiddleware, { headers: {} });

  assert.equal(result.nextCalled, false);
  assert.equal(result.res.statusCode, 401);
  assert.equal(result.res.body.message, 'Authentication required.');
});
