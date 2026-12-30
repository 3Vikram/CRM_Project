const test = require('node:test');
const assert = require('node:assert/strict');
const Counter = require('../models/Counter');
const CompanyProfile = require('../models/CompanyProfile');
const Lead = require('../models/Lead');
const leadController = require('../controllers/leadController');
const { getIndianFinancialYear } = require('../services/quotationIdService');

const createResponse = () => ({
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

test('quotation creation uses independent Rent and Sold ID sequences', async () => {
  const originalCounterUpdate = Counter.findOneAndUpdate;
  const originalCompanyProfileFindOne = CompanyProfile.findOne;
  const originalLeadFind = Lead.find;
  const originalLeadCreate = Lead.create;
  const counters = new Map();
  const createdLeads = [];

  CompanyProfile.findOne = () => ({ lean: async () => ({ quotationFormat: 'SIS/Q/' }) });
  Lead.find = () => ({ lean: async () => [] });
  Lead.create = async (lead) => {
    createdLeads.push(lead);
    return lead;
  };
  Counter.findOneAndUpdate = async ({ name }, update) => {
    let value = counters.get(name) || 0;
    if (update.$max) value = Math.max(value, update.$max.value);
    if (update.$inc) value += update.$inc.value;
    counters.set(name, value);
    return { value };
  };

  try {
    const financialYear = getIndianFinancialYear();
    const createQuotation = async (quotationType) => {
      const response = createResponse();
      await leadController.createLead({
        user: { id: `employee-${quotationType}`, name: `Creator ${quotationType}` },
        body: {
          companyName: 'Test Company',
          quotationType,
          leadStatus: 'Proposal Sent',
          createdBy: 'Forged creator',
          createdById: 'forged-id',
          quotationDetails: { expectedClosure: '2030-01-01' },
        },
      }, response);
      assert.equal(response.statusCode, 201);
      return response.body.data.quotationId;
    };

    assert.equal(await createQuotation('sold'), `SIS/Q/${financialYear}/S001`);
    assert.equal(await createQuotation('sold'), `SIS/Q/${financialYear}/S002`);
    assert.equal(await createQuotation('rent'), `SIS/Q/${financialYear}/R001`);
    assert.equal(createdLeads.length, 3);
    assert.deepEqual(
      createdLeads.map(({ createdBy, createdById }) => ({ createdBy, createdById })),
      [
        { createdBy: 'Creator sold', createdById: 'employee-sold' },
        { createdBy: 'Creator sold', createdById: 'employee-sold' },
        { createdBy: 'Creator rent', createdById: 'employee-rent' },
      ]
    );
  } finally {
    Counter.findOneAndUpdate = originalCounterUpdate;
    CompanyProfile.findOne = originalCompanyProfileFindOne;
    Lead.find = originalLeadFind;
    Lead.create = originalLeadCreate;
  }
});
