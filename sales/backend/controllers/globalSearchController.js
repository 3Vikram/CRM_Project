const Activity = require('../models/Activity');
const Customer = require('../models/Customer');
const Lead = require('../models/Lead');
const { getPermissionValue } = require('../middleware/authMiddleware');
const { ownerScope } = require('../utils/accessScope');

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const moduleNames = ['customer', 'funnel', 'quotations', 'leads', 'activities'];
const emptyResult = () => ({ total: 0, results: [] });

const canView = (req, moduleName) => req.user?.role === 'admin'
  || getPermissionValue(req.user?.permissions, moduleName, 'view');

const combineFilters = (...filters) => {
  const clauses = filters.filter((filter) => filter && Object.keys(filter).length);
  return clauses.length ? { $and: clauses } : {};
};

const searchFilter = (fields, regex) => ({
  $or: fields.map((field) => ({ [field]: regex })),
});

const productNames = (products) => [...new Set((Array.isArray(products) ? products : [])
  .map((product) => String(product?.productName || product?.productDescription || product?.description || '').trim())
  .filter(Boolean))].slice(0, 4);

const getAmount = (record) => {
  for (const rawValue of [record.quotationDetails?.revenue, record.quotationDetails?.value]) {
    const value = Number(rawValue);
    if (rawValue !== null && rawValue !== undefined && String(rawValue).trim() !== '' && Number.isFinite(value)) return value;
  }
  const products = Array.isArray(record.products) ? record.products : [];
  let hasProductAmount = false;
  const total = products.reduce((sum, product) => {
    if (product?.quantity === null || product?.quantity === undefined || String(product.quantity).trim() === ''
      || product?.unitPrice === null || product?.unitPrice === undefined || String(product.unitPrice).trim() === '') return sum;
    const quantity = Number(product?.quantity);
    const unitPrice = Number(product?.unitPrice);
    if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) return sum;
    hasProductAmount = true;
    return sum + quantity * unitPrice;
  }, 0);
  return hasProductAmount ? total : null;
};

const findMatches = async (Model, filter, projection, mapRecord) => {
  const [total, records] = await Promise.all([
    Model.countDocuments(filter),
    Model.find(filter).select(projection).sort({ createdAt: -1 }).limit(2).lean(),
  ]);
  return { total, results: records.map(mapRecord) };
};

