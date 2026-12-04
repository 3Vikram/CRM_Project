const Counter = require('../models/Counter');
const CompanyProfile = require('../models/CompanyProfile');
const Lead = require('../models/Lead');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getIndianFinancialYear = (date = new Date()) => {
  const parsedDate = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsedDate.getTime())) throw new Error('Invalid quotation creation date.');

  const dateParts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(parsedDate);
  const year = Number(dateParts.find((part) => part.type === 'year')?.value);
  const month = Number(dateParts.find((part) => part.type === 'month')?.value);
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
};

const normalizeQuotationType = (quotationType) => {
  const type = String(quotationType || 'rent').trim().toLowerCase();
  if (type !== 'rent' && type !== 'sold') {
    throw new Error(`Unsupported quotation type: ${quotationType}`);
  }
  return type;
};

const createQuotationId = async (quotationType, date = new Date()) => {
  const type = normalizeQuotationType(quotationType);
  const financialYear = getIndianFinancialYear(date);
  const companyProfile = await CompanyProfile.findOne({}).lean();
  const quotationFormat = String(companyProfile?.quotationFormat || '').trim().replace(/\/+$/, '');
  if (!quotationFormat) throw new Error('Company Profile or Quotation Format not configured');

  const typePrefix = type === 'rent' ? 'R' : 'S';
  const prefix = `${quotationFormat}/${financialYear}/${typePrefix}`;
  const idPattern = new RegExp(`^${escapeRegex(prefix)}(\\d+)$`);
  const existingQuotations = await Lead.find({ quotationId: idPattern }, { quotationId: 1 }).lean();
  const highestExistingSequence = existingQuotations.reduce((highest, quotation) => {
    const match = String(quotation.quotationId || '').match(idPattern);
    const sequence = match ? Number(match[1]) : 0;
    return Number.isSafeInteger(sequence) ? Math.max(highest, sequence) : highest;
  }, 0);
  const counterName = `quotationSequence:${prefix}`;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await Counter.findOneAndUpdate(
        { name: counterName },
        { $max: { value: highestExistingSequence } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      const counter = await Counter.findOneAndUpdate(
        { name: counterName },
        { $inc: { value: 1 } },
        { new: true },
      );
      if (!counter || !Number.isSafeInteger(counter.value)) {
        throw new Error('Failed to generate quotation ID sequence.');
      }
      return `${prefix}${String(counter.value).padStart(3, '0')}`;
    } catch (error) {
      if (error?.code !== 11000 || attempt === 4) throw error;
    }
  }

  throw new Error('Failed to generate quotation ID.');
};

module.exports = { createQuotationId, getIndianFinancialYear };
