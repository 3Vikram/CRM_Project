const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_TYPES = ['monthly', 'quarterly', 'yearly', 'custom'];
const CONFIDENTIALITY = 'Confidential – Internal Management Report';
const moneyFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});
const countFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

const parseDateKey = (value) => {
  const key = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error('Report dates must use YYYY-MM-DD format.');
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== key) {
    throw new Error('Report date range is invalid.');
  }
  return date;
};

const formatDate = (dateKey) => {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const validateSalesReportPeriod = ({ reportType, startDate, endDate }) => {
  if (!REPORT_TYPES.includes(reportType)) throw new Error('Select a valid report type.');
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);
  if (start > end) throw new Error('Report start date must not be after the end date.');

  if (reportType === 'monthly') {
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    if (start.getUTCDate() !== 1 || start.getUTCFullYear() !== end.getUTCFullYear()
      || start.getUTCMonth() !== end.getUTCMonth() || end.getUTCDate() !== lastDay.getUTCDate()) {
      throw new Error('Monthly reports must cover one complete calendar month.');
    }
  } else if (reportType === 'quarterly') {
    const startMonth = Math.floor(start.getUTCMonth() / 3) * 3;
    const quarterEnd = new Date(Date.UTC(start.getUTCFullYear(), startMonth + 3, 0));
    if (start.getUTCDate() !== 1 || start.getUTCMonth() !== startMonth
      || start.getUTCFullYear() !== end.getUTCFullYear()
      || startMonth + 2 !== end.getUTCMonth() || end.getUTCDate() !== quarterEnd.getUTCDate()) {
      throw new Error('Quarterly reports must cover one complete calendar quarter.');
    }
  } else if (reportType === 'yearly'
    && (start.getUTCMonth() !== 0 || start.getUTCDate() !== 1
      || end.getUTCFullYear() !== start.getUTCFullYear()
      || end.getUTCMonth() !== 11 || end.getUTCDate() !== 31)) {
    throw new Error('Yearly reports must cover one complete calendar year.');
  }

  return { startDate: String(startDate), endDate: String(endDate) };
};

const formatCount = (value) => countFormat.format(Number(value || 0));
const formatMoney = (value) => moneyFormat.format(Number(value || 0));
const formatPercent = (value) => Number.isFinite(value) ? `${value.toFixed(1)}%` : 'N/A';
const percentOf = (numerator, denominator) => denominator ? (numerator / denominator) * 100 : null;
const growthOf = (current, previous, currentAvailable, previousAvailable) => (
  currentAvailable && previousAvailable && previous !== 0
    ? ((current - previous) / previous) * 100
    : null
);
const describeChange = (label, value) => {
  if (!Number.isFinite(value)) return `${label} change was not available`;
  if (value > 0) return `${label} increased by ${formatPercent(value)}`;
  if (value < 0) return `${label} declined by ${formatPercent(Math.abs(value))}`;
  return `${label} was unchanged`;
};
const pluralize = (count, singular, plural = `${singular}s`) => Number(count) === 1 ? singular : plural;
const currencyValue = (value, available) => (available ? formatMoney(value) : 'No actual records');
const metric = (label, value) => ({ label, value: String(value) });
const displayName = (value) => String(value || 'Not recorded').trim() || 'Not recorded';

