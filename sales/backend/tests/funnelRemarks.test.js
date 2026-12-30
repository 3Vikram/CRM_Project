const test = require('node:test');
const assert = require('node:assert/strict');
const Lead = require('../models/Lead');
const { createLead, getLeads, updateLead } = require('../controllers/leadController');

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

test('funnel creation requires and persists a non-empty remark', async () => {
  const originals = { find: Lead.find, create: Lead.create };
  let createdPayload;
  Lead.find = () => ({ lean: async () => [] });
  Lead.create = async (payload) => {
    createdPayload = payload;
    return { ...payload, _id: 'funnel-1' };
  };

  try {
    const invalidResponse = makeResponse();
    await createLead({
      user: { id: 'employee-funnel', name: 'Funnel Creator' },
      body: { companyName: 'Northstar Ltd', quotationDetails: { stage: 'Qualified' }, remarks: '  ' },
    }, invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
    assert.equal(createdPayload, undefined);

    const validResponse = makeResponse();
    await createLead({
      user: { id: 'employee-funnel', name: 'Funnel Creator' },
      body: { companyName: 'Northstar Ltd', quotationDetails: { stage: 'Qualified' }, remarks: 'Initial customer discussion' },
    }, validResponse);
    assert.equal(validResponse.statusCode, 201);
    assert.equal(createdPayload.remarks, 'Initial customer discussion');
  } finally {
    Lead.find = originals.find;
    Lead.create = originals.create;
  }
});

test('partial funnel updates preserve an existing remark and reject clearing it', async () => {
  const originals = {
    findById: Lead.findById,
    findByIdAndUpdate: Lead.findByIdAndUpdate,
  };
  const existing = {
    _id: 'funnel-1',
    companyName: 'Northstar Ltd',
    leadStatus: 'Qualified',
    quotationDetails: { stage: 'Qualified' },
    remarks: 'Saved customer discussion',
    timeline: [],
    toObject() {
      return { ...this, toObject: undefined };
    },
  };
  let updatedPayload;
  Lead.findById = async () => existing;
  Lead.findByIdAndUpdate = async (_id, payload) => {
    updatedPayload = payload;
    return payload;
  };

  try {
    const partialResponse = makeResponse();
    await updateLead({
      params: { id: 'funnel-1' },
      body: { quotationDetails: { stage: 'Negotiation' } },
    }, partialResponse);
    assert.equal(partialResponse.statusCode, 200);
    assert.equal(updatedPayload.remarks, 'Saved customer discussion');

    const clearResponse = makeResponse();
    await updateLead({
      params: { id: 'funnel-1' },
      body: { remarks: '   ' },
    }, clearResponse);
    assert.equal(clearResponse.statusCode, 400);
    assert.equal(clearResponse.body.message, 'Remarks is required.');
  } finally {
    Lead.findById = originals.findById;
    Lead.findByIdAndUpdate = originals.findByIdAndUpdate;
  }
});

test('editing a legacy funnel without remarks is allowed after entering one', async () => {
  const originals = {
    findById: Lead.findById,
    findByIdAndUpdate: Lead.findByIdAndUpdate,
  };
  const existing = {
    _id: 'legacy-funnel-1',
    companyName: 'Northstar Ltd',
    leadStatus: 'Qualified',
    remarks: '',
    timeline: [],
    toObject() {
      return { ...this, toObject: undefined };
    },
  };
  Lead.findById = async () => existing;
  Lead.findByIdAndUpdate = async (_id, payload) => payload;

  try {
    const emptyResponse = makeResponse();
    await updateLead({
      params: { id: 'legacy-funnel-1' },
      body: { leadStatus: 'Negotiation' },
    }, emptyResponse);
    assert.equal(emptyResponse.statusCode, 400);

    const response = makeResponse();
    await updateLead({
      params: { id: 'legacy-funnel-1' },
      body: { remarks: 'Added during edit' },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.data.remarks, 'Added during edit');
  } finally {
    Lead.findById = originals.findById;
    Lead.findByIdAndUpdate = originals.findByIdAndUpdate;
  }
});

test('lead list projection includes remarks for the Funnel Master table', async () => {
  const originals = { find: Lead.find, countDocuments: Lead.countDocuments };
  let projection;
  Lead.find = (_query, selectedFields) => {
    projection = selectedFields;
    return {
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => [],
    };
  };
  Lead.countDocuments = async () => 0;

  try {
    const response = makeResponse();
    await getLeads({ query: {} }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(projection.remarks, 1);
  } finally {
    Lead.find = originals.find;
    Lead.countDocuments = originals.countDocuments;
  }
});
