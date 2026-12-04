const test = require('node:test');
const assert = require('node:assert/strict');
const Lead = require('../models/Lead');
const leadController = require('../controllers/leadController');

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

const adminRequest = (body = {}) => ({
  user: { id: 'admin-1', name: 'Admin', role: 'admin' },
  body,
  params: { id: 'lead-1' },
});

test('creating Rent and Sold quotations requires a valid expected closure date', async () => {
  const originalCreate = Lead.create;
  let createCalls = 0;
  Lead.create = async () => {
    createCalls += 1;
    throw new Error('Lead.create should not be called for invalid quotations.');
  };

  try {
    for (const quotationType of ['rent', 'sold']) {
      const response = createResponse();
      await leadController.createLead(adminRequest({
        companyName: 'Test Company',
        quotationType,
        leadStatus: 'Proposal Sent',
        quotationDetails: { expectedClosure: '' },
      }), response);
      assert.equal(response.statusCode, 400);
      assert.equal(response.body.message, 'Please select the Expected Closure date.');
    }
    assert.equal(createCalls, 0);
  } finally {
    Lead.create = originalCreate;
  }
});

test('quotation updates and Generate Quotation reject a missing expected closure date', async () => {
  const originalFindOne = Lead.findOne;
  const originalFindOneAndUpdate = Lead.findOneAndUpdate;
  let updateCalls = 0;
  let saveCalls = 0;
  const existingLead = {
    _id: 'lead-1',
    leadStatus: 'Proposal Sent',
    quotationId: 'SIS/Q/2026-27/R001',
    quotationDetails: { expectedClosure: '2026-12-10' },
    timeline: [],
    toObject() {
      return { ...this };
    },
    async save() {
      saveCalls += 1;
    },
  };
  Lead.findOne = async () => existingLead;
  Lead.findOneAndUpdate = async () => {
    updateCalls += 1;
    return existingLead;
  };

  try {
    const updateResponse = createResponse();
    await leadController.updateLead(adminRequest({
      quotationDetails: { expectedClosure: '' },
    }), updateResponse);
    assert.equal(updateResponse.statusCode, 400);
    assert.equal(updateResponse.body.message, 'Please select the Expected Closure date.');
    assert.equal(updateCalls, 0);

    existingLead.leadStatus = 'Qualified';
    existingLead.quotationId = '';
    existingLead.quotationDetails = { expectedClosure: '' };
    const generateResponse = createResponse();
    await leadController.generateQuotation(adminRequest({ id: 'lead-1' }), generateResponse);
    assert.equal(generateResponse.statusCode, 400);
    assert.equal(generateResponse.body.message, 'Please select the Expected Closure date.');
    assert.equal(saveCalls, 0);
  } finally {
    Lead.findOne = originalFindOne;
    Lead.findOneAndUpdate = originalFindOneAndUpdate;
  }
});