const buildSalesPerformanceReport = (analytics, { reportType, startDate, endDate }) => {
  const details = analytics.performanceReport || {};
  const kpis = analytics.kpis || {};
  const previous = analytics.comparison || {};
  const totalLeads = Number(kpis.totalLeads || 0);
  const convertedLeads = Number(kpis.convertedLeads || 0);
  const pendingLeads = Number(details.pendingLeads || 0);
  const conversionRate = percentOf(convertedLeads, totalLeads);
  const previousLeads = Number(previous.totalLeads || 0);
  const previousConvertedLeads = Number(previous.convertedLeads || 0);
  const previousConversionRate = percentOf(previousConvertedLeads, previousLeads);
  const leadVolumeGrowth = growthOf(totalLeads, previousLeads, true, true);
  const conversionRateChange = conversionRate !== null && previousConversionRate !== null
    ? conversionRate - previousConversionRate
    : null;
  const pendingRate = percentOf(pendingLeads, totalLeads);
  const currentRevenue = Number(kpis.totalRevenue || 0);
  const previousRevenue = Number(previous.totalRevenue || 0);
  const hasRevenue = Boolean(details.hasActualRevenueRecords);
  const hasPreviousRevenue = Boolean(details.hasPreviousRevenueRecords);
  const revenueGrowth = growthOf(currentRevenue, previousRevenue, hasRevenue, hasPreviousRevenue);
  const newCustomers = Number(details.newCustomers || 0);
  const previousNewCustomers = Number(details.previousNewCustomers || 0);
  const customerGrowth = growthOf(newCustomers, previousNewCustomers, true, true);
  const customers = Number(kpis.customers || 0);
  const customerAcquisitionRate = percentOf(newCustomers, customers);
  const quotationTypes = details.quotationTypes || { rent: 0, sold: 0, unclassified: 0 };
  const eligibleQuotations = Number(details.eligibleQuotations || 0);
  const acceptedQuotations = Number(details.acceptedQuotations || 0);
  const quotationConversion = percentOf(acceptedQuotations, eligibleQuotations);
  const typeCounts = Array.isArray(details.customerTypes) ? details.customerTypes : [];
  const corporateTypes = new Set(['business', 'enterprise', 'corporate', 'government']);
  const corporateCustomers = typeCounts
    .filter((item) => corporateTypes.has(String(item.accountType || '').toLowerCase()))
    .reduce((sum, item) => sum + Number(item.count || 0), 0);
  const individualCustomers = typeCounts
    .filter((item) => String(item.accountType || '').toLowerCase() === 'individual')
    .reduce((sum, item) => sum + Number(item.count || 0), 0);
  const reportEmployees = Array.isArray(details.employeePerformance) ? details.employeePerformance : [];
  const revenueByCustomer = Array.isArray(details.revenueByCustomer) ? details.revenueByCustomer : [];
  const revenueByEmployee = Array.isArray(details.revenueByEmployee) ? details.revenueByEmployee : [];
  const quotationsByCustomer = Array.isArray(details.quotationsByCustomer) ? details.quotationsByCustomer : [];
  const leadSources = Array.isArray(details.leadSources) ? details.leadSources : [];
  const periodLabel = `${formatDate(startDate)} – ${formatDate(endDate)}`;
  const reportTypeLabel = ({
    monthly: 'Monthly Report',
    quarterly: 'Quarterly Report',
    yearly: 'Yearly Report',
    custom: 'Custom Date Range',
  })[reportType];
  const generatedAt = new Date(analytics.generatedAt || Date.now()).toISOString();
  const comparisonLabel = previous.periodLabel || 'the immediately preceding equivalent period';
  const revenueGrowthText = formatPercent(revenueGrowth);
  const customerGrowthText = formatPercent(customerGrowth);
  const revenueChange = describeChange('Revenue', revenueGrowth);
  const customerChange = describeChange('New customer acquisition', customerGrowth);
  const leadVolumeChange = describeChange('Lead volume', leadVolumeGrowth);
  const conversionChangeText = Number.isFinite(conversionRateChange)
    ? `${conversionRateChange > 0 ? '+' : ''}${conversionRateChange.toFixed(1)} percentage points`
    : 'N/A';
  const actualRevenueText = currencyValue(currentRevenue, hasRevenue);
  const previousRevenueText = currencyValue(previousRevenue, hasPreviousRevenue);
  const leadConversionText = formatPercent(conversionRate);
  const pendingLeadText = formatPercent(pendingRate);
  const followUpLeads = Number(details.followUpLeads || 0);
  const proposalSentLeads = Number(details.proposalSentLeads || 0);

  const executiveSummary = hasRevenue
    ? `During ${periodLabel}, the Sales Department recorded ${actualRevenueText} in actual revenue from CRM order forms. The period included ${formatCount(totalLeads)} eligible leads, of which ${formatCount(convertedLeads)} converted (${leadConversionText}), and ${formatCount(newCustomers)} new customers were acquired. Compared with ${comparisonLabel}, ${revenueChange.toLowerCase()}, ${leadVolumeChange.toLowerCase()}, and the lead conversion rate changed by ${conversionChangeText}; ${customerChange.toLowerCase()}.`
    : `During ${periodLabel}, ${formatCount(totalLeads)} eligible leads were recorded, with ${formatCount(convertedLeads)} converted (${leadConversionText}), and ${formatCount(newCustomers)} new customers acquired. No actual order-form revenue records were available for this period, so revenue performance and its growth cannot be quantified. Compared with ${comparisonLabel}, ${leadVolumeChange.toLowerCase()} and the lead conversion rate changed by ${conversionChangeText}; ${customerChange.toLowerCase()}.`;
  const leadObservation = totalLeads
    ? `${formatCount(convertedLeads)} of ${formatCount(totalLeads)} eligible leads converted, a conversion rate of ${leadConversionText}. ${formatCount(pendingLeads)} remain open (${pendingLeadText}); ${formatCount(followUpLeads)} ${followUpLeads === 1 ? 'is' : 'are'} in Follow-up status and ${formatCount(proposalSentLeads)} ${pluralize(proposalSentLeads, 'quotation')} ${proposalSentLeads === 1 ? 'is' : 'are'} at Proposal Sent.`
    : 'No eligible lead records were received in the selected period, so a period conversion rate cannot be calculated.';
  const revenueObservation = hasRevenue
    ? `Actual revenue from recorded order forms was ${actualRevenueText}; the immediately preceding equivalent period recorded ${previousRevenueText}. ${revenueChange} versus that period. Quotation values and pipeline estimates are not included in actual revenue.`
    : 'No actual order-form records were available in the selected period. Quotation values and pipeline estimates are not treated as realized revenue.';
  const customerObservation = customers
    ? `${formatCount(newCustomers)} new ${pluralize(newCustomers, 'customer')} ${newCustomers === 1 ? 'was' : 'were'} added during the period, equal to ${formatPercent(customerAcquisitionRate)} of ${formatCount(customers)} customers recorded by period end. ${customerChange} versus the preceding equivalent period.`
    : 'No customers were recorded by the end of the selected period; customer acquisition percentages are therefore not applicable.';
  const employeeObservation = reportEmployees.length
    ? `Employee measures below include only authorized CRM assignments, order forms and completed activities available for this reporting scope. Conversion percentages are calculated only for employees with assigned leads; no leaderboard is inferred from incomplete employee data.`
    : 'No employee-level lead, revenue or activity records were available for comparison in this reporting scope.';
  const quotationObservation = Number(kpis.totalQuotations || 0)
    ? `${formatCount(Number(kpis.totalQuotations || 0))} quotation records were created in the period. ${formatCount(acceptedQuotations)} ${pluralize(acceptedQuotations, 'was', 'were')} accepted/converted and ${formatCount(Number(details.rejectedQuotations || 0))} ${pluralize(Number(details.rejectedQuotations || 0), 'was', 'were')} marked Lost; the conversion rate among decided quotations is ${formatPercent(quotationConversion)}.`
    : 'No quotation records were created in the selected period, so quotation conversion is not applicable.';

  const customerRows = revenueByCustomer.slice(0, 5).map((row) => [
    displayName(row.customer),
    formatMoney(row.revenue),
    formatPercent(percentOf(Number(row.revenue || 0), currentRevenue)),
  ]);
  const quotationCustomerRows = quotationsByCustomer.slice(0, 5).map((row) => [
    displayName(row.customer),
    formatCount(row.quotations),
  ]);
  const employeeRows = reportEmployees.map((row) => [
    displayName(row.employee),
    formatCount(row.leadsAssigned),
    formatCount(row.leadsConverted),
    formatPercent(row.conversionRate),
    revenueByEmployee.find((entry) => entry.employee === row.employee)
      ? formatMoney(revenueByEmployee.find((entry) => entry.employee === row.employee).revenue)
      : 'No recorded revenue',
    formatCount(row.activitiesCompleted),
  ]);
  const sourceRows = leadSources.slice(0, 10).map((row) => [
    displayName(row.source),
    formatCount(row.leads),
    formatCount(row.converted),
    formatPercent(row.conversionRate),
  ]);
  const customerTypeRows = typeCounts.map((row) => [displayName(row.accountType), formatCount(row.count)]);
  const findings = [];
  if (totalLeads) findings.push(`${formatCount(convertedLeads)} of ${formatCount(totalLeads)} leads converted (${leadConversionText}); ${formatCount(pendingLeads)} remain pending.`);
  else findings.push('No eligible leads were recorded in this period, so lead conversion performance is unavailable.');
  if (hasRevenue) findings.push(`Actual order-form revenue was ${actualRevenueText}; ${revenueChange.toLowerCase()} from the previous period.`);
  else findings.push('Actual revenue could not be assessed because no order-form records were available.');
  if (newCustomers) findings.push(`${formatCount(newCustomers)} new ${pluralize(newCustomers, 'customer')} were acquired; ${customerChange.toLowerCase()} from the previous period.`);
  else findings.push('No new customer records were added in this period.');
  if (proposalSentLeads) findings.push(`${formatCount(proposalSentLeads)} ${pluralize(proposalSentLeads, 'quotation')} ${proposalSentLeads === 1 ? 'remains' : 'remain'} at Proposal Sent and may need a next-step review.`);
  if (details.hasReliableMargin) findings.push(`Recorded gross margin for the period was ${formatMoney(kpis.totalMargin)}.`);

  const recommendations = [];
  if (pendingLeads) recommendations.push(`Assign next actions and follow-up dates for the ${formatCount(pendingLeads)} pending leads before the next review.`);
  if (proposalSentLeads) recommendations.push(`Review the ${formatCount(proposalSentLeads)} Proposal Sent ${pluralize(proposalSentLeads, 'lead')} and document customer decisions or blockers.`);
  if (hasRevenue && revenueGrowth < 0) recommendations.push('Review the order forms contributing to the revenue decline and prioritize opportunities with verified customer intent.');
  if (!hasRevenue) recommendations.push('Ensure completed sales are recorded through the existing order-form workflow so realized revenue can be assessed accurately.');
  if (leadSources.length > 1) recommendations.push(`Review lead-source conversion rates and focus follow-up capacity on sources with the strongest observed conversion.`);
  if (!recommendations.length) recommendations.push('Continue recording lead outcomes, order forms and activities consistently so the next period review can measure changes reliably.');

  const conclusion = hasRevenue
    ? `The Sales Department recorded ${actualRevenueText} in actual revenue for ${periodLabel}, alongside a ${leadConversionText} lead conversion rate and ${formatCount(newCustomers)} new ${pluralize(newCustomers, 'customer')}. Management attention should focus on the ${formatCount(pendingLeads)} pending ${pluralize(pendingLeads, 'lead')}${proposalSentLeads ? ` and ${formatCount(proposalSentLeads)} ${pluralize(proposalSentLeads, 'proposal')} awaiting a decision` : ''}, while maintaining accurate order-form, customer and activity records.`
    : `The available CRM records show ${formatCount(totalLeads)} eligible leads, ${formatCount(convertedLeads)} conversions and ${formatCount(newCustomers)} new customers for ${periodLabel}. Actual revenue was not available from order-form records, so financial performance cannot be concluded from this report; management should review pending opportunities and ensure completed sales are recorded.`;

  return {
    companyName: String(analytics.companyName || 'SYNOV IT SERVICES').trim() || 'SYNOV IT SERVICES',
    title: 'SALES PERFORMANCE REPORT',
    reportType,
    reportTypeLabel,
    startDate,
    endDate,
    periodLabel,
    comparisonLabel,
    generatedAt,
    confidentiality: CONFIDENTIALITY,
    sections: [
      {
        title: 'Executive Summary',
        paragraphs: [executiveSummary],
        metrics: [
          metric('Actual revenue', actualRevenueText),
          metric('Total leads received', formatCount(totalLeads)),
          metric('Previous period leads received', formatCount(previousLeads)),
          metric('Leads converted', formatCount(convertedLeads)),
          metric('Lead conversion rate', leadConversionText),
          metric('Lead volume change vs previous period', formatPercent(leadVolumeGrowth)),
          metric('Lead conversion rate change', conversionChangeText),
          metric('New customers acquired', formatCount(newCustomers)),
          metric('Revenue change vs previous period', revenueGrowthText),
        ],
      },
      {
        title: 'Lead Performance Analysis',
        paragraphs: [leadObservation],
        metrics: [
          metric('Total leads received', formatCount(totalLeads)),
          metric('Previous period leads received', formatCount(previousLeads)),
          metric('Leads converted', formatCount(convertedLeads)),
          metric('Pending leads', formatCount(pendingLeads)),
          metric('Pending lead percentage', pendingLeadText),
          metric('Follow-up leads', formatCount(Number(details.followUpLeads || 0))),
          metric('Proposal Sent leads', formatCount(Number(details.proposalSentLeads || 0))),
        ],
        tables: sourceRows.length ? [{
          title: 'Lead source performance',
          headers: ['Lead source', 'Leads', 'Converted', 'Conversion rate'],
          rows: sourceRows,
        }] : [],
      },
      {
        title: 'Revenue Performance Analysis',
        paragraphs: [revenueObservation],
        metrics: [
          metric('Actual revenue', actualRevenueText),
          metric('Previous period revenue', previousRevenueText),
          metric('Revenue growth / decline', revenueGrowthText),
          ...(details.hasReliableMargin ? [metric('Recorded revenue margin', formatMoney(kpis.totalMargin))] : []),
        ],
        tables: [
          ...(customerRows.length ? [{
            title: 'Top customers by actual revenue',
            headers: ['Customer', 'Actual revenue', 'Revenue contribution'],
            rows: customerRows,
          }] : []),
          ...(revenueByEmployee.length ? [{
            title: 'Revenue contribution by employee',
            headers: ['Employee', 'Actual revenue', 'Order forms'],
            rows: revenueByEmployee.slice(0, 10).map((row) => [
              displayName(row.employee),
              formatMoney(row.revenue),
              formatCount(row.deals),
            ]),
          }] : []),
        ],
      },
      {
        title: 'Customer Performance Analysis',
        paragraphs: [customerObservation],
        metrics: [
          metric('Total customers by period end', formatCount(customers)),
          metric('New customers acquired', formatCount(newCustomers)),
          metric('Customer acquisition percentage', formatPercent(customerAcquisitionRate)),
          metric('New-customer growth vs previous period', customerGrowthText),
          metric('Corporate / business customers', formatCount(corporateCustomers)),
          metric('Individual customers', formatCount(individualCustomers)),
        ],
        tables: [
          ...(customerTypeRows.length ? [{
            title: 'Customer distribution by CRM account type',
            headers: ['Account type', 'Customers'],
            rows: customerTypeRows,
          }] : []),
          ...(quotationCustomerRows.length ? [{
            title: 'Customers with the most quotations',
            headers: ['Customer', 'Quotations'],
            rows: quotationCustomerRows,
          }] : []),
        ],
      },
      {
        title: 'Employee Performance Analysis',
        paragraphs: [employeeObservation],
        metrics: [
          metric('Completed activities', formatCount(Number(details.completedActivities || 0))),
          metric('Employees with period activity', formatCount(reportEmployees.length)),
        ],
        tables: employeeRows.length ? [{
          title: 'Employee results (alphabetical; not a ranking)',
          headers: ['Employee', 'Leads assigned', 'Converted', 'Conversion rate', 'Actual revenue', 'Activities completed'],
          rows: employeeRows,
        }] : [],
      },
      {
        title: 'Quotation Performance Analysis',
        paragraphs: [quotationObservation],
        metrics: [
          metric('Total quotations', formatCount(Number(kpis.totalQuotations || 0))),
          metric('Rent quotations', formatCount(quotationTypes.rent)),
          metric('Sold quotations', formatCount(quotationTypes.sold)),
          ...(quotationTypes.unclassified ? [metric('Quotations with no recognized type', formatCount(quotationTypes.unclassified))] : []),
          metric('Accepted / converted quotations', formatCount(acceptedQuotations)),
          metric('Pending quotations', formatCount(Number(kpis.pendingQuotations || 0))),
          metric('Quotation conversion rate (decided quotations)', formatPercent(quotationConversion)),
        ],
      },
      {
        title: 'Key Findings and Observations',
        paragraphs: findings,
      },
      {
        title: 'Recommendations and Action Plan',
        paragraphs: recommendations,
      },
      {
        title: 'Final Management Conclusion',
        paragraphs: [conclusion],
      },
    ],
  };
};

