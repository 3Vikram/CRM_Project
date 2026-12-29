const ExcelJS = require('exceljs');

const COMPANY_NAME = 'Synov IT Services Pvt Ltd';
const REPORT_TIME_ZONE = 'Asia/Kolkata';
const HEADER_ROW = 5;

const colors = {
  navy: 'FF17233C',
  purple: 'FF5141A8',
  purpleText: 'FF49358F',
  lavender: 'FFF1EEFA',
  lightGray: 'FFF6F5FA',
  border: 'FFD9DDE7',
  text: 'FF252B36',
  white: 'FFFFFFFF',
};

const currencyFormat = '[$₹-en-IN]#,##0.00;[Red]-[$₹-en-IN]#,##0.00';
const integerFormat = '#,##0;[Red]-#,##0';
const decimalFormat = '#,##0.##;[Red]-#,##0.##';
const percentageFormat = '0.0"%"';
const currencyHeader = /revenue|margin|amount|price|cost|sales value/i;
const percentageHeader = /percentage|percent|rate|%/i;
const countHeader = /count|deals|leads|quotations|activities|orders|customers|opportunities|follow.?ups|won|lost/i;

const thinBorder = {
  top: { style: 'thin', color: { argb: colors.border } },
  bottom: { style: 'thin', color: { argb: colors.border } },
  left: { style: 'thin', color: { argb: colors.border } },
  right: { style: 'thin', color: { argb: colors.border } },
};

function getGeneratedAt(generatedAt) {
  return new Date(generatedAt).toLocaleString('en-IN', { timeZone: REPORT_TIME_ZONE });
}

function getColumnHeaders(rows) {
  const headers = [];
  const seen = new Set();
  rows.forEach((row) => {
    Object.keys(row || {}).forEach((key) => {
      if (!seen.has(key)) {
        seen.add(key);
        headers.push(key);
      }
    });
  });
  return headers;
}

function displayValue(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toLocaleString('en-IN', { timeZone: REPORT_TIME_ZONE });
  return String(value);
}

function rowHeightFor(values, widths) {
  const lineCount = values.reduce((maximum, value, index) => {
    const width = Math.max((widths[index] || 18) - 2, 1);
    const lines = displayValue(value)
      .split(/\r?\n/)
      .reduce((total, line) => total + Math.max(1, Math.ceil(line.length / width)), 0);
    return Math.max(maximum, lines);
  }, 1);
  return Math.min(Math.max(22, lineCount * 15 + 7), 390);
}

function styleMergedRow(worksheet, rowNumber, columnCount, style) {
  const row = worksheet.getRow(rowNumber);
  for (let columnNumber = 1; columnNumber <= columnCount; columnNumber += 1) {
    const cell = row.getCell(columnNumber);
    cell.fill = style.fill;
    cell.font = style.font;
    cell.alignment = style.alignment;
    cell.border = thinBorder;
  }
}

function setColumnWidths(worksheet, tableHeaders, tableRows, columnCount) {
  const widths = [];
  for (let columnNumber = 1; columnNumber <= columnCount; columnNumber += 1) {
    let width;
    if (columnNumber === 1) width = 38;
    else if (columnNumber === 2) width = 24;
    else {
      const index = columnNumber - 1;
      const longest = [tableHeaders[index], ...tableRows.map((row) => row[index])]
        .reduce((maximum, value) => Math.max(maximum, displayValue(value).length), 0);
      width = Math.max(16, Math.min(longest + 3, 60));
    }
    worksheet.getColumn(columnNumber).width = width;
    widths.push(width);
  }
  return widths;
}

function setPageLayout(worksheet, headerRowNumber, columnCount, lastRowNumber, isSummary) {
  worksheet.views = [{ state: 'frozen', ySplit: headerRowNumber }];
  worksheet.pageSetup = {
    paperSize: 9,
    orientation: isSummary ? 'portrait' : 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printArea: `A1:${columnLetter(columnCount)}${lastRowNumber}`,
    printTitlesRow: `1:${headerRowNumber}`,
    margins: {
      left: 0.25,
      right: 0.25,
      top: 0.5,
      bottom: 0.5,
      header: 0.2,
      footer: 0.2,
    },
  };
}

function columnLetter(columnNumber) {
  let number = columnNumber;
  let letter = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    letter = String.fromCharCode(65 + remainder) + letter;
    number = Math.floor((number - 1) / 26);
  }
  return letter;
}

function formatNumberCell(cell, header, metricName = '') {
  if (typeof cell.value !== 'number') return;
  const formatHeader = `${header} ${metricName}`;
  if (currencyHeader.test(formatHeader)) cell.numFmt = currencyFormat;
  else if (percentageHeader.test(formatHeader)) cell.numFmt = percentageFormat;
  else if (countHeader.test(formatHeader)) cell.numFmt = integerFormat;
  else cell.numFmt = decimalFormat;
}

