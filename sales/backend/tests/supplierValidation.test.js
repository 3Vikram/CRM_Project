const test = require('node:test');
const assert = require('node:assert/strict');
const Supplier = require('../models/Supplier');
const {
  createSupplier,
  getSupplierById,
  updateSupplier,
} = require('../controllers/supplierController');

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

const validPayload = () => ({
  supplierName: 'Northstar Supplies',
  category: 'Hardware',
  paymentTerms: '30 Days',
  addressLine1: '10 Main Street',
  country: 'India',
  state: 'Karnataka',
  contactName: 'Asha Rao',
  emailId: 'asha@example.com',
  contactNumber: '+91 98765-43210',
  product: 'Hardware',
});

const makeRequest = (body, id = 'supplier-1') => ({
  body,
  params: { id },
  user: { id: 'admin-1', name: 'Admin', role: 'admin' },
});

test('supplier create and update reject all missing contact fields without writing', async () => {
  const originals = {
    create: Supplier.create,
    findOneAndUpdate: Supplier.findOneAndUpdate,
  };
  let writeCount = 0;
  Supplier.create = async () => { writeCount += 1; };
  Supplier.findOneAndUpdate = async () => { writeCount += 1; };

  try {
    const emptyPayload = validPayload();
    emptyPayload.contactName = '';
    emptyPayload.emailId = '';
    emptyPayload.contactNumber = '';
    emptyPayload.product = '';

    for (const operation of [createSupplier, updateSupplier]) {
      const response = makeResponse();
      await operation(makeRequest(emptyPayload), response);
      assert.equal(response.statusCode, 400);
      for (const field of ['Contact Name', 'Contact Email', 'Contact Number', 'Product']) {
        assert.match(response.body.message, new RegExp(`${field} is required`, 'i'));
      }
    }
    assert.equal(writeCount, 0);
  } finally {
    Supplier.create = originals.create;
    Supplier.findOneAndUpdate = originals.findOneAndUpdate;
  }
});

test('supplier create and update reject each missing contact field individually', async () => {
  const originals = {
    create: Supplier.create,
    findOneAndUpdate: Supplier.findOneAndUpdate,
  };
  Supplier.create = async () => { throw new Error('Supplier should not be created'); };
  Supplier.findOneAndUpdate = async () => { throw new Error('Supplier should not be updated'); };

  try {
    const fieldLabels = {
      contactName: 'Contact Name',
      emailId: 'Contact Email',
      contactNumber: 'Contact Number',
      product: 'Product',
    };

    for (const [field, label] of Object.entries(fieldLabels)) {
      for (const operation of [createSupplier, updateSupplier]) {
        const payload = { ...validPayload(), [field]: '  ' };
        const response = makeResponse();
        await operation(makeRequest(payload), response);
        assert.equal(response.statusCode, 400);
        assert.match(response.body.message, new RegExp(`${label} is required`, 'i'));
      }
    }
  } finally {
    Supplier.create = originals.create;
    Supplier.findOneAndUpdate = originals.findOneAndUpdate;
  }
});

test('supplier create and update reject invalid email and phone values', async () => {
  const originals = {
    create: Supplier.create,
    findOneAndUpdate: Supplier.findOneAndUpdate,
  };
  Supplier.create = async () => { throw new Error('Supplier should not be created'); };
  Supplier.findOneAndUpdate = async () => { throw new Error('Supplier should not be updated'); };

  try {
    for (const operation of [createSupplier, updateSupplier]) {
      const invalidEmail = makeResponse();
      await operation(makeRequest({ ...validPayload(), emailId: 'not-an-email' }), invalidEmail);
      assert.equal(invalidEmail.statusCode, 400);
      assert.match(invalidEmail.body.message, /valid Contact Email/i);

      const invalidPhone = makeResponse();
      await operation(makeRequest({ ...validPayload(), contactNumber: '12345' }), invalidPhone);
      assert.equal(invalidPhone.statusCode, 400);
      assert.match(invalidPhone.body.message, /10-digit phone number/i);
    }
  } finally {
    Supplier.create = originals.create;
    Supplier.findOneAndUpdate = originals.findOneAndUpdate;
  }
});

test('valid supplier creation accepts existing phone formats and persists required values', async () => {
  const originals = { find: Supplier.find, create: Supplier.create };
  let savedPayload;
  Supplier.find = () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => [],
  });
  Supplier.create = async (payload) => {
    savedPayload = payload;
    return { ...payload, _id: 'supplier-1' };
  };

  try {
    const response = makeResponse();
    await createSupplier(makeRequest(validPayload()), response);
    assert.equal(response.statusCode, 201);
    assert.equal(savedPayload.contactName, 'Asha Rao');
    assert.equal(savedPayload.emailId, 'asha@example.com');
    assert.equal(savedPayload.contactNumber, '+91 98765-43210');
    assert.equal(savedPayload.product, 'Hardware');
  } finally {
    Supplier.find = originals.find;
    Supplier.create = originals.create;
  }
});

test('supplier edit loads and preserves the saved required field values', async () => {
  const originals = {
    findOne: Supplier.findOne,
    findOneAndUpdate: Supplier.findOneAndUpdate,
  };
  const savedFields = {
    contactName: 'Asha Rao',
    emailId: 'asha@example.com',
    contactNumber: '+91 98765-43210',
    product: 'Hardware',
  };
  let updatedPayload;
  Supplier.findOne = () => ({ lean: async () => ({ _id: 'supplier-1', ...validPayload() }) });
  Supplier.findOneAndUpdate = async (_filter, payload) => {
    updatedPayload = payload;
    return { _id: 'supplier-1', ...payload };
  };

  try {
    const loadedResponse = makeResponse();
    await getSupplierById(makeRequest({}, 'supplier-1'), loadedResponse);
    for (const [field, value] of Object.entries(savedFields)) {
      assert.equal(loadedResponse.body.data[field], value);
    }

    const updatedResponse = makeResponse();
    await updateSupplier(makeRequest({ ...validPayload(), ...savedFields }), updatedResponse);
    assert.equal(updatedResponse.statusCode, 200);
    for (const [field, value] of Object.entries(savedFields)) {
      assert.equal(updatedPayload[field], value);
      assert.equal(updatedResponse.body.data[field], value);
    }
  } finally {
    Supplier.findOne = originals.findOne;
    Supplier.findOneAndUpdate = originals.findOneAndUpdate;
  }
});