const findTimesNewRoman = () => {
  const windowsDirectory = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    process.env.REPORT_TIMES_FONT_PATH,
    path.join(windowsDirectory, 'Fonts', 'times.ttf'),
    '/Library/Fonts/Times New Roman.ttf',
    '/System/Library/Fonts/Supplemental/Times New Roman.ttf',
    '/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf',
    '/usr/share/fonts/truetype/msttcorefonts/times.ttf',
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
};

const ensurePdfSpace = (doc, requiredHeight) => {
  const top = doc.page.margins.top;
  const bottom = doc.page.height - doc.page.margins.bottom;
  const atPageStart = doc.y <= top + 1;
  if (!atPageStart && doc.y + requiredHeight > bottom) doc.addPage();
};

const addPdfTable = (doc, fontPath, table) => {
  const left = doc.page.margins.left;
  const pageWidth = doc.page.width - left - doc.page.margins.right;
  const columnWidth = pageWidth / table.headers.length;
  const drawHeader = () => {
    const headerHeight = 24;
    const y = doc.y;
    doc.save().fillColor('#eaf1fb').rect(left, y, pageWidth, headerHeight).fill().restore();
    doc.font(fontPath).fontSize(8).fillColor('#17345b');
    table.headers.forEach((header, index) => {
      doc.text(String(header), left + index * columnWidth + 4, y + 6, { width: columnWidth - 8, height: 16 });
    });
    doc.y = y + headerHeight;
  };
  const drawRow = (row) => {
    const values = row.map((value) => String(value ?? ''));
    doc.font(fontPath).fontSize(8);
    const height = Math.max(22, ...values.map((value) => doc.heightOfString(value, { width: columnWidth - 8 }))) + 8;
    if (doc.y + height > doc.page.height - doc.page.margins.bottom - 20) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    doc.save().strokeColor('#d9e0ea').rect(left, y, pageWidth, height).stroke().restore();
    values.forEach((value, index) => {
      if (index > 0) {
        doc.save().strokeColor('#d9e0ea')
          .moveTo(left + index * columnWidth, y)
          .lineTo(left + index * columnWidth, y + height)
          .stroke().restore();
      }
      doc.font(fontPath).fontSize(8).fillColor('#263445')
        .text(value, left + index * columnWidth + 4, y + 4, { width: columnWidth - 8 });
    });
    doc.y = y + height;
  };

  ensurePdfSpace(doc, 48);
  doc.moveDown(0.35);
  doc.x = left;
  doc.font(fontPath).fontSize(10).fillColor('#243b5a')
    .text(table.title, left, doc.y, { width: pageWidth, align: 'left' });
  doc.moveDown(0.25);
  drawHeader();
  table.rows.forEach(drawRow);
  doc.moveDown(0.5);
};

