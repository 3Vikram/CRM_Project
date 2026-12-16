const Supplier = require('../models/Supplier');
const { DEFAULT_PAGE_SIZE, parsePagination, normalizeSort, regexFromSearch, escapeRegex } = require('../utils/queryUtils');
const { ownerScope, creatorFields, resolveCreatorNames } = require('../utils/accessScope');
const { isValidPhoneNumber, PHONE_ERROR_MESSAGE } = require('../utils/phoneValidation');

const CONTACT_EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

const validateContactFields = (payload) => {
  const errors = [];
  if (!payload.contactName) errors.push('Contact Name is required.');
  if (!payload.emailId) errors.push('Contact Email is required.');
  else if (!CONTACT_EMAIL_PATTERN.test(payload.emailId)) errors.push('Please enter a valid Contact Email address.');
  if (!payload.contactNumber) errors.push('Contact Number is required.');
  else if (!isValidPhoneNumber(payload.contactNumber)) errors.push(PHONE_ERROR_MESSAGE);
  if (!payload.product) errors.push('Product is required.');
  return errors;
};

const getNextSupplierId = async () => {
  const suppliers = await Supplier.find({ supplierId: /^SL-\d+$/ }).select({ supplierId: 1 }).lean();
  const highest = suppliers.reduce((max, supplier) => {
    const number = Number(String(supplier.supplierId).slice(3));
    return Number.isSafeInteger(number) ? Math.max(max, number) : max;
  }, 0);
  return `SL-${highest + 1}`;
};

const ensureSupplierIds = async () => {
  const suppliers = await Supplier.find({}).select({ supplierId: 1, createdAt: 1 }).sort({ createdAt: 1, _id: 1 }).lean();
  let highest = suppliers.reduce((max, supplier) => {
    const number = /^SL-(\d+)$/.exec(String(supplier.supplierId || ''))?.[1];
    return number && Number.isSafeInteger(Number(number)) ? Math.max(max, Number(number)) : max;
  }, 0);

  for (const supplier of suppliers) {
    if (/^SL-\d+$/.test(String(supplier.supplierId || ''))) continue;
    highest += 1;
    await Supplier.updateOne({ _id: supplier._id }, { $set: { supplierId: `SL-${highest}` } });
  }
};

const normalizeSupplierPayload = (payload = {}) => {
  const source = payload || {};
  return {
    createdBy: `${source.createdBy || 'Admin'}`.trim(),
    supplierName: `${source.supplierName || ''}`.trim(),
    gstNumber: `${source.gstNumber || ''}`.trim(),
    category: `${source.category || ''}`.trim(),
    paymentTerms: `${source.paymentTerms || ''}`.trim(),
    addressLine1: `${source.addressLine1 || ''}`.trim(),
    country: `${source.country || ''}`.trim(),
    state: `${source.state || ''}`.trim(),
    city: `${source.city || ''}`.trim(),
    pinCode: `${source.pinCode || ''}`.trim(),
    bankName: `${source.bankName || ''}`.trim(),
    bankAddress: `${source.bankAddress || ''}`.trim(),
    accountHolder: `${source.accountHolder || ''}`.trim(),
    accountNumber: `${source.accountNumber || ''}`.trim(),
    ifscCode: `${source.ifscCode || ''}`.trim(),
    loginEmailId: `${source.loginEmailId || ''}`.trim(),
    loginPassword: `${source.loginPassword || ''}`.trim(),
    contactType: `${source.contactType || ''}`.trim(),
    contactName: `${source.contactName || ''}`.trim(),
    designation: `${source.designation || ''}`.trim(),
    emailId: `${source.emailId || ''}`.trim(),
    contactNumber: `${source.contactNumber || ''}`.trim(),
    product: `${source.product || ''}`.trim(),
  };
};

const normalizeSupplierRecord = (supplier = {}) => {
  const source = supplier?.toObject ? supplier.toObject() : supplier || {};
  return {
    _id: source._id ? `${source._id}` : '',
    supplierId: source.supplierId || '',
    ...source,
    createdBy: source.createdBy || 'Admin',
    supplierName: source.supplierName || '',
    gstNumber: source.gstNumber || '',
    category: source.category || '',
    paymentTerms: source.paymentTerms || '',
    addressLine1: source.addressLine1 || '',
    country: source.country || '',
    state: source.state || '',
    city: source.city || '',
    pinCode: source.pinCode || '',
    bankName: source.bankName || '',
    bankAddress: source.bankAddress || '',
    accountHolder: source.accountHolder || '',
    accountNumber: source.accountNumber || '',
    ifscCode: source.ifscCode || '',
    loginEmailId: source.loginEmailId || '',
    loginPassword: source.loginPassword || '',
    contactType: source.contactType || '',
    contactName: source.contactName || '',
    designation: source.designation || '',
    emailId: source.emailId || '',
    contactNumber: source.contactNumber || '',
    product: source.product || '',
  };
};

