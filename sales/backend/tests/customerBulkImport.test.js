const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const Customer = require('../models/Customer');
const {
  importCustomers,
  getCustomers,
  _parseCustomerImportRows,
} = require('../controllers/customerController');

const headers = [
  'Company Name',
  'State',
  'GST Number',
  'Billing Address Line',
  'Billing Area',
  'Billing Country',
  'Billing State',
  'Billing City',
  'Billing Pin Code',
  'Billing Contact Number',
  'Billing Email',
  'Contact Type',
  'Contact Name',
  'Contact Email',
  'Contact Phone',
];

const validRow = [
  'Northstar Systems',
  'Maharashtra',
  '27ABCDE1234F1Z5',
  '10 Market Road',
  'Central',
  'India',
  'Maharashtra',
  'Mumbai',
  '400001',
  '9876543210',
  'billing@northstar.example',
  'Accounts',
  'Riya Shah',
  'riya@northstar.example',
  '9876543211',
];

const makeFile = (rows, extension = '.xlsx') => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Customers');
  return {
    originalname: `customers${extension}`,
    buffer: XLSX.write(workbook, { type: 'buffer', bookType: extension === '.csv' ? 'csv' : 'xlsx' }),
  };
};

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

const stubCustomerQueries = () => {
  const originals = { find: Customer.find, findOne: Customer.findOne, create: Customer.create };
  Customer.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [],
  });
  Customer.findOne = () => ({
    select() { return this; },
    lean: async () => null,
  });
  return originals;
};

const restoreCustomerQueries = (originals) => {
  Customer.find = originals.find;
  Customer.findOne = originals.findOne;
  Customer.create = originals.create;
};

test('customer import parses the actual customer headings and reports incomplete rows', () => {
  const workbook = XLSX.read(makeFile([headers, validRow, ['Partial Company']]).buffer, { type: 'buffer' });
  const result = _parseCustomerImportRows(workbook.Sheets[workbook.SheetNames[0]]);

  assert.equal(result.records.length, 2);
  assert.equal(result.records[0].payload.companyName, 'Northstar Systems');
  assert.equal(result.records[0].payload.contacts[0].email, 'riya@northstar.example');
  assert.equal(result.records[0].payload.billToAddress.city, 'Mumbai');
  assert.equal(result.records[1].rowNumber, 3);
  assert.ok(result.records[1].errors.includes('State is required.'));
});

test('customer import saves valid Excel rows through the existing Customer model and reports invalid rows', async () => {
  const originals = stubCustomerQueries();
  let createdPayload;
  Customer.create = async (payload) => {
    createdPayload = payload;
    return payload;
  };
  const response = makeResponse();

  try {
    await importCustomers({
      file: makeFile([headers, validRow, [...validRow.slice(0, 13), 'not-an-email', validRow[14]]]),
      user: { id: 'employee-1', name: 'Riya Shah', role: 'employee' },
    }, response);

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.imported, 1);
    assert.equal(response.body.failed, 1);
    assert.equal(response.body.errors[0].row, 3);
    assert.equal(createdPayload.companyName, 'Northstar Systems');
    assert.equal(createdPayload.createdBy, 'Riya Shah');
    assert.equal(createdPayload.customerId, 'CI-1');
    assert.ok(Array.isArray(createdPayload.duplicateKeys));
    assert.equal(createdPayload.documents, undefined);
  } finally {
    restoreCustomerQueries(originals);
  }
});

test('imported customers are returned by the existing customer listing controller', async () => {
  const originals = {
    find: Customer.find,
    findOne: Customer.findOne,
    countDocuments: Customer.countDocuments,
    create: Customer.create,
  };
  const storedCustomers = [];
  Customer.find = (query = {}) => ({
    select() { return this; },
    sort() { return this; },
    populate() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => query.customerId instanceof RegExp
      ? storedCustomers.filter((customer) => query.customerId.test(customer.customerId))
      : storedCustomers,
  });
  Customer.findOne = () => ({
    select() { return this; },
    lean: async () => null,
  });
  Customer.countDocuments = async () => storedCustomers.length;
  Customer.create = async (payload) => {
    const customer = { ...payload, _id: 'customer-from-import', createdAt: new Date('2026-12-07T00:00:00.000Z') };
    storedCustomers.push(customer);
    return customer;
  };

  try {
    const importResponse = makeResponse();
    await importCustomers({
      file: makeFile([headers, validRow]),
      user: { id: 'admin-1', name: 'Administrator', role: 'admin' },
    }, importResponse);

    const listResponse = makeResponse();
    await getCustomers({
      query: { page: '1', limit: '20' },
      user: { id: 'admin-1', name: 'Administrator', role: 'admin' },
    }, listResponse);

    assert.equal(importResponse.body.imported, 1);
    assert.equal(listResponse.statusCode, 200);
    assert.equal(listResponse.body.data[0]._id, 'customer-from-import');
    assert.equal(listResponse.body.data[0].companyName, 'Northstar Systems');
  } finally {
    Customer.find = originals.find;
    Customer.findOne = originals.findOne;
    Customer.countDocuments = originals.countDocuments;
    Customer.create = originals.create;
  }
});

test('customer import uses the existing duplicate lookup for records in the same file', async () => {
  const originals = stubCustomerQueries();
  let duplicateChecks = 0;
  let createdCount = 0;
  Customer.findOne = () => ({
    select() { return this; },
    lean: async () => {
      duplicateChecks += 1;
      return duplicateChecks === 1 ? null : { companyName: 'Northstar Systems' };
    },
  });
  Customer.create = async (payload) => {
    createdCount += 1;
    return payload;
  };
  const response = makeResponse();

  try {
    await importCustomers({
      file: makeFile([headers, validRow, validRow]),
      user: { id: 'employee-1', name: 'Riya Shah', role: 'employee' },
    }, response);

    assert.equal(response.body.imported, 1);
    assert.equal(response.body.failed, 1);
    assert.equal(response.body.errors[0].message, 'This customer is already created.');
    assert.equal(createdCount, 1);
  } finally {
    restoreCustomerQueries(originals);
  }
});

test('customer import accepts CSV and rejects a file with more than 500 data rows', async () => {
  const originals = stubCustomerQueries();
  let createdCount = 0;
  Customer.create = async (payload) => {
    createdCount += 1;
    return payload;
  };

  try {
    const csvResponse = makeResponse();
    await importCustomers({
      file: makeFile([headers, validRow], '.csv'),
      user: { id: 'employee-1', name: 'Riya Shah', role: 'employee' },
    }, csvResponse);
    assert.equal(csvResponse.statusCode, 201);
    assert.equal(csvResponse.body.imported, 1);

    const limitResponse = makeResponse();
    await importCustomers({
      file: makeFile([headers, ...Array.from({ length: 501 }, (_, index) => [...validRow.slice(0, -1), String(index)])]),
      user: { id: 'employee-1', name: 'Riya Shah', role: 'employee' },
    }, limitResponse);
    assert.equal(limitResponse.statusCode, 400);
    assert.equal(limitResponse.body.message, 'A maximum of 500 customers can be imported at once.');
    assert.equal(createdCount, 1);
  } finally {
    restoreCustomerQueries(originals);
  }
});