const createSalesPerformancePdf = async (report) => {
  const fontPath = findTimesNewRoman();
  if (!fontPath) {
    throw new Error('Times New Roman is not installed on the report server. Configure REPORT_TIMES_FONT_PATH.');
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 58, right: 48, bottom: 62, left: 48 },
      bufferPages: true,
      info: {
        Title: report.title,
        Author: report.companyName,
        Subject: report.periodLabel,
      },
    });
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font(fontPath);

    const left = doc.page.margins.left;
    const contentWidth = doc.page.width - left - doc.page.margins.right;
    doc.fillColor('#17345b').fontSize(13)
      .text(report.companyName.toUpperCase(), left, doc.y, { width: contentWidth, align: 'center' });
    doc.moveDown(3);
    doc.fillColor('#142f52').fontSize(25)
      .text(report.title, left, doc.y, { width: contentWidth, align: 'center', characterSpacing: 0.6 });
    doc.moveDown(1.4);
    doc.fillColor('#334155').fontSize(13)
      .text(report.reportTypeLabel, left, doc.y, { width: contentWidth, align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(11).text(report.periodLabel, left, doc.y, { width: contentWidth, align: 'center' });
    doc.moveDown(2);
    doc.strokeColor('#9aa9bd').moveTo(125, doc.y).lineTo(doc.page.width - 125, doc.y).stroke();
    doc.moveDown(1.8);
    doc.fillColor('#475569').fontSize(10)
      .text(`Report generation date: ${new Date(report.generatedAt).toLocaleDateString('en-IN')}`, left, doc.y, { width: contentWidth, align: 'center' });
    doc.moveDown(1);
    doc.fillColor('#7f1d1d').fontSize(10)
      .text(report.confidentiality, left, doc.y, { width: contentWidth, align: 'center' });
    doc.addPage();

    report.sections.forEach((section) => {
      doc.font(fontPath).fontSize(15);
      const titleHeight = doc.heightOfString(section.title, { width: contentWidth });
      const firstParagraph = section.paragraphs?.[0];
      const firstParagraphHeight = firstParagraph
        ? doc.heightOfString(firstParagraph, { width: contentWidth, lineGap: 3, fontSize: 10 })
        : section.metrics?.length || section.tables?.length
          ? 48
          : 0;
      ensurePdfSpace(doc, titleHeight + firstParagraphHeight + 16);
      doc.x = left;
      doc.font(fontPath).fontSize(15).fillColor('#17345b')
        .text(section.title, left, doc.y, { width: contentWidth, align: 'left', underline: false });
      doc.moveDown(0.45);
      (section.paragraphs || []).forEach((paragraph) => {
        doc.x = left;
        doc.font(fontPath).fontSize(10).fillColor('#263445')
          .text(paragraph, left, doc.y, { width: contentWidth, align: 'left', lineGap: 3 });
        doc.moveDown(0.4);
      });
      if (section.metrics?.length) {
        addPdfTable(doc, fontPath, {
          title: 'Key figures',
          headers: ['Metric', 'Value'],
          rows: section.metrics.map(({ label, value }) => [label, value]),
        });
      }
      (section.tables || []).forEach((table) => addPdfTable(doc, fontPath, table));
      doc.moveDown(0.45);
    });

    const pages = doc.bufferedPageRange();
    for (let pageIndex = pages.start; pageIndex < pages.start + pages.count; pageIndex += 1) {
      doc.switchToPage(pageIndex);
      const page = doc.page;
      const contentBottomMargin = page.margins.bottom;
      page.margins.bottom = 0;
      const currentPage = pageIndex - pages.start + 1;
      const footerY = page.height - 42;
      doc.save().strokeColor('#d7dee8').moveTo(48, footerY - 8).lineTo(page.width - 48, footerY - 8).stroke().restore();
      doc.font(fontPath).fontSize(8).fillColor('#64748b')
        .text(report.companyName, 48, footerY, { width: 180, align: 'left', lineBreak: false });
      doc.font(fontPath).fontSize(8).fillColor('#64748b')
        .text(report.confidentiality, 230, footerY, { width: 220, align: 'center', lineBreak: false });
      doc.font(fontPath).fontSize(8).fillColor('#64748b')
        .text(`Page ${currentPage} of ${pages.count}`, page.width - 100, footerY, { width: 52, align: 'right', lineBreak: false });
      page.margins.bottom = contentBottomMargin;
    }
    doc.end();
  });
};