function addAnalyticsSheet(workbook, {
  name,
  title,
  rows,
  periodLabel,
  generatedAt,
  summary = false,
  leadMetrics,
}) {
  const worksheet = workbook.addWorksheet(name, { properties: { tabColor: colors.purple } });
  const headers = summary ? ['Metric', 'Value'] : getColumnHeaders(rows);
  const tableRows = summary
    ? rows
    : rows.map((row) => headers.map((header) => row[header]));
  const tableColumnCount = Math.max(headers.length, 1);
  const layoutColumnCount = Math.max(tableColumnCount, 2);
  const headerRowNumber = leadMetrics ? 9 : HEADER_ROW;
  const widths = setColumnWidths(worksheet, headers, tableRows, layoutColumnCount);

  worksheet.addRow([title]);
  if (layoutColumnCount > 1) worksheet.mergeCells(1, 1, 1, layoutColumnCount);
  styleMergedRow(worksheet, 1, layoutColumnCount, {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.navy } },
    font: { name: 'Aptos', size: 16, bold: true, color: { argb: colors.white } },
    alignment: { vertical: 'middle', horizontal: 'left', wrapText: true },
  });
  worksheet.getRow(1).height = 36;

  worksheet.addRow(['Reporting period', periodLabel]);
  worksheet.addRow(['Generated', generatedAt]);
  for (const rowNumber of [2, 3]) {
    const row = worksheet.getRow(rowNumber);
    row.height = rowHeightFor(row.values.slice(1), widths);
    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      cell.font = {
        name: 'Aptos',
        size: 10,
        bold: columnNumber === 1,
        color: { argb: columnNumber === 1 ? colors.purpleText : colors.text },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: columnNumber === 1 ? 'left' : 'left',
        wrapText: true,
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: colors.border } },
      };
    });
  }
  worksheet.addRow([]);

  if (leadMetrics) {
    const metrics = [
      ['Total Leads', leadMetrics.totalLeads],
      ['Converted Leads', leadMetrics.convertedLeads],
      ['Conversion Rate', leadMetrics.conversionRate],
    ];
    metrics.forEach(([label, value]) => {
      const row = worksheet.addRow([label, value]);
      row.height = rowHeightFor([label, value], widths);
      row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.lavender } };
        cell.font = { name: 'Aptos', size: 10, bold: true, color: { argb: colors.purpleText } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: columnNumber === 2 ? 'right' : 'left',
          wrapText: true,
        };
        cell.border = thinBorder;
      });
      formatNumberCell(row.getCell(2), '', label);
    });
    worksheet.addRow([]);
  }

  if (headers.length > 0) {
    const headerRow = worksheet.addRow(headers);
    headerRow.height = rowHeightFor(headers, widths);
    headerRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.purple } };
      cell.font = { name: 'Aptos', size: 10, bold: true, color: { argb: colors.white } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = thinBorder;
    });
  }

  tableRows.forEach((values, rowIndex) => {
    const row = worksheet.addRow(values);
    row.height = rowHeightFor(values, widths);
    const stripeColor = rowIndex % 2 === 0 ? colors.lightGray : colors.lavender;

    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      const header = headers[columnNumber - 1] || '';
      const metricName = summary ? values[0] : '';
      const importantMetric = summary && /^(total revenue|total deals|converted leads|pending quotations)$/i.test(metricName);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: importantMetric ? colors.lavender : stripeColor },
      };
      cell.font = {
        name: 'Aptos',
        size: 10,
        bold: importantMetric,
        color: { argb: importantMetric ? colors.purpleText : colors.text },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: typeof cell.value === 'number' ? 'right' : 'left',
        wrapText: true,
      };
      cell.border = thinBorder;
      formatNumberCell(cell, header, metricName);
    });
  });

  const lastRowNumber = Math.max(worksheet.rowCount, headerRowNumber);
  if (headers.length > 0) {
    worksheet.autoFilter = `A${headerRowNumber}:${columnLetter(tableColumnCount)}${lastRowNumber}`;
  }
  setPageLayout(worksheet, headerRowNumber, layoutColumnCount, lastRowNumber, summary);
  return worksheet;
}

