const mongoose = require('mongoose');
const Activity = require('../models/Activity');
const Customer = require('../models/Customer');
const Lead = require('../models/Lead');
const OPF = require('../models/OPF');
const { ownerScope } = require('../utils/accessScope');
const { getPermissionValue } = require('../middleware/authMiddleware');
const { daysBetween, getEffectiveStatus, getTodayInKolkata } = require('../utils/activityStatus');

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalizeNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isQuotation = (lead) => Boolean(lead.quotationId || lead.leadStatus === 'Proposal Sent');
const getRevenue = (opf) => opf.revenue !== undefined && opf.revenue !== null && opf.revenue !== ''
  ? normalizeNumber(opf.revenue)
  : normalizeNumber(opf.quantity) * normalizeNumber(opf.unitPrice)
    + normalizeNumber(opf.serviceCost) + normalizeNumber(opf.freightCost);
const getMargin = (opf) => opf.margin !== undefined && opf.margin !== null && opf.margin !== ''
  ? normalizeNumber(opf.margin)
  : getRevenue(opf) - normalizeNumber(opf.quantity) * normalizeNumber(opf.vendorPrice)
    - normalizeNumber(opf.serviceCost) - normalizeNumber(opf.freightCost);

const customerScope = (req) => {
  const id = String(req.user?.id || '').trim();
  return ownerScope(req, { extraClauses: id ? [{ 'assignedEmployees.employeeId': id }] : [] });
};

const scopedQuery = (match, scope) => Object.keys(scope).length ? { $and: [match, scope] } : match;
const canViewModule = (req, moduleName) => req.user?.role === 'admin'
  || getPermissionValue(req.user?.permissions, moduleName, 'view');
const sortAndLimit = (query, sort = { createdDate: -1, createdAt: -1 }) =>
  query.sort(sort).limit(100).lean();

const dateKeyInKolkata = (value) => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const recordDate = (record) => record.createdDate || record.createdAt || null;
const roundOne = (value) => Math.round(value * 10) / 10;

const makePeriodSeries = (records, currentYear, currentMonth) => {
  const monthGroups = new Map();
  const quarterGroups = new Map();
  const yearGroups = new Map();
  for (const record of records) {
    const key = dateKeyInKolkata(recordDate(record));
    if (!key) continue;
    const year = Number(key.slice(0, 4));
    const month = Number(key.slice(5, 7));
    const quarter = Math.floor((month - 1) / 3) + 1;
    const values = { revenue: getRevenue(record), margin: getMargin(record) };
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const quarterKey = `${year}-Q${quarter}`;
    for (const [groups, groupKey] of [
      [monthGroups, monthKey],
      [quarterGroups, quarterKey],
      [yearGroups, String(year)],
    ]) {
      const current = groups.get(groupKey) || { revenue: 0, margin: 0 };
      current.revenue += values.revenue;
      current.margin += values.margin;
      groups.set(groupKey, current);
    }
  }

  const makeItem = (label, values = { revenue: 0, margin: 0 }) => ({
    label,
    revenue: values.revenue,
    margin: values.margin,
    marginPercent: values.revenue ? roundOne((values.margin / values.revenue) * 100) : 0,
  });
  const monthly = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(currentYear, currentMonth - 1 - offset, 1));
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const label = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    monthly.push(makeItem(label, monthGroups.get(key)));
  }
  const currentQuarter = Math.floor((currentMonth - 1) / 3) + 1;
  const quarterIndex = currentYear * 4 + currentQuarter - 1;
  const quarterly = [];
  for (let offset = 7; offset >= 0; offset -= 1) {
    const index = quarterIndex - offset;
    const year = Math.floor(index / 4);
    const quarter = (index % 4) + 1;
    quarterly.push(makeItem(`Q${quarter} ${year}`, quarterGroups.get(`${year}-Q${quarter}`)));
  }
  const yearly = [];
  for (let year = currentYear - 4; year <= currentYear; year += 1) {
    yearly.push(makeItem(String(year), yearGroups.get(String(year))));
  }
  return { monthly, quarterly, yearly };
};

const quotationAmount = (lead) => (Array.isArray(lead.products) ? lead.products : []).reduce((total, product) => {
  const quantity = normalizeNumber(product?.quantity);
  const unitPrice = normalizeNumber(product?.unitPrice);
  const taxMatch = String(product?.tax || '').match(/(\d+(?:\.\d+)?)/);
  const taxPercent = taxMatch ? normalizeNumber(taxMatch[1]) : 0;
  return total + quantity * unitPrice * (1 + taxPercent / 100);
}, 0);

