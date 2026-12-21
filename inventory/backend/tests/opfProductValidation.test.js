import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDeliveryChallanOpfProducts } from '../src/services/opfProductValidation.js';

const makeResponse = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
});

const originalFetch = globalThis.fetch;
const opfFields = { opfId: 'opf-id', opfNo: 'OPF-001' };

test('OPF validation accepts every product in the selected multi-product OPF', async () => {
  globalThis.fetch = async (url, options) => {
    assert.match(url, /\/opf\/inventory-options\/opf-id$/);
    assert.equal(options.headers.Authorization, 'Bearer inventory-token');
    return makeResponse({
      success: true,
      data: {
        opfNo: 'OPF-001',
        products: [{ product: 'Product One' }, { product: 'Product Two' }],
      },
    });
  };

  try {
    await validateDeliveryChallanOpfProducts({
      fields: opfFields,
      items: [{ productName: 'Product One' }, { productName: 'Product Two' }],
      authorization: 'Bearer inventory-token',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OPF validation does not accept a product belonging to a different OPF', async () => {
  globalThis.fetch = async (url) => {
    assert.match(url, /\/opf\/inventory-options\/different-opf-id$/);
    return makeResponse({
      success: true,
      data: {
        opfNo: 'OPF-002',
        products: [{ product: 'Product Three' }],
      },
    });
  };

  try {
    await assert.rejects(
      validateDeliveryChallanOpfProducts({
        fields: { ...opfFields, opfId: 'different-opf-id', opfNo: 'OPF-002' },
        items: [{ productName: 'Product One' }],
      }),
      { message: 'The selected product is not available in this OPF.' }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OPF validation rejects a mismatched customer header', async () => {
  globalThis.fetch = async () => makeResponse({
    success: true,
    data: {
      opfNo: 'OPF-001',
      customerName: 'OPF Customer',
      customerId: 'opf-customer-id',
      transactionType: 'Rent',
      contactPerson: 'OPF Contact',
      customerPONo: 'PO-001',
      products: [{ product: 'Product One' }],
    },
  });

  try {
    await assert.rejects(
      validateDeliveryChallanOpfProducts({
        fields: {
          ...opfFields,
          customerName: 'Different Customer',
          customerId: 'different-customer-id',
          transactionType: 'Sold',
          contactPerson: 'Different Contact',
          poNo: 'PO-002',
        },
        items: [{ productName: 'Product One' }],
      }),
      { message: 'The selected customer does not match the selected OPF.' }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OPF validation resolves legacy challans by OPF number', async () => {
  globalThis.fetch = async (url) => {
    assert.match(url, /opfNo=OPF-001/);
    return makeResponse({
      success: true,
      data: [{ opfNo: 'OPF-001', products: [{ product: 'Product One' }] }],
    });
  };

  try {
    await validateDeliveryChallanOpfProducts({
      fields: { opfId: '', opfNo: 'OPF-001' },
      items: [{ productName: 'Product One' }],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
