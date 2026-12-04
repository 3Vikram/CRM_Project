const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { getInventoryProductOptions } = require('../controllers/inventoryProductController');

const makeResponse = () => ({
  statusCode: 200,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('fetches active products from the Inventory Products API with service authentication', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  const secret = 'a'.repeat(40);
  process.env.INVENTORY_API_URL = 'http://127.0.0.1:5000';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = secret;
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:5000/api/products');
    const token = options.headers.Authorization.slice('Bearer '.length);
    const [payload, signature] = token.split('.');
    assert.equal(signature, createHmac('sha256', secret).update(payload).digest('base64url'));
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    assert.ok(claims.exp > Date.now());
    assert.equal(claims.service, 'sales-quotation-products');
    assert.equal(claims.audience, 'inventory-api');
    assert.equal(claims.scope, 'products:read');

    return {
      ok: true,
      json: async () => [
        {
          _id: 'inventory-product-1',
          productName: 'Hydraulic Lift',
          description: 'Workshop lift',
          productModel: 'HL-100',
          vendorName: 'Lift Supplier',
          defaultPrice: 120,
          price: 180,
          hsnSac: '8425',
          gst: '18%',
          documents: { fileName: 'spec.pdf', fileUrl: '/uploads/products/spec.pdf' },
          isActive: true,
        },
        { _id: 'inactive-product', productName: 'Inactive', isActive: false },
        { _id: 'empty-name', productName: '  ', isActive: true },
      ],
    };
  };

  try {
    const response = makeResponse();
    await getInventoryProductOptions({}, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, [{
      id: 'inventory-product-1',
      productName: 'Hydraulic Lift',
      description: 'Workshop lift',
      productModel: 'HL-100',
      vendorName: 'Lift Supplier',
      defaultPrice: 120,
      price: 180,
      hsnSac: '8425',
      gst: '18%',
      documents: {
        fileName: 'spec.pdf',
        fileUrl: '/uploads/products/spec.pdf',
        uploadedAt: null,
      },
      isActive: true,
    }]);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});

test('rejects Inventory API URLs that are not plain origins', async () => {
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  process.env.INVENTORY_API_URL = 'http://127.0.0.1:5000/api';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = 'd'.repeat(40);

  try {
    const response = makeResponse();
    await getInventoryProductOptions({}, response);

    assert.equal(response.statusCode, 503);
    assert.equal(response.body.message, 'Inventory API URL is invalid.');
  } finally {
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});

test('returns a configuration error for malformed Inventory API URLs', async () => {
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  process.env.INVENTORY_API_URL = 'not-a-url';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = 'f'.repeat(40);

  try {
    const response = makeResponse();
    await getInventoryProductOptions({}, response);

    assert.equal(response.statusCode, 503);
    assert.equal(response.body.message, 'Inventory API URL is invalid.');
  } finally {
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});

test('returns an actionable error when Inventory responds with a server error', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  process.env.INVENTORY_API_URL = 'http://127.0.0.1:5000';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = 'e'.repeat(40);
  global.fetch = async () => ({ ok: false, status: 500 });

  try {
    const response = makeResponse();
    await getInventoryProductOptions({}, response);

    assert.equal(response.statusCode, 502);
    assert.match(response.body.message, /Inventory backend and its database connection/);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});

test('returns an actionable error when the Inventory API cannot be reached', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  process.env.INVENTORY_API_URL = 'http://127.0.0.1:5000';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = 'b'.repeat(40);
  global.fetch = async () => {
    throw new TypeError('connect ECONNREFUSED');
  };

  try {
    const response = makeResponse();
    await getInventoryProductOptions({}, response);

    assert.equal(response.statusCode, 502);
    assert.match(response.body.message, /Inventory API is available/);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});

test('identifies rejected Inventory service credentials', async () => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.INVENTORY_API_URL;
  const originalSecret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  process.env.INVENTORY_API_URL = 'http://127.0.0.1:5000';
  process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = 'c'.repeat(40);
  global.fetch = async () => ({ ok: false, status: 401 });

  try {
    const response = makeResponse();
    await getInventoryProductOptions({}, response);

    assert.equal(response.statusCode, 502);
    assert.match(response.body.message, /INVENTORY_PRODUCTS_SERVICE_SECRET/);
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.INVENTORY_API_URL;
    else process.env.INVENTORY_API_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
    else process.env.INVENTORY_PRODUCTS_SERVICE_SECRET = originalSecret;
  }
});
