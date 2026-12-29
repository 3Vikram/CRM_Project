const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { buildSalesAnalyticsWorkbook } = require('../utils/salesAnalyticsWorkbook');

const expectedSheets = [
  'Summary',
  'Revenue Breakdown',
  'Sales Funnel',
  'Lead Conversion',
  'Lead Sources',
  'Revenue Trend',
  'Revenue and Margin',
  'Product Trend',
  'Customer Breakdown',
  'Employee Breakdown',
  'Employee Performance',
  'Leads Assigned',
  'Leads Converted',
  'Activities Completed',
  'Product Breakdown',
  'Products in Quotations',
  'Customer Acquisition',
  'Customer Distribution',
  'Quotations by Customer',
  'Quotation Status',
  'Activity Types',
  'Activity Status',
  'Activity Completion',
  'Upcoming Follow-ups',
];

const analyticsData = {
  companyName: 'Existing company profile name',
  periodLabel: '2026-12-01 – 2026-12-22',
  generatedAt: '2026-12-22T07:40:00.000Z',
  kpis: {
    totalRevenue: 125000.5,
    totalDeals: 14,
    totalLeads: 10,
    convertedLeads: 4,
    totalQuotations: 8,
    conversionRate: 40,
    pendingQuotations: 3,
    wonDeals: 5,
    lostDeals: 2,
    orders: 5,
    totalMargin: 24500.25,
    customers: 9,
    activities: 17,
    opportunities: 10,
    pendingFollowUps: 2,
  },
  breakdown: {
    revenue: [
      { employee: 'A. Patel', customer: 'Northstar Systems', product: 'Managed services', revenue: 125000.5, margin: 24500.25, date: '2026-12-04' },
    ],
    funnel: [{ stage: 'Won', count: 5 }],
    customers: [{ customer: 'Northstar Systems', revenue: 125000.5 }],
    employees: [{ employee: 'A. Patel', deals: 5 }],
    products: [{ product: 'Managed services', revenue: 125000.5 }],
  },
  charts: {
    leadConversion: [{ status: 'Converted', count: 4 }, { status: 'Pending', count: 6 }],
    leadSources: [{ source: 'Referral', count: 4 }],
    revenueTrend: [{ label: 'December', revenue: 125000.5 }],
    revenueMarginByMonth: [{ label: 'December', revenue: 125000.5, margin: 24500.25 }],
    productTrend: [{ product: 'Managed services', values: [{ label: 'December', revenue: 125000.5 }] }],
    employeePerformance: [{ employee: 'A. Patel', leadsAssigned: 6, leadsConverted: 4 }],
    leadsAssignedByEmployee: [{ employee: 'A. Patel', count: 6 }],
    leadsConvertedByEmployee: [{ employee: 'A. Patel', count: 4 }],
    completedActivitiesByEmployee: [{ employee: 'A. Patel', count: 5 }],
    productQuotationCounts: [{ product: 'Managed services', quantity: 3 }],
    customerAcquisition: [{ label: 'December', count: 2 }],
    customerDistribution: [{ type: 'Business', count: 9 }],
    quotationsByCustomer: [{ customer: 'Northstar Systems', quotations: 3 }],
    quotationStatus: [{ status: 'Pending', count: 3 }],
    activityByType: [{ type: 'Call', count: 7 }],
    activityByStatus: [{ status: 'Completed', count: 5 }],
    activityCompletion: [{ label: 'December', count: 5 }],
    upcomingFollowUps: [{ customer: 'Northstar Systems', date: '2026-12-24' }],
  },
};

test('builds the downloaded analytics workbook with formatted worksheets and unchanged report values', async () => {
  const buffer = await buildSalesAnalyticsWorkbook(analyticsData);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), expectedSheets);

  const summary = workbook.getWorksheet('Summary');
  assert.equal(summary.getCell('A1').value, 'Synov IT Services Pvt Ltd – Sales Analytics Report');
  assert.equal(summary.getCell('A1').isMerged, true);
  assert.equal(summary.getCell('A1').fill.fgColor.argb, 'FF17233C');
  assert.equal(summary.getColumn(1).width, 38);
  assert.equal(summary.getColumn(2).width, 24);
  assert.equal(summary.getCell('A5').value, 'Metric');
  assert.equal(summary.getCell('B5').value, 'Value');
  assert.equal(summary.getCell('B6').value, 125000.5);
  assert.match(summary.getCell('B6').numFmt, /#,\#\#0\.00/);
  assert.equal(summary.getCell('B11').value, 40);
  assert.equal(summary.getCell('B11').numFmt, '0.0"%"');
  assert.equal(summary.getCell('A8').value, 'Total Leads');
  assert.equal(summary.getCell('A6').font.bold, true);
  assert.equal(summary.getCell('A5').font.color.argb, 'FFFFFFFF');
  assert.ok(summary.autoFilter);
  assert.equal(summary.views[0].ySplit, 5);

  const revenue = workbook.getWorksheet('Revenue Breakdown');
  assert.equal(revenue.getCell('A5').value, 'employee');
  assert.equal(revenue.getCell('D6').value, 125000.5);
  assert.match(revenue.getCell('D6').numFmt, /#,\#\#0\.00/);
  assert.equal(revenue.getColumn(1).width, 38);
  assert.equal(revenue.getColumn(2).width, 24);
  assert.ok(revenue.getColumn(6).width >= '2026-12-04'.length);
  assert.ok(revenue.autoFilter);
  assert.equal(revenue.getCell('A1').fill.fgColor.argb, 'FF17233C');
  assert.equal(revenue.getCell('A5').fill.fgColor.argb, 'FF5141A8');
  assert.equal(revenue.pageSetup.orientation, 'landscape');
  assert.equal(revenue.pageSetup.margins.left, 0.25);
  assert.equal(revenue.pageSetup.printArea, 'A1:F6');

  assert.equal(workbook.getWorksheet('Sales Funnel').getCell('B6').numFmt, '#,##0;[Red]-#,##0');
  const leadConversion = workbook.getWorksheet('Lead Conversion');
  assert.equal(leadConversion.getCell('B5').value, 10);
  assert.equal(leadConversion.getCell('B6').value, 4);
  assert.equal(leadConversion.getCell('B7').value, 40);
  assert.equal(leadConversion.getCell('B7').numFmt, '0.0"%"');
  assert.equal(leadConversion.getCell('A9').value, 'status');
  assert.equal(leadConversion.getCell('B10').value, 4);
  assert.equal(workbook.getWorksheet('Lead Sources').getCell('A5').value, 'source');
  workbook.worksheets.forEach((worksheet) => {
    assert.equal(worksheet.getCell('A1').fill.fgColor.argb, 'FF17233C', `${worksheet.name} has a styled title`);
    assert.equal(worksheet.getColumn(1).width, 38, `${worksheet.name} has readable first-column width`);
    assert.equal(worksheet.getColumn(2).width, 24, `${worksheet.name} has readable second-column width`);
  });
});