const getGlobalSearch = async (req, res) => {
  const query = String(req.query.q || '').trim();
  const requestedModuleValue = String(req.query.module || 'all').trim().toLowerCase();
  const requestedModule = requestedModuleValue === 'all' || moduleNames.includes(requestedModuleValue)
    ? requestedModuleValue
    : 'all';
  if (query.length < 2 || query.length > 100) {
    return res.status(400).json({ success: false, message: 'Search text must be between 2 and 100 characters.' });
  }

  const regex = new RegExp(escapeRegex(query), 'i');
  const results = Object.fromEntries(moduleNames.map((moduleName) => [moduleName, emptyResult()]));
  const tasks = [];
  const addSearch = (moduleName, Model, filter, projection, mapRecord) => {
    if (requestedModule !== 'all' && requestedModule !== moduleName) return;
    tasks.push(findMatches(Model, filter, projection, mapRecord).then((value) => {
      results[moduleName] = value;
    }));
  };

  if (canView(req, 'customers')) {
    const userId = String(req.user?.id || '').trim();
    const customerScope = ownerScope(req, {
      extraClauses: userId ? [{ 'assignedEmployees.employeeId': userId }] : [],
    });
    const filter = combineFilters(
      searchFilter([
        'companyName', 'customerId', 'customerName', 'email', 'phone',
        'contacts.name', 'contacts.email', 'contacts.phone',
      ], regex),
      customerScope,
    );
    addSearch('customer', Customer, filter,
      'customerId companyName customerName email phone contacts createdBy createdById createdAt',
      (customer) => {
        const contact = customer.contacts?.find((item) => [
          item.name, item.email, item.phone,
        ].some((value) => regex.test(String(value || '')))) || customer.contacts?.[0];
        return {
          id: String(customer._id),
          customerId: customer.customerId || '',
          companyName: customer.companyName || '',
          contactName: contact?.name || customer.customerName || '',
          email: contact?.email || customer.email || '',
          phone: contact?.phone || customer.phone || '',
          createdBy: customer.createdBy || '',
        };
      });
  }

  const leadSearch = searchFilter([
    'leadId', 'quotationId', 'customerId', 'companyName', 'contactPerson',
    'email', 'mobile', 'assignedTo', 'createdBy', 'leadStatus',
    'quotationDetails.stage', 'quotationDetails.expectedClosure',
    'products.productName', 'products.productDescription',
  ], regex);
  const leadScope = ownerScope(req);
  const funnelDefinition = {
    $or: [
      { quotationId: { $exists: true, $nin: [null, ''] } },
      { 'quotationDetails.stage': { $exists: true, $nin: [null, ''] } },
      { timeline: { $elemMatch: { title: /^Moved to funnel$/i } } },
      { leadStatus: { $in: ['Qualified', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'] } },
    ],
  };

  if (canView(req, 'funnels')) {
    addSearch('funnel', Lead, combineFilters(leadSearch, funnelDefinition, leadScope),
      'leadId quotationId companyName contactPerson email mobile createdBy createdDate createdAt leadStatus quotationDetails products',
      (lead) => ({
        id: String(lead._id),
        funnelNo: lead.leadId || '',
        quoteNo: lead.quotationId || '',
        companyName: lead.companyName || '',
        contactName: lead.contactPerson || '',
        amount: getAmount(lead),
        stage: lead.quotationDetails?.stage || lead.leadStatus || '',
        closure: lead.quotationDetails?.expectedClosure || '',
        createdBy: lead.createdBy || '',
        items: productNames(lead.products),
      }));
  }

  if (canView(req, 'quotations')) {
    const quotationDefinition = { quotationId: { $exists: true, $nin: [null, ''] } };
    addSearch('quotations', Lead, combineFilters(leadSearch, quotationDefinition, leadScope),
      'leadId quotationId companyName contactPerson email mobile createdBy createdDate createdAt leadStatus quotationDetails products',
      (lead) => ({
        id: String(lead._id),
        quoteNo: lead.quotationId || '',
        companyName: lead.companyName || '',
        amount: getAmount(lead),
        status: lead.quotationDetails?.stage || lead.leadStatus || '',
        createdBy: lead.createdBy || '',
        items: productNames(lead.products),
      }));
  }

  const leadDefinition = { quotationId: { $in: [null, ''] } };
  if (canView(req, 'leads')) {
    addSearch('leads', Lead, combineFilters(leadSearch, leadDefinition, leadScope),
      'leadId companyName contactPerson email mobile createdBy createdDate leadStatus',
      (lead) => ({
        id: String(lead._id),
        leadId: lead.leadId || '',
        companyName: lead.companyName || '',
        contactName: lead.contactPerson || '',
        email: lead.email || '',
        phone: lead.mobile || '',
        status: lead.leadStatus || '',
        createdBy: lead.createdBy || '',
      }));
  }

  if (canView(req, 'activities')) {
    const activityFilter = combineFilters(
      { deletedAt: null },
      searchFilter([
        'activityId', 'leadId', 'customerName', 'company', 'contactPerson',
        'email', 'mobileNo', 'product', 'activityType', 'assignedUser', 'createdBy',
      ], regex),
      ownerScope(req),
    );
    addSearch('activities', Activity, activityFilter,
      'activityId leadId customerName company contactPerson email mobileNo activityType activityDate status createdBy createdAt product',
      (activity) => ({
        id: String(activity._id),
        activityId: activity.activityId || '',
        companyName: activity.company || activity.customerName || '',
        contactName: activity.contactPerson || '',
        email: activity.email || '',
        phone: activity.mobileNo || '',
        activityType: activity.activityType || '',
        activityDate: activity.activityDate || '',
        status: activity.status || '',
        createdBy: activity.createdBy || '',
      }));
  }

  try {
    await Promise.all(tasks);
    return res.json({ success: true, data: results });
  } catch (error) {
    console.error('Global Sales search failed:', error);
    return res.status(500).json({ success: false, message: 'Unable to search Sales records.' });
  }
};

module.exports = { getGlobalSearch };
