import test from 'node:test';
import assert from 'node:assert/strict';
import { requireInventoryAdmin } from '../src/routes/inventoryAuth.js';

function createRequest(token) {
  return {
    get(header) {
      return header.toLowerCase() === 'authorization' ? `Bearer ${token}` : '';
    },
  };
}

function createResponse() {
  return {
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
  };
}

test('Inventory employee management accepts a verified CRM Admin session only', async (context) => {
  const previousUrl = process.env.CRM_ADMIN_SESSION_URL;
  const previousFetch = global.fetch;
  process.env.CRM_ADMIN_SESSION_URL = 'http://sales.test/api/auth/admin-session';
  global.fetch = async (url, options) => {
    assert.equal(url, process.env.CRM_ADMIN_SESSION_URL);
    assert.equal(options.headers.Authorization, 'Bearer sales.admin.token');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        authenticated: true,
        user: { id: 'admin', name: 'Admin', email: 'admin@synov.example', role: 'admin' },
      }),
    };
  };

  context.after(() => {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.CRM_ADMIN_SESSION_URL;
    else process.env.CRM_ADMIN_SESSION_URL = previousUrl;
  });

  const req = createRequest('sales.admin.token');
  const res = createResponse();
  let nextCalled = false;
  await requireInventoryAdmin(req, res, () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.equal(req.inventoryUser.role, 'admin');
});

test('Inventory employee sessions cannot manage Inventory employees', async () => {
  const previousSecret = process.env.INVENTORY_AUTH_SECRET;
  const previousEmail = process.env.INVENTORY_LOGIN_EMAIL;
  const previousPassword = process.env.INVENTORY_LOGIN_PASSWORD;
  process.env.INVENTORY_AUTH_SECRET = 'inventory-test-secret-that-is-long-enough';
  process.env.INVENTORY_LOGIN_EMAIL = 'admin@inventory.example';
  process.env.INVENTORY_LOGIN_PASSWORD = 'inventory-password';
  const payload = Buffer.from(JSON.stringify({
    role: 'employee',
    employeeId: 'employee-1',
    exp: Date.now() + 60_000,
  })).toString('base64url');
  const { createHmac } = await import('node:crypto');
  const signature = createHmac('sha256', process.env.INVENTORY_AUTH_SECRET)
    .update(payload)
    .digest('base64url');
  const res = createResponse();
  let nextCalled = false;

  try {
    await requireInventoryAdmin(
      createRequest(`${payload}.${signature}`),
      res,
      () => { nextCalled = true; }
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  } finally {
    if (previousSecret === undefined) delete process.env.INVENTORY_AUTH_SECRET;
    else process.env.INVENTORY_AUTH_SECRET = previousSecret;
    if (previousEmail === undefined) delete process.env.INVENTORY_LOGIN_EMAIL;
    else process.env.INVENTORY_LOGIN_EMAIL = previousEmail;
    if (previousPassword === undefined) delete process.env.INVENTORY_LOGIN_PASSWORD;
    else process.env.INVENTORY_LOGIN_PASSWORD = previousPassword;
  }
});
