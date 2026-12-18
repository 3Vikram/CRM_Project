const test = require('node:test');
const assert = require('node:assert/strict');
const OPF = require('../models/OPF');
const { _normalizeOPFProducts } = require('../controllers/opfController');

test('OPF product normalization keeps every row and mirrors the first row to legacy fields', () => {
  const payload = {
    products: [
      {
        supplierName: 'Supplier One',
        supplierContactPerson: 'Contact One',
        product: 'Product One',
        description: 'First description',
        quantity: '2',
        unitPrice: '125.50',
        vendorPrice: '100',
        tax: 'IGST 18%',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      },
      {
        supplierName: 'Supplier Two',
        supplierContactPerson: 'Contact Two',
        product: 'Product Two',
        description: 'Second description',
        quantity: '3',
        unitPrice: '200',
        vendorPrice: '175',
        tax: 'CGST + SGST 12%',
      },
    ],
  };

  _normalizeOPFProducts(payload);

  assert.equal(payload.products.length, 2);
  assert.equal(payload.products[1].supplierName, 'Supplier Two');
  assert.equal(payload.products[1].product, 'Product Two');
  assert.equal(payload.products[1].quantity, 3);
  assert.equal(payload.products[1].unitPrice, 200);
  assert.equal(payload.products[1].vendorPrice, 175);
  assert.equal(payload.product, 'Product One');
  assert.equal(payload.supplierName, 'Supplier One');
  assert.equal(payload.quantity, 2);
});

test('legacy single-product OPFs remain valid without a product array', async () => {
  const payload = {
    opfNo: 'OPF2026-27/001',
    quotationNumber: 'SIQ/S/2026-27/001',
    customerName: 'Example Customer',
    supplierName: 'Example Supplier',
    product: 'Legacy Product',
  };
  const opf = new OPF(payload);

  await opf.validate();
  assert.equal(opf.products.length, 0);
});

test('OPF schema accepts multiple independent product details', async () => {
  const opf = new OPF({
    opfNo: 'OPF2026-27/002',
    quotationNumber: 'SIQ/R/2026-27/001',
    customerName: 'Example Customer',
    supplierName: 'Supplier One',
    product: 'Product One',
    products: [
      { supplierName: 'Supplier One', product: 'Product One', quantity: 1, unitPrice: 100, vendorPrice: 80 },
      { supplierName: 'Supplier Two', product: 'Product Two', quantity: 2, unitPrice: 200, vendorPrice: 150 },
    ],
  });

  await opf.validate();
  assert.equal(opf.products.length, 2);
  assert.equal(opf.products[1].supplierName, 'Supplier Two');
  assert.equal(opf.products[1].product, 'Product Two');
});
