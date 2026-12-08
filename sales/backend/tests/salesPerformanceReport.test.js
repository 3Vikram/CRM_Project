const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  buildSalesPerformanceReport,
  createPdfToken,
  createSalesPerformancePdf,
  validateSalesReportPeriod,
  verifyPdfToken,
} = require('../services/salesPerformanceReportService');

const analyticsFixture = (overrides = {}) => ({
  companyName: 'Synov IT Services',
  periodLabel: '01 November 2026 – 30 November 2026',
  generatedAt: '2026-12-01T10:00:00.000Z',
  comparison: {
    periodLabel: '01 October 2026 – 31 October 2026',
    totalRevenue: 50000,
    totalLeads: 8,
    convertedLeads: 2,
  },
  kpis: {
    totalRevenue: 75000,
    totalLeads: 10,
    convertedLeads: 4,
    totalQuotations: 3,
    pendingQuotations: 1,
    customers: 8,
    totalMargin: 12000,
  },
  performanceReport: {
    pendingLeads: 5,
    followUpLeads: 2,
    proposalSentLeads: 1,
    newCustomers: 2,
    previousNewCustomers: 1,
    customerTypes: [
      { accountType: 'Corporate', count: 3 },
      { accountType: 'Individual', count: 5 },
    ],
    quotationTypes: { rent: 2, sold: 1, unclassified: 0 },
    acceptedQuotations: 1,
    rejectedQuotations: 1,
    eligibleQuotations: 2,
    completedActivities: 6,
    employeePerformance: [{
      employee: 'Asha Rao',
      leadsAssigned: 5,
      leadsConverted: 2,
      conversionRate: 40,
      activitiesCompleted: 3,
    }],
    revenueByEmployee: [{ employee: 'Asha Rao', revenue: 75000, deals: 2 }],
    revenueByCustomer: [{ customer: 'Northstar Ltd', revenue: 75000 }],
    quotationsByCustomer: [{ customer: 'Northstar Ltd', quotations: 2 }],
    leadSources: [{ source: 'Referral', leads: 4, converted: 2, conversionRate: 50 }],
    hasActualRevenueRecords: true,
    hasPreviousRevenueRecords: true,
    hasReliableMargin: true,
  },
  ...overrides,
});

test('validates full monthly, quarterly, yearly and custom report periods', () => {
  assert.deepEqual(
    validateSalesReportPeriod({ reportType: 'monthly', startDate: '2026-11-01', endDate: '2026-11-30' }),
    { startDate: '2026-11-01', endDate: '2026-11-30' },
  );
  assert.doesNotThrow(() => validateSalesReportPeriod({
    reportType: 'quarterly',
    startDate: '2026-10-01',
    endDate: '2026-12-31',
  }));
  assert.doesNotThrow(() => validateSalesReportPeriod({
    reportType: 'yearly',
    startDate: '2024-01-01',
    endDate: '2024-12-31',
  }));
  assert.doesNotThrow(() => validateSalesReportPeriod({
    reportType: 'custom',
    startDate: '2026-11-10',
    endDate: '2026-11-20',
  }));
});

test('rejects invalid dates and ranges that do not match the selected report type', () => {
  assert.throws(() => validateSalesReportPeriod({
    reportType: 'monthly',
    startDate: '2026-11-02',
    endDate: '2026-11-30',
  }), /complete calendar month/);
  assert.throws(() => validateSalesReportPeriod({
    reportType: 'quarterly',
    startDate: '2026-10-01',
    endDate: '2026-12-30',
  }), /complete calendar quarter/);
  assert.throws(() => validateSalesReportPeriod({
    reportType: 'yearly',
    startDate: '2026-01-01',
    endDate: '2026-12-30',
  }), /complete calendar year/);
  assert.throws(() => validateSalesReportPeriod({
    reportType: 'custom',
    startDate: '2026-02-30',
    endDate: '2026-03-01',
  }), /invalid/);
  assert.throws(() => validateSalesReportPeriod({
    reportType: 'custom',
    startDate: '2026-11-20',
    endDate: '2026-11-10',
  }), /must not be after/);
});

