const test = require('node:test');
const assert = require('node:assert/strict');

const Customer = require('../models/Customer');

test('a customer validates and copies its primary contact', async () => {
  const customer = new Customer({
    companyName: 'Test Co',
    createdBy: 'Tester',
    contacts: [{ name: 'Asha', email: 'asha@example.com', phone: '9000000000' }],
  });

  await customer.validate();

  assert.equal(customer.customerName, 'Asha');
  assert.equal(customer.email, 'asha@example.com');
  assert.equal(customer.phone, '9000000000');
});