const getPdfSigningSecret = () => process.env.JWT_SECRET || 'synov-crm-secret-key-change-me';
const createPdfToken = ({ userId, reportId, expiresAt, pdfBuffer }) => {
  const hash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
  const payload = `${userId}\n${reportId}\n${expiresAt}\n${hash}`;
  const signature = crypto.createHmac('sha256', getPdfSigningSecret()).update(payload).digest('hex');
  return `${expiresAt}.${hash}.${signature}`;
};

const verifyPdfToken = ({ userId, reportId, token, pdfBuffer, now = Date.now() }) => {
  const [expiry, expectedHash, signature, extra] = String(token || '').split('.');
  if (!expiry || !expectedHash || !signature || extra || !/^\d+$/.test(expiry) || Number(expiry) <= now) return false;
  const hash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
  if (hash !== expectedHash) return false;
  const payload = `${userId}\n${reportId}\n${expiry}\n${hash}`;
  const expectedSignature = Buffer.from(
    crypto.createHmac('sha256', getPdfSigningSecret()).update(payload).digest('hex'),
  );
  const receivedSignature = Buffer.from(signature);
  return expectedSignature.length === receivedSignature.length
    && crypto.timingSafeEqual(expectedSignature, receivedSignature);
};

module.exports = {
  buildSalesPerformanceReport,
  createPdfToken,
  createSalesPerformancePdf,
  formatDate,
  validateSalesReportPeriod,
  verifyPdfToken,
};
