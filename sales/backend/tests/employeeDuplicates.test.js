const test = require('node:test');
const assert = require('node:assert/strict');
const Employee = require('../models/Employee');
const { createEmployee } = require('../controllers/employeeController');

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

const createRequest = (overrides = {}) => ({
  user: { id: 'admin-1', name: 'Admin', role: 'admin' },
  body: {
    employeeName: 'Test Employee',
    email: 'test@example.com',
    password: 'password',
    officialEmployeeId: 'EMP-TEST',
    ...overrides,
  },
});

test('employee email and employee-code fields are protected by unique indexes', () => {
  const indexes = Employee.schema.indexes();
  assert.ok(indexes.some(([fields, options]) => fields.email === 1 && options.unique));
  assert.ok(indexes.some(([fields, options]) => fields.employeeCode === 1 && options.unique));
});

test('employee creation identifies a duplicate email before inserting', async () => {
  const originals = { exists: Employee.exists, create: Employee.create };
  let inserted = false;
  Employee.exists = async (condition) => Boolean(condition.email);
  Employee.create = async () => {
    inserted = true;
    throw new Error('Duplicate employee should not be inserted.');
  };
  const res = makeResponse();

  try {
    await createEmployee(createRequest(), res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMPLOYEE_EMAIL');
    assert.equal(res.body.message, 'An employee account with this email address already exists. Please use a different email address.');
    assert.equal(inserted, false);
  } finally {
    Employee.exists = originals.exists;
    Employee.create = originals.create;
  }
});

test('employee creation identifies a duplicate Official Employee ID before inserting', async () => {
  const originals = { exists: Employee.exists, create: Employee.create };
  let inserted = false;
  Employee.exists = async (condition) => Boolean(condition.$or);
  Employee.create = async () => {
    inserted = true;
    throw new Error('Duplicate employee should not be inserted.');
  };
  const res = makeResponse();

  try {
    await createEmployee(createRequest(), res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMPLOYEE_ID');
    assert.equal(res.body.message, 'This Official Employee ID is already registered. Please enter a different Employee ID.');
    assert.equal(inserted, false);
  } finally {
    Employee.exists = originals.exists;
    Employee.create = originals.create;
  }
});

test('employee creation identifies duplicate-key races and leaves unknown conflicts generic', async () => {
  const originals = { exists: Employee.exists, create: Employee.create };
  Employee.exists = async () => false;
  const res = makeResponse();

  try {
    Employee.create = async () => {
      const error = new Error('E11000 duplicate key');
      error.code = 11000;
      error.keyPattern = { email: 1 };
      throw error;
    };
    await createEmployee(createRequest(), res);
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'DUPLICATE_EMPLOYEE_EMAIL');

    Employee.create = async () => {
      const error = new Error('E11000 duplicate key');
      error.code = 11000;
      error.keyPattern = { employeeCode: 1 };
      throw error;
    };
    const employeeIdResponse = makeResponse();
    await createEmployee(createRequest(), employeeIdResponse);
    assert.equal(employeeIdResponse.statusCode, 409);
    assert.equal(employeeIdResponse.body.code, 'DUPLICATE_EMPLOYEE_ID');

    Employee.create = async () => {
      const error = new Error('E11000 duplicate key');
      error.code = 11000;
      error.keyPattern = { unrecognizedField: 1 };
      throw error;
    };
    const conflictResponse = makeResponse();
    await createEmployee(createRequest(), conflictResponse);
    assert.equal(conflictResponse.statusCode, 409);
    assert.equal(conflictResponse.body.code, 'EMPLOYEE_CONFLICT');
  } finally {
    Employee.exists = originals.exists;
    Employee.create = originals.create;
  }
});
