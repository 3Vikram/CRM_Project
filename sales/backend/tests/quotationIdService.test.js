const test = require('node:test');
const assert = require('node:assert/strict');
const Counter = require('../models/Counter');
const CompanyProfile = require('../models/CompanyProfile');
const Lead = require('../models/Lead');
const { createQuotationId, getIndianFinancialYear } = require('../services/quotationIdService');

test('Indian financial year boundaries use Asia/Kolkata dates', () => {
  assert.equal(getIndianFinancialYear(new Date('2026-03-31T12:00:00+05:30')), '2025-26');
  assert.equal(getIndianFinancialYear(new Date('2026-04-01T00:00:00+05:30')), '2026-27');
  assert.equal(getIndianFinancialYear(new Date('2027-03-31T23:59:59+05:30')), '2026-27');
  assert.equal(getIndianFinancialYear(new Date('2027-04-01T00:00:00+05:30')), '2027-28');
});

test('quotation IDs use separate, seeded, atomic sequences by type and financial year', async () => {
  const originalCounterUpdate = Counter.findOneAndUpdate;
  const originalCompanyProfileFindOne = CompanyProfile.findOne;
  const originalLeadFind = Lead.find;
  const counters = new Map();
  const existingIds = ['SIS/Q/2026-27/R003'];

  CompanyProfile.findOne = () => ({ lean: async () => ({ quotationFormat: 'SIS/Q/' }) });
  Lead.find = (query) => ({
    lean: async () => existingIds
      .filter((quotationId) => query.quotationId.test(quotationId))
      .map((quotationId) => ({ quotationId })),
  });
  Counter.findOneAndUpdate = async ({ name }, update) => {
    let value = counters.get(name) || 0;
    if (update.$max) value = Math.max(value, update.$max.value);
    if (update.$inc) value += update.$inc.value;
    counters.set(name, value);
    return { value };
  };

  try {
    const march2027 = new Date('2027-03-31T12:00:00+05:30');
    const april2027 = new Date('2027-04-01T12:00:00+05:30');
    assert.equal(await createQuotationId('rent', march2027), 'SIS/Q/2026-27/R004');
    assert.equal(await createQuotationId('rent', march2027), 'SIS/Q/2026-27/R005');
    assert.equal(await createQuotationId('sold', march2027), 'SIS/Q/2026-27/S001');
    assert.equal(await createQuotationId('sold', march2027), 'SIS/Q/2026-27/S002');
    assert.equal(await createQuotationId('rent', april2027), 'SIS/Q/2027-28/R001');
    assert.equal(await createQuotationId('sold', april2027), 'SIS/Q/2027-28/S001');

    const concurrentIds = await Promise.all(
      Array.from({ length: 20 }, () => createQuotationId('rent', april2027)),
    );
    assert.equal(new Set(concurrentIds).size, concurrentIds.length);
    assert.deepEqual(
      concurrentIds.map((id) => Number(id.slice(-3))).sort((a, b) => a - b),
      Array.from({ length: 20 }, (_, index) => index + 2),
    );
  } finally {
    Counter.findOneAndUpdate = originalCounterUpdate;
    CompanyProfile.findOne = originalCompanyProfileFindOne;
    Lead.find = originalLeadFind;
  }
});

test('quotation ID generation rejects invalid dates and types', async () => {
  assert.throws(() => getIndianFinancialYear(new Date('invalid')), /Invalid quotation creation date/);
  await assert.rejects(() => createQuotationId('lease'), /Unsupported quotation type/);
});
