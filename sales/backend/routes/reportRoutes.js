const express = require('express');
const { getRevenueMarginReport, getReport } = require('../controllers/reportController');
const { askSalesAssistant, exportAnalytics, getAnalytics } = require('../controllers/salesAnalyticsController');
const { reportIssue } = require('../controllers/assistantIssueController');
const {
  generateSalesPerformanceReport,
  getSalesPerformanceEmailStatus,
  sendSalesPerformanceReport,
} = require('../controllers/salesPerformanceReportController');

const router = express.Router();

router.get('/analytics', getAnalytics);
router.get('/analytics/export.xlsx', exportAnalytics);
router.post('/analytics/assistant', askSalesAssistant);
router.post('/analytics/assistant/report-issue', reportIssue);
router.post('/sales-performance/generate', generateSalesPerformanceReport);
router.post('/sales-performance/email', sendSalesPerformanceReport);
router.get('/sales-performance/email/status', getSalesPerformanceEmailStatus);
router.get('/export/:reportKey', getReport);
router.get('/revenue-margin', getRevenueMarginReport);
router.get('/:reportKey', getReport);

module.exports = router;
