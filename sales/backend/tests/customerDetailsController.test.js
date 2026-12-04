const test = require('node:test');
const assert = require('node:assert/strict');
const Customer = require('../models/Customer');
const Activity = require('../models/Activity');
const Lead = require('../models/Lead');
const OPF = require('../models/OPF');
const { getCustomerDetails } = require('../controllers/customerController');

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

test('customer details aggregates only records linked to the requested customer', async () => {
  const originals = {
    customerFind: Customer.find,
    customerFindOne: Customer.findOne,
    customerCountDocuments: Customer.countDocuments,
    activityFind: Activity.find,
    leadFind: Lead.find,
    opfFind: OPF.find,
  };
  const customerId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const captured = {};
  Customer.findOne = (query) => {
    captured.customer = query;
    return {
      select() { return this; },
      lean: async () => ({
        _id: customerId,
        customerId: 'CI-10',
        companyName: 'Northstar',
        customerName: 'Riya Shah',
        email: 'riya@example.com',
        phone: '9876543210',
        contacts: [{ name: 'Riya Shah', email: 'riya@example.com', phone: '9876543210' }],
        notes: 'Customer profile note',
        createdBy: 'Alex',
        assignedEmployees: [],
        assignmentHistory: [],
      }),
    };
  };
  Customer.countDocuments = async () => 1;
  Customer.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  Activity.find = (query) => {
    captured.activities = query;
    return {
      sort() { return this; },
      lean: async () => [{
        _id: 'activity-1',
        activityId: 'ACT-1',
        company: 'Northstar',
        activityDate: '2026-03-10',
      }],
    };
  };
  Lead.find = (query) => {
    captured.leads = query;
    return {
      sort() { return this; },
      lean: async () => [{
        _id: 'lead-1',
        customerId,
        leadId: 'LD-1',
        quotationId: 'Q-1',
        leadStatus: 'Won',
        quotationDetails: { value: 120 },
        products: [{ productName: 'CRM License' }, { productName: 'CRM License' }],
        notes: [{ message: 'Lead note', createdAt: '2026-03-09' }],
      }, {
        _id: 'lead-2',
        customerId: '',
        leadId: 'LD-2',
        leadStatus: 'Proposal Sent',
        products: [{ productName: 'Open Deal Product' }],
      }],
    };
  };
  OPF.find = (query) => {
    captured.opfs = query;
    return {
      sort() { return this; },
      lean: async () => [{
        _id: 'opf-1',
        customerId,
        opfNo: 'OPF-1',
        product: 'CRM License',
        revenue: 100,
        margin: 25,
      }],
    };
  };

  try {
    const response = makeResponse();
    await getCustomerDetails({
      params: { id: customerId },
      user: { id: 'admin-1', name: 'Admin', role: 'admin' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.data.customer.customerId, 'CI-10');
    assert.equal(response.body.data.activities.length, 1);
    assert.equal(response.body.data.funnels.length, 2);
    assert.equal(response.body.data.quotations.length, 1);
    assert.equal(response.body.data.opfs.length, 1);
    assert.equal(response.body.data.statistics.revenue, 100);
    assert.equal(response.body.data.statistics.margin, 25);
    assert.equal(response.body.data.statistics.closedDeals, 1);
    assert.equal(response.body.data.statistics.dealConversion, 50);
    assert.equal(response.body.data.topProducts[0].product, 'CRM License');
    assert.equal(response.body.data.topProducts[0].deals, 1);
    assert.match(JSON.stringify(captured.leads), new RegExp(customerId));
    assert.match(JSON.stringify(captured.leads), /"customerId":\{"\$in":\[null,""\]\}/);
    assert.match(JSON.stringify(captured.opfs), new RegExp(customerId));
    assert.equal(captured.activities.$or[0].company.test('Northstar'), true);
  } finally {
    Customer.find = originals.customerFind;
    Customer.findOne = originals.customerFindOne;
    Customer.countDocuments = originals.customerCountDocuments;
    Activity.find = originals.activityFind;
    Lead.find = originals.leadFind;
    OPF.find = originals.opfFind;
  }
});