test('builds management prose from CRM figures and keeps actual revenue distinct', () => {
  const report = buildSalesPerformanceReport(analyticsFixture(), {
    reportType: 'monthly',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  });
  const content = report.sections.flatMap((section) => [
    section.title,
    ...section.paragraphs,
    ...(section.metrics || []).map((item) => `${item.label} ${item.value}`),
    ...(section.tables || []).flatMap((table) => table.rows.flat()),
  ]).join('\n');

  assert.equal(report.title, 'SALES PERFORMANCE REPORT');
  assert.equal(report.sections.length, 9);
  assert.match(content, /75/);
  assert.match(content, /50/);
  assert.match(content, /Northstar Ltd/);
  assert.match(content, /Rent quotations/);
  assert.match(content, /Lead volume change vs previous period 25\.0%/);
  assert.match(content, /Lead conversion rate change \+15\.0 percentage points/);
  assert.match(report.sections[4].tables[0].title, /alphabetical; not a ranking/i);
  assert.equal(report.sections.some((section) => /chart|graph/i.test(section.title)), false);
});

test('uses N/A rather than treating missing revenue or zero denominators as known values', () => {
  const report = buildSalesPerformanceReport(analyticsFixture({
    comparison: { periodLabel: '01 October 2026 – 31 October 2026', totalRevenue: 0 },
    kpis: {
      totalRevenue: 0,
      totalLeads: 0,
      convertedLeads: 0,
      totalQuotations: 0,
      pendingQuotations: 0,
      customers: 0,
      totalMargin: 0,
    },
    performanceReport: {
      pendingLeads: 0,
      newCustomers: 0,
      previousNewCustomers: 0,
      quotationTypes: { rent: 0, sold: 0, unclassified: 0 },
      acceptedQuotations: 0,
      rejectedQuotations: 0,
      eligibleQuotations: 0,
      completedActivities: 0,
      employeePerformance: [],
      revenueByEmployee: [],
      revenueByCustomer: [],
      quotationsByCustomer: [],
      leadSources: [],
      hasActualRevenueRecords: false,
      hasPreviousRevenueRecords: false,
      hasReliableMargin: false,
    },
  }), {
    reportType: 'custom',
    startDate: '2026-11-01',
    endDate: '2026-11-03',
  });

  const content = report.sections.flatMap((section) => [
    ...section.paragraphs,
    ...(section.metrics || []).map((item) => `${item.label} ${item.value}`),
  ]).join('\n');
  assert.match(content, /No actual order-form revenue records/);
  assert.match(content, /Lead conversion rate N\/A/);
  assert.match(content, /Quotation conversion rate \(decided quotations\) N\/A/);
  assert.match(content, /Revenue growth \/ decline N\/A/);
});

test('PDF token is tied to the authenticated user, report ID, expiry and PDF bytes', () => {
  const pdfBuffer = Buffer.from('%PDF-1.4 test content');
  const options = {
    userId: 'employee-1',
    reportId: 'report-1',
    expiresAt: Date.now() + 60_000,
    pdfBuffer,
  };
  const token = createPdfToken(options);
  assert.equal(verifyPdfToken({ ...options, token }), true);
  assert.equal(verifyPdfToken({ ...options, userId: 'employee-2', token }), false);
  assert.equal(verifyPdfToken({ ...options, reportId: 'report-2', token }), false);
  assert.equal(verifyPdfToken({ ...options, pdfBuffer: Buffer.from('%PDF-tampered'), token }), false);
  assert.equal(verifyPdfToken({ ...options, token, now: options.expiresAt }), false);
});

const fontPath = process.env.REPORT_TIMES_FONT_PATH || 'C:\\Windows\\Fonts\\times.ttf';
test('generates a text-only Times New Roman PDF with all report sections', {
  skip: !fs.existsSync(fontPath),
}, async () => {
  const report = buildSalesPerformanceReport(analyticsFixture(), {
    reportType: 'monthly',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  });
  const pdf = await createSalesPerformancePdf(report);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 2000);
  const pageCount = Number(pdf.toString('latin1').match(/\/Type\s*\/Pages[\s\S]{0,500}?\/Count\s+(\d+)/)?.[1]);
  assert.ok(Number.isInteger(pageCount) && pageCount > 0 && pageCount <= report.sections.length + 1, 'PDF should not append unnecessary blank pages');
});
