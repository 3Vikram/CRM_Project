const test = require('node:test');
const assert = require('node:assert/strict');
const Contact = require('../models/Contact');
const CustomerBatch = require('../models/CustomerBatch');
const Employee = require('../models/Employee');
const { buildEmployeeGroups } = require('../controllers/contactController');

test('contact batch groups keep employees with the same name separate by ID', async () => {
  const originalEmployeeFind = Employee.find;
  const originalContactAggregate = Contact.aggregate;
  const originalBatchFind = CustomerBatch.find;
  const employees = [
    { _id: 'employee-one', employeeName: 'Admin', email: 'admin@example.com' },
    { _id: 'employee-two', employeeName: 'Admin', email: 'admin@example.com' },
  ];
  const aggregateResults = [
    [
      { _id: 'employee-one', employeeEmail: 'admin@example.com', employeeName: 'Admin', count: 2 },
      { _id: 'employee-two', employeeEmail: 'admin@example.com', employeeName: 'Admin', count: 3 },
    ],
    [
      { _id: { employeeId: 'employee-one', batchNumber: 1 }, count: 2 },
      { _id: { employeeId: 'employee-two', batchNumber: 1 }, count: 3 },
    ],
  ];
  const batches = [
    { _id: 'batch-one', employeeId: 'employee-one', employeeName: 'Admin', batchNumber: 1 },
    { _id: 'batch-two', employeeId: 'employee-two', employeeName: 'Admin', batchNumber: 1 },
  ];

  Employee.find = () => ({
    select: () => ({ lean: async () => employees }),
  });
  let aggregateIndex = 0;
  Contact.aggregate = () => Promise.resolve(aggregateResults[aggregateIndex++]);
  CustomerBatch.find = () => ({
    sort: () => ({ lean: async () => batches }),
  });

  try {
    const groups = await buildEmployeeGroups();
    assert.equal(groups.length, 2);
    assert.deepEqual(groups.map((group) => group.employeeId), ['employee-one', 'employee-two']);
    assert.deepEqual(groups.map((group) => group.batches[0].customerCount), [2, 3]);
  } finally {
    Employee.find = originalEmployeeFind;
    Contact.aggregate = originalContactAggregate;
    CustomerBatch.find = originalBatchFind;
  }
});