const historyTitle = (type) => ({
  created: 'Customer Profile Created',
  assigned: 'Customer Assigned',
  unassigned: 'Customer Unassigned',
}[type] || 'Customer History');

const buildAssignmentHistory = (customer) => {
  const storedHistory = Array.isArray(customer.assignmentHistory) ? customer.assignmentHistory : [];
  const supportedHistory = storedHistory.filter((entry) => ['created', 'assigned', 'unassigned'].includes(entry.type));
  if (supportedHistory.length) return supportedHistory;
  if (storedHistory.length) {
    const migratedHistory = [{
      type: 'created',
      byName: customer.createdBy || '',
      byId: customer.createdById || '',
      note: 'Customer profile created',
      at: customer.createdAt || null,
    }];
    for (const entry of storedHistory) {
      const employees = entry.assignedEmployees || [];
      if (employees.length) {
        migratedHistory.push(...employees.map((employee) => ({
          type: 'assigned',
          employeeId: employee.employeeId || '',
          employeeName: employee.employeeName || '',
          byName: entry.assignedBy || '',
          byId: entry.assignedById || '',
          note: 'Assignment history migrated from legacy record',
          at: entry.assignedAt || customer.createdAt || null,
        })));
      } else if ((entry.previousEmployees || []).length) {
        migratedHistory.push({
          type: 'unassigned',
          byName: entry.assignedBy || '',
          byId: entry.assignedById || '',
          note: 'Assignment history migrated from legacy record',
          at: entry.assignedAt || customer.createdAt || null,
        });
      }
    }
    return migratedHistory;
  }
  const fallback = [{
    type: 'created',
    byName: customer.createdBy || '',
    byId: customer.createdById || '',
    note: 'Customer profile created',
    at: customer.createdAt || null,
  }];
  for (const employee of customer.assignedEmployees || []) {
    fallback.push({
      type: 'assigned',
      employeeId: employee.employeeId || '',
      employeeName: employee.employeeName || '',
      byName: customer.createdBy || '',
      byId: customer.createdById || '',
      note: 'Assignment history unavailable; using customer creation date',
      at: customer.createdAt || null,
    });
  }
  return fallback;
};