exports.getSuppliers = async (req, res) => {
  try {
    await ensureSupplierIds();
    const {
      page = 1,
      limit = DEFAULT_PAGE_SIZE,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      search = '',
      product = '',
      createdBy = '',
    } = req.query;
    const query = {};
    const searchValue = regexFromSearch(search);

    if (searchValue) {
      query.$or = [
        { supplierName: searchValue },
        { contactName: searchValue },
        { emailId: searchValue },
        { contactNumber: searchValue },
        { product: searchValue },
      ];
    }

    if (product) {
      query.product = new RegExp(`^${escapeRegex(product)}$`, 'i');
    }

    if (createdBy) {
      query.createdBy = new RegExp(`^${escapeRegex(createdBy)}$`, 'i');
    }
    const scope = ownerScope(req);
    const finalQuery = Object.keys(scope).length ? { $and: [query, scope] } : query;

    const { page: pageNum, limit: limitNum, skip } = parsePagination({ page, limit });
    const projection = {
      _id: 1,
      supplierId: 1,
      createdBy: 1,
      createdById: 1,
      supplierName: 1,
      contactName: 1,
      emailId: 1,
      contactNumber: 1,
      product: 1,
      category: 1,
      createdAt: 1,
    };
    const sortOptions = normalizeSort(sortBy, sortOrder, ['createdAt', 'supplierName', 'contactName', 'product', 'createdBy']);

    const [suppliers, total] = await Promise.all([
      Supplier.find(finalQuery, projection).sort(sortOptions).skip(skip).limit(limitNum).lean(),
      Supplier.countDocuments(finalQuery),
    ]);

    res.status(200).json({
      success: true,
      data: await resolveCreatorNames(suppliers.map(normalizeSupplierRecord)),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getInventorySupplierOptions = async (req, res) => {
  try {
    const suppliers = await Supplier.find({
      supplierName: { $type: 'string', $regex: /\S/ },
    })
      .select({ _id: 1, supplierName: 1 })
      .sort({ supplierName: 1, _id: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: suppliers.map(({ _id, supplierName }) => ({
        id: String(_id),
        supplierName,
      })),
    });
  } catch (error) {
    console.error('Unable to load Inventory supplier options:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to load supplier names.',
    });
  }
};

exports.getSupplierById = async (req, res) => {
  try {
    const supplier = await Supplier.findOne({ $and: [{ _id: req.params.id }, ownerScope(req)] }).lean();
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }
    res.status(200).json({ success: true, data: await resolveCreatorNames(normalizeSupplierRecord(supplier)) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.createSupplier = async (req, res) => {
  try {
    const payload = normalizeSupplierPayload(req.body);
    Object.assign(payload, creatorFields(req));
    const { supplierName, category, paymentTerms, addressLine1, country, state } = payload;

    if (!supplierName || !category || !paymentTerms || !addressLine1 || !country || !state) {
      return res.status(400).json({ success: false, message: 'Supplier Name, Category, Payment Terms, Address, Country, and State are required.' });
    }
    const contactErrors = validateContactFields(payload);
    if (contactErrors.length) {
      return res.status(400).json({ success: false, message: contactErrors.join(' ') });
    }

    await ensureSupplierIds();
    let supplier;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        supplier = await Supplier.create({ ...payload, supplierId: await getNextSupplierId() });
        break;
      } catch (error) {
        if (error.code !== 11000 || attempt === 4) throw error;
      }
    }
    res.status(201).json({ success: true, message: 'Supplier created successfully', data: normalizeSupplierRecord(supplier) });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({ success: false, message: messages.join(', ') });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateSupplier = async (req, res) => {
  try {
    const payload = normalizeSupplierPayload(req.body);
    delete payload.createdBy;
    delete payload.createdById;
    const { supplierName, category, paymentTerms, addressLine1, country, state } = payload;

    if (!supplierName || !category || !paymentTerms || !addressLine1 || !country || !state) {
      return res.status(400).json({ success: false, message: 'Supplier Name, Category, Payment Terms, Address, Country, and State are required.' });
    }
    const contactErrors = validateContactFields(payload);
    if (contactErrors.length) {
      return res.status(400).json({ success: false, message: contactErrors.join(' ') });
    }

    const supplier = await Supplier.findOneAndUpdate(
      { $and: [{ _id: req.params.id }, ownerScope(req)] },
      payload,
      { new: true, runValidators: true }
    );
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }
    res.status(200).json({ success: true, message: 'Supplier updated successfully', data: normalizeSupplierRecord(supplier) });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({ success: false, message: messages.join(', ') });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteSupplier = async (req, res) => {
  try {
    const supplier = await Supplier.findOneAndDelete({ $and: [{ _id: req.params.id }, ownerScope(req)] });
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found' });
    }
    res.status(200).json({ success: true, message: 'Supplier deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getSuppliers: exports.getSuppliers,
  getInventorySupplierOptions: exports.getInventorySupplierOptions,
  getSupplierById: exports.getSupplierById,
  createSupplier: exports.createSupplier,
  updateSupplier: exports.updateSupplier,
  deleteSupplier: exports.deleteSupplier,
};
