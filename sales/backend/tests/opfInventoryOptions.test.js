const test = require('node:test');
const assert = require('node:assert/strict');
const OPF = require('../models/OPF');
const Lead = require('../models/Lead');
const { getInventoryOPFOptions } = require('../controllers/opfController');

test('Inventory OPF details include every structured product row', async () => {
  const products = [
    { product: 'Product One', quantity: 1 },
    { product: 'Product Two', quantity: 2 },
  ];
  const originalFindById = OPF.findById;
  const originalLeadFindOne = Lead.findOne;
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  OPF.findById = () => ({
    select(fields) {
      assert.match(fields, /\bproducts\b/);
      return {
        lean: async () => ({
          _id: 'opf-id',
          opfNo: 'OPF-001',
          transactionType: 'Rent',
          products,
        }),
      };
    },
  });
  Lead.findOne = () => ({
    select: () => ({ lean: async () => null }),
  });

  try {
    await getInventoryOPFOptions({ params: { id: 'opf-id' }, query: {} }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.data.products, products);
  } finally {
    OPF.findById = originalFindById;
    Lead.findOne = originalLeadFindOne;
  }
});

test('Inventory OPF lookup by number includes its product rows', async () => {
  const products = [
    { product: 'Product Three', quantity: 3 },
    { product: 'Product Four', quantity: 4 },
  ];
  const originalFind = OPF.find;
  const originalCountDocuments = OPF.countDocuments;
  const originalLeadFind = Lead.find;
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let selectedFields = '';

  OPF.find = (query) => {
    assert.equal(query.opfNo.test('OPF-002'), true);
    assert.ok(query.$or.some((condition) => condition['products.product']?.test('Product Three')));
    return {
      select(fields) {
        selectedFields = fields;
        return {
          sort: () => ({
            skip: () => ({
              limit: () => ({
                lean: async () => [{
                  _id: 'opf-two-id',
                  opfNo: 'OPF-002',
                  transactionType: 'Sold',
                  products,
                }],
              }),
            }),
          }),
        };
      },
    };
  };
  OPF.countDocuments = async () => 1;
  Lead.find = () => ({
    select: () => ({ lean: async () => [] }),
  });

  try {
    await getInventoryOPFOptions({ params: {}, query: { opfNo: 'OPF-002', product: 'Product Three' } }, response);
    assert.equal(response.statusCode, 200);
    assert.match(selectedFields, /\bproducts\b/);
    assert.deepEqual(response.body.data[0].products, products);
  } finally {
    OPF.find = originalFind;
    OPF.countDocuments = originalCountDocuments;
    Lead.find = originalLeadFind;
  }
});