exports.getCustomerDetails = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid customer ID.' });
    }

    const customer = await Customer.findOne({
      $and: [{ _id: req.params.id }, customerScope(req)],
    }).select({ __v: 0 }).lean();
    if (!customer) {
      return res.status(404).json({ success: false, message: 'Customer not found.' });
    }

    const permissions = {
      activities: canViewModule(req, 'activities'),
      funnels: canViewModule(req, 'funnels'),
      quotations: canViewModule(req, 'quotations'),
      opf: canViewModule(req, 'opf'),
    };
    const companyName = String(customer.companyName || '');
    const companyMatcher = new RegExp(`^${escapeRegex(companyName)}$`, 'i');
    const activitiesMatch = {
      deletedAt: null,
      $or: [{ customerName: companyMatcher }, { company: companyMatcher }],
    };
    const leadsMatch = { companyName: companyMatcher };
    const opfsMatch = {
      $or: [{ customerId: customer._id }, { customerName: companyMatcher }],
    };
    const activityScope = ownerScope(req);
    const leadScope = ownerScope(req);
    const opfScope = ownerScope(req);

    const activityQuery = scopedQuery(activitiesMatch, activityScope);
    const quotationMatch = {
      $or: [
        { quotationId: { $exists: true, $nin: [null, ''] } },
        { leadStatus: 'Proposal Sent' },
      ],
    };
    const funnelMatch = {
      $and: [
        { quotationId: { $in: [null, ''] } },
        { leadStatus: { $ne: 'Proposal Sent' } },
      ],
    };
    const quotationQuery = scopedQuery({ $and: [leadsMatch, quotationMatch] }, leadScope);
    const funnelQuery = scopedQuery({ $and: [leadsMatch, funnelMatch] }, leadScope);
    const opfQuery = scopedQuery(opfsMatch, opfScope);

    const activityPromises = permissions.activities
      ? Promise.all([
        Activity.countDocuments(activityQuery),
        sortAndLimit(Activity.find(activityQuery), { activityDate: -1, createdAt: -1 }),
        Activity.findOne(activityQuery).sort({ activityDate: -1, createdAt: -1 }).select('activityDate').lean(),
      ])
      : Promise.resolve([0, [], null]);
    const quotationPromises = permissions.quotations
      ? Promise.all([
        Lead.countDocuments(quotationQuery),
        Lead.countDocuments(scopedQuery({ $and: [leadsMatch, quotationMatch, { leadStatus: 'Won' }] }, leadScope)),
        sortAndLimit(Lead.find(quotationQuery)),
      ])
      : Promise.resolve([0, 0, []]);
    const funnelPromises = permissions.funnels
      ? Promise.all([
        Lead.countDocuments(funnelQuery),
        sortAndLimit(Lead.find(funnelQuery)),
      ])
      : Promise.resolve([0, []]);
    const opfPromises = permissions.opf
      ? Promise.all([
        OPF.countDocuments(opfQuery),
        OPF.find(opfQuery).sort({ createdDate: -1, createdAt: -1 }).lean(),
        sortAndLimit(OPF.find(opfQuery)),
      ])
      : Promise.resolve([0, [], []]);

    const [
      [totalActivities, activityRecords, newestActivity],
      [totalQuotations, wonQuotations, quotationCandidates],
      [totalFunnels, funnelCandidates],
      [totalOpf, allOpfRecords, opfRecords],
    ] = await Promise.all([activityPromises, quotationPromises, funnelPromises, opfPromises]);
    const quotationRecords = quotationCandidates.filter(isQuotation);
    const funnelRecords = funnelCandidates.filter((lead) => !isQuotation(lead));

    const today = getTodayInKolkata();
    const currentYear = Number(today.slice(0, 4));
    const currentMonth = Number(today.slice(5, 7));
    const totalRevenue = permissions.opf ? allOpfRecords.reduce((sum, opf) => sum + getRevenue(opf), 0) : null;
    const totalMargin = permissions.opf ? allOpfRecords.reduce((sum, opf) => sum + getMargin(opf), 0) : null;
    let revenueChangePercent = null;
    let revenueCharts = { monthly: [], quarterly: [], yearly: [] };
    let topProducts = [];
    let topProduct = null;
    let lastDeal = null;

    if (permissions.opf) {
      const revenueByYear = new Map();
      const products = new Map();
      for (const opf of allOpfRecords) {
        const key = dateKeyInKolkata(recordDate(opf));
        if (key) {
          const year = Number(key.slice(0, 4));
          revenueByYear.set(year, (revenueByYear.get(year) || 0) + getRevenue(opf));
        }
        const product = String(opf.product || '').trim();
        if (product) {
          const group = products.get(product) || { product, deals: 0, revenue: 0 };
          group.deals += 1;
          group.revenue += getRevenue(opf);
          products.set(product, group);
        }
      }
      const lastYearRevenue = revenueByYear.get(currentYear - 1) || 0;
      if (lastYearRevenue !== 0) {
        revenueChangePercent = roundOne((((revenueByYear.get(currentYear) || 0) - lastYearRevenue) / lastYearRevenue) * 100);
      }
      revenueCharts = makePeriodSeries(allOpfRecords, currentYear, currentMonth);
      topProducts = [...products.values()]
        .sort((left, right) => right.deals - left.deals || right.revenue - left.revenue || left.product.localeCompare(right.product))
        .slice(0, 5);
      topProduct = topProducts.length
        ? { product: topProducts[0].product, deals: topProducts[0].deals }
        : null;
      if (allOpfRecords.length) {
        const opf = allOpfRecords[0];
        lastDeal = { opfNo: opf.opfNo || '', revenue: getRevenue(opf), date: recordDate(opf) };
      }
    }

    const assignmentHistory = buildAssignmentHistory(customer)
      .sort((left, right) => new Date(right.at || 0).getTime() - new Date(left.at || 0).getTime());
    const latestAssignment = assignmentHistory.find((entry) => entry.type === 'assigned');
    const assignedEmployees = (customer.assignedEmployees || []).map((employee) => ({
      employeeId: employee.employeeId || '',
      employeeName: employee.employeeName || '',
    }));
    const latestActivityDate = newestActivity?.activityDate || null;
    const activityDateKey = dateKeyInKolkata(latestActivityDate);
    const lastContact = activityDateKey
      ? { date: latestActivityDate, daysAgo: daysBetween(activityDateKey, today) }
      : null;
    const totalSteps = [
      permissions.activities ? totalActivities : 0,
      permissions.funnels ? totalFunnels : 0,
      permissions.quotations ? totalQuotations : 0,
      permissions.opf ? totalOpf : 0,
    ].filter((count) => count > 0).length;
    const dealConversionPercent = totalQuotations
      ? roundOne((wonQuotations / totalQuotations) * 100)
      : 0;

    return res.status(200).json({
      success: true,
      data: {
        customer: {
          id: String(customer._id),
          customerId: customer.customerId || '',
          companyName: customer.companyName || '',
          status: customer.status || '',
          accountType: customer.accountType || '',
          industry: customer.industry || '',
          gstNumber: customer.gstNumber || '',
          website: customer.website || '',
          contactName: customer.customerName || customer.contacts?.[0]?.name || '',
          email: customer.email || customer.contacts?.[0]?.email || '',
          phone: customer.phone || customer.contacts?.[0]?.phone || '',
          notes: customer.notes || '',
          createdBy: customer.createdBy || '',
          accountManager: customer.createdBy || '',
          createdAt: customer.createdAt || null,
          contacts: customer.contacts || [],
          documents: (customer.documents || []).map((document) => ({
            fileName: document.fileName || '',
            filePath: document.filePath || '',
            uploadDate: document.uploadDate || null,
            documentType: document.documentType || '',
          })),
          billToAddress: customer.billToAddress || {},
          shipToAddress: customer.shipToSameAsBilling ? customer.billToAddress || {} : customer.shipToAddress || {},
          assignedEmployees,
        },
        assignment: {
          assignedTo: assignedEmployees.map((employee) => employee.employeeName).filter(Boolean).join(', ') || 'Unassigned',
          assignedDate: latestAssignment?.at || customer.createdAt || null,
          history: assignmentHistory.map((entry) => ({
            type: entry.type,
            title: historyTitle(entry.type),
            employeeName: entry.employeeName || '',
            byName: entry.byName || '',
            note: entry.note || '',
            at: entry.at || null,
          })),
        },
        stats: {
          totalActivities: permissions.activities ? totalActivities : 0,
          totalFunnels: permissions.funnels ? totalFunnels : 0,
          totalQuotations: permissions.quotations ? totalQuotations : 0,
          totalOpf: permissions.opf ? totalOpf : 0,
          totalRevenue,
          revenueChangePercent,
          totalMargin,
          marginPercent: permissions.opf && totalRevenue
            ? roundOne((totalMargin / totalRevenue) * 100)
            : permissions.opf ? 0 : null,
          lastContact,
          lastDeal,
          topProduct,
          dealConversion: {
            won: permissions.quotations ? wonQuotations : 0,
            total: permissions.quotations ? totalQuotations : 0,
            percent: permissions.quotations ? dealConversionPercent : 0,
          },
          salesProgress: { completedSteps: totalSteps, totalSteps: 4 },
        },
        charts: {
          revenueMargin: revenueCharts,
          topProducts,
        },
        lists: {
          activities: activityRecords.map((activity) => ({
            id: String(activity._id),
            activityId: activity.activityId || '',
            type: activity.activityType || '',
            activityDate: activity.activityDate || '',
            followUpDate: activity.followUpDate || '',
            status: getEffectiveStatus(activity, today),
            assignedTo: activity.assignedUser || '',
          })),
          funnels: funnelRecords.map((lead) => ({
            id: String(lead._id),
            leadId: lead.leadId || '',
            status: lead.leadStatus || '',
            assignedTo: lead.assignedTo || '',
            createdDate: lead.createdDate || lead.createdAt || null,
            followUpDate: lead.followUpDate || '',
          })),
          quotations: quotationRecords.map((lead) => ({
            id: String(lead._id),
            quotationId: lead.quotationId || '',
            status: lead.leadStatus || '',
            amount: quotationAmount(lead),
            contactPerson: lead.contactPerson || '',
            createdDate: lead.createdDate || lead.createdAt || null,
          })),
          opfs: opfRecords.map((opf) => ({
            id: String(opf._id),
            opfNo: opf.opfNo || '',
            product: opf.product || '',
            quantity: normalizeNumber(opf.quantity),
            revenue: getRevenue(opf),
            margin: getMargin(opf),
            createdDate: recordDate(opf),
          })),
        },
        permissions,
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return res.status(500).json({ success: false, message: 'Unable to load customer details.' });
  }
};