async function buildSalesAnalyticsWorkbook(data) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY_NAME;
  workbook.subject = 'Sales Analytics Report';
  const generatedAt = getGeneratedAt(data.generatedAt);
  const summaryRows = [
    ['Total Revenue', data.kpis.totalRevenue],
    ['Total Deals', data.kpis.totalDeals],
    ['Total Leads', data.kpis.totalLeads],
    ['Converted Leads', data.kpis.convertedLeads],
    ['Total Quotations', data.kpis.totalQuotations],
    ['Conversion Rate (%)', data.kpis.conversionRate],
    ['Pending Quotations', data.kpis.pendingQuotations],
    ['Won Deals', data.kpis.wonDeals],
    ['Lost Deals', data.kpis.lostDeals],
    ['Orders / Won Deals', data.kpis.orders],
    ['Total Margin', data.kpis.totalMargin],
    ['Total Customers as of period end', data.kpis.customers],
    ['Sales Activities', data.kpis.activities],
    ['Funnel Opportunities', data.kpis.opportunities],
    ['Pending Follow-ups', data.kpis.pendingFollowUps],
  ];

  addAnalyticsSheet(workbook, {
    name: 'Summary',
    title: `${COMPANY_NAME} – Sales Analytics Report`,
    rows: summaryRows,
    periodLabel: data.periodLabel,
    generatedAt,
    summary: true,
  });
  addAnalyticsSheet(workbook, {
    name: 'Revenue Breakdown',
    title: `${COMPANY_NAME} – Revenue Breakdown Report`,
    rows: data.breakdown.revenue,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Sales Funnel',
    title: `${COMPANY_NAME} – Sales Funnel Report`,
    rows: data.breakdown.funnel,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Lead Conversion',
    title: `${COMPANY_NAME} – Lead Conversion Report`,
    rows: data.charts.leadConversion,
    periodLabel: data.periodLabel,
    generatedAt,
    leadMetrics: {
      totalLeads: data.kpis.totalLeads,
      convertedLeads: data.kpis.convertedLeads,
      conversionRate: data.kpis.conversionRate,
    },
  });
  addAnalyticsSheet(workbook, {
    name: 'Lead Sources',
    title: `${COMPANY_NAME} – Lead Sources Report`,
    rows: data.charts.leadSources,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Revenue Trend',
    title: `${COMPANY_NAME} – Revenue Trend Report`,
    rows: data.charts.revenueTrend,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Revenue and Margin',
    title: `${COMPANY_NAME} – Revenue and Margin Report`,
    rows: data.charts.revenueMarginByMonth,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Product Trend',
    title: `${COMPANY_NAME} – Product Trend Report`,
    rows: data.charts.productTrend.flatMap((row) => row.values.map((value) => ({ product: row.product, ...value }))),
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Customer Breakdown',
    title: `${COMPANY_NAME} – Customer Breakdown Report`,
    rows: data.breakdown.customers,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Employee Breakdown',
    title: `${COMPANY_NAME} – Employee Breakdown Report`,
    rows: data.breakdown.employees,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Employee Performance',
    title: `${COMPANY_NAME} – Employee Performance Report`,
    rows: data.charts.employeePerformance,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Leads Assigned',
    title: `${COMPANY_NAME} – Leads Assigned Report`,
    rows: data.charts.leadsAssignedByEmployee,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Leads Converted',
    title: `${COMPANY_NAME} – Leads Converted Report`,
    rows: data.charts.leadsConvertedByEmployee,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Activities Completed',
    title: `${COMPANY_NAME} – Activities Completed Report`,
    rows: data.charts.completedActivitiesByEmployee,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Product Breakdown',
    title: `${COMPANY_NAME} – Product Breakdown Report`,
    rows: data.breakdown.products,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Products in Quotations',
    title: `${COMPANY_NAME} – Products in Quotations Report`,
    rows: data.charts.productQuotationCounts,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Customer Acquisition',
    title: `${COMPANY_NAME} – Customer Acquisition Report`,
    rows: data.charts.customerAcquisition,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Customer Distribution',
    title: `${COMPANY_NAME} – Customer Distribution Report`,
    rows: data.charts.customerDistribution,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Quotations by Customer',
    title: `${COMPANY_NAME} – Quotations by Customer Report`,
    rows: data.charts.quotationsByCustomer,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Quotation Status',
    title: `${COMPANY_NAME} – Quotation Status Report`,
    rows: data.charts.quotationStatus,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Activity Types',
    title: `${COMPANY_NAME} – Activity Types Report`,
    rows: data.charts.activityByType,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Activity Status',
    title: `${COMPANY_NAME} – Activity Status Report`,
    rows: data.charts.activityByStatus,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Activity Completion',
    title: `${COMPANY_NAME} – Activity Completion Report`,
    rows: data.charts.activityCompletion,
    periodLabel: data.periodLabel,
    generatedAt,
  });
  addAnalyticsSheet(workbook, {
    name: 'Upcoming Follow-ups',
    title: `${COMPANY_NAME} – Upcoming Follow-ups Report`,
    rows: data.charts.upcomingFollowUps,
    periodLabel: data.periodLabel,
    generatedAt,
  });

  return workbook.xlsx.writeBuffer();
}

module.exports = { buildSalesAnalyticsWorkbook };
