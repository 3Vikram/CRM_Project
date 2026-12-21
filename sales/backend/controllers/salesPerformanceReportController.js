const crypto = require('crypto');
const EmailLog = require('../models/EmailLog');
const { _getAnalyticsData } = require('./salesAnalyticsController');
const { sendSalesPerformanceEmail } = require('../services/emailService');
const {
  buildSalesPerformanceReport,
  createPdfToken,
  createSalesPerformancePdf,
  validateSalesReportPeriod,
  verifyPdfToken,
} = require('../services/salesPerformanceReportService');

const REPORT_TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const MAX_PDF_SIZE = 5 * 1024 * 1024;
const EMAIL_PROCESSING_STALE_MS = 90 * 1000;
const SAFE_RETRY_ERROR_PREFIX = 'Not sent: ';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const toPublicEmailStatus = (status) => ({
  Processing: 'processing',
  Accepted: 'accepted',
  Sent: 'accepted',
  Failed: 'failed',
  Uncertain: 'unknown',
})[status] || 'unknown';

const isRecipientIdDuplicate = (error) => Boolean(
  error?.keyPattern?.recipientId
  || error?.keyValue?.recipientId
  || /recipientId_1/.test(String(error?.message || '')),
);

const formatReportFilename = (report) => {
  let suffix;
  if (report.reportType === 'monthly') {
    suffix = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${report.startDate}T00:00:00Z`));
  } else if (report.reportType === 'quarterly') {
    const date = new Date(`${report.startDate}T00:00:00Z`);
    suffix = `Q${Math.floor(date.getUTCMonth() / 3) + 1}_${date.getUTCFullYear()}`;
  } else if (report.reportType === 'yearly') {
    suffix = report.startDate.slice(0, 4);
  } else {
    suffix = `${report.startDate}_to_${report.endDate}`;
  }
  return `Sales_Performance_Report_${suffix.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
};

const generateSalesPerformanceReport = async (req, res) => {
  let period;
  try {
    period = validateSalesReportPeriod(req.body || {});
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }

  try {
    const analytics = await _getAnalyticsData({
      ...req,
      query: {
        period: 'custom',
        comparisonPeriod: req.body.reportType,
        startDate: period.startDate,
        endDate: period.endDate,
      },
    });
    const report = buildSalesPerformanceReport(analytics, {
      ...period,
      reportType: req.body.reportType,
    });
    const pdfBuffer = await createSalesPerformancePdf(report);
    const reportId = crypto.randomUUID();
    const expiresAt = Date.now() + REPORT_TOKEN_LIFETIME_MS;
    const pdfToken = createPdfToken({
      userId: String(req.user.id),
      reportId,
      expiresAt,
      pdfBuffer,
    });
    const filename = formatReportFilename(report);
    const acceptHeader = String(req.headers?.accept || '');
    const requestsPdf = acceptHeader.split(',')
      .some((acceptedType) => acceptedType.split(';')[0].trim().toLowerCase() === 'application/pdf');

    if (requestsPdf) {
      return res.status(200).set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
      }).send(pdfBuffer);
    }

    return res.status(200).json({
      success: true,
      data: {
        report,
        reportId,
        pdfBase64: pdfBuffer.toString('base64'),
        pdfToken,
        filename,
        expiresAt,
      },
    });
  } catch (error) {
    console.error('Sales Performance report generation failed:', error);
    return res.status(500).json({
      success: false,
      message: error.message === 'Times New Roman is not installed on the report server. Configure REPORT_TIMES_FONT_PATH.'
        ? error.message
        : 'Unable to generate the Sales Performance Report from authorized CRM data.',
    });
  }
};

const sendSalesPerformanceReport = async (req, res) => {
  const {
    reportId,
    pdfBase64,
    pdfToken,
    filename,
    recipient,
    subject,
    message,
  } = req.body || {};
  const email = String(recipient || '').trim().toLowerCase();
  const cleanSubject = String(subject || '').trim();
  const cleanMessage = String(message || '').trim();
  if (!EMAIL_PATTERN.test(email)) {
    return res.status(400).json({ success: false, message: 'Enter a valid recipient email address.' });
  }
  if (!cleanSubject || cleanSubject.length > 200) {
    return res.status(400).json({ success: false, message: 'Email subject is required and must be 200 characters or fewer.' });
  }
  if (!cleanMessage || cleanMessage.length > 10000) {
    return res.status(400).json({ success: false, message: 'Email message is required and must be 10,000 characters or fewer.' });
  }
  if (!UUID_PATTERN.test(String(reportId || ''))) {
    return res.status(400).json({ success: false, message: 'The report identifier is invalid.' });
  }
  if (typeof pdfBase64 !== 'string' || pdfBase64.length > Math.ceil(MAX_PDF_SIZE * 4 / 3)) {
    return res.status(400).json({ success: false, message: 'The generated report PDF is invalid or too large.' });
  }
  const pdfBuffer = Buffer.from(pdfBase64, 'base64');
  if (!pdfBuffer.length || pdfBuffer.length > MAX_PDF_SIZE
    || pdfBuffer.toString('base64') !== pdfBase64
    || !verifyPdfToken({
      userId: String(req.user.id),
      reportId,
      token: pdfToken,
      pdfBuffer,
    })) {
    return res.status(400).json({ success: false, message: 'The generated report PDF is invalid or has expired. Generate the report again.' });
  }
  if (typeof filename !== 'string' || !/^Sales_Performance_Report_[a-zA-Z0-9_-]+\.pdf$/.test(filename)) {
    return res.status(400).json({ success: false, message: 'The generated report filename is invalid.' });
  }

  const recipientHash = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  const recipientId = `sales-report:${String(req.user.id)}:${reportId}:${recipientHash}`;
  const senderEmail = String(process.env.EMAIL_USER || process.env.SMTP_USER || '').trim().toLowerCase();
  let emailLog;
  try {
    emailLog = await EmailLog.create({
      campaignId: `sales-performance:${reportId}`,
      campaignName: 'Sales Performance Report',
      recipientEmail: email,
      senderEmail,
      recipientId,
      status: 'Processing',
      sentAt: null,
    });
  } catch (error) {
    if (error?.code !== 11000) {
      console.error('Sales Performance email log could not be created:', error);
      return res.status(500).json({
        success: false,
        status: 'failed',
        message: 'Unable to record the email attempt; no email was sent.',
      });
    }
    if (!isRecipientIdDuplicate(error)) {
      console.error('Sales Performance email log collided with a non-recipient unique index:', {
        keyPattern: error.keyPattern || null,
        keyValue: error.keyValue || null,
      });
      return res.status(500).json({
        success: false,
        status: 'failed',
        message: 'Unable to create the email status record; no email was sent.',
      });
    }
    try {
      const previousAttempt = await EmailLog.findOne({ recipientId })
        .select('status errorMessage updatedAt createdAt providerMessageId providerResponse')
        .lean();
      if (!previousAttempt) {
        return res.status(409).json({
          success: false,
          status: 'unknown',
          message: 'The previous email status could not be verified. Check the recipient inbox before retrying.',
        });
      }
      if (['Accepted', 'Sent'].includes(previousAttempt.status)) {
        return res.status(200).json({
          success: true,
          duplicate: true,
          status: 'accepted',
          message: 'This report email was already accepted by the email provider.',
          messageId: previousAttempt.providerMessageId || '',
          providerResponse: previousAttempt.providerResponse || '',
        });
      }
      if (previousAttempt.status === 'Uncertain') {
        return res.status(409).json({
          success: false,
          status: 'unknown',
          message: 'Email delivery status is uncertain. Check the recipient inbox before retrying this report to avoid a duplicate email.',
          messageId: previousAttempt.providerMessageId || '',
          providerResponse: previousAttempt.providerResponse || '',
        });
      }
      const isLegacyProcessingAttempt = previousAttempt.status === 'Failed'
        && previousAttempt.errorMessage === 'Email delivery is in progress.';
      if (previousAttempt.status === 'Processing' || isLegacyProcessingAttempt) {
        const updatedAt = new Date(previousAttempt.updatedAt || previousAttempt.createdAt).getTime();
        if (!Number.isFinite(updatedAt) || Date.now() - updatedAt <= EMAIL_PROCESSING_STALE_MS) {
          return res.status(409).json({
            success: false,
            status: 'processing',
            message: 'This email is still being processed. Wait briefly before retrying the same report to this recipient.',
          });
        }
        const staleAttemptFilter = {
          recipientId,
          status: previousAttempt.status,
          ...(previousAttempt.updatedAt
            ? { updatedAt: previousAttempt.updatedAt }
            : { createdAt: previousAttempt.createdAt }),
          ...(isLegacyProcessingAttempt ? { errorMessage: 'Email delivery is in progress.' } : {}),
        };
        const uncertainAttempt = await EmailLog.findOneAndUpdate(
          staleAttemptFilter,
          {
            $set: {
              status: 'Uncertain',
              errorMessage: 'Email processing exceeded the expected time; delivery could not be confirmed.',
            },
          },
          { new: true },
        );
        if (uncertainAttempt) {
          return res.status(409).json({
            success: false,
            status: 'unknown',
            message: 'Email delivery status is uncertain. Check the recipient inbox before retrying this report to avoid a duplicate email.',
          });
        }
        const currentAttempt = await EmailLog.findOne({ recipientId }).select('status').lean();
        if (['Accepted', 'Sent'].includes(currentAttempt?.status)) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            status: 'accepted',
            message: 'This report email was already accepted by the email provider.',
          });
        }
        return res.status(409).json({
          success: false,
          status: currentAttempt?.status === 'Uncertain' ? 'unknown' : 'processing',
          message: currentAttempt?.status === 'Uncertain'
            ? 'Email delivery status is uncertain. Check the recipient inbox before retrying this report to avoid a duplicate email.'
            : 'This email is still being processed. Wait briefly before retrying the same report to this recipient.',
        });
      }
      if (previousAttempt.status === 'Failed'
        && !String(previousAttempt.errorMessage || '').startsWith(SAFE_RETRY_ERROR_PREFIX)) {
        await EmailLog.findOneAndUpdate(
          {
            recipientId,
            status: 'Failed',
            errorMessage: previousAttempt.errorMessage,
            ...(previousAttempt.updatedAt ? { updatedAt: previousAttempt.updatedAt } : {}),
          },
          {
            $set: {
              status: 'Uncertain',
              errorMessage: 'A prior attempt may have been delivered; its result could not be confirmed.',
            },
          },
          { new: true },
        );
        return res.status(409).json({
          success: false,
          status: 'unknown',
          message: 'A previous email attempt may have been delivered. Check the recipient inbox before retrying to avoid a duplicate email.',
        });
      }
      emailLog = await EmailLog.findOneAndUpdate(
        { recipientId, status: 'Failed' },
        { $set: { status: 'Processing', errorMessage: '', sentAt: null } },
        { new: true },
      );
      if (!emailLog) {
        const currentAttempt = await EmailLog.findOne({ recipientId }).select('status').lean();
        if (['Accepted', 'Sent'].includes(currentAttempt?.status)) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            status: 'accepted',
            message: 'This report email was already accepted by the email provider.',
          });
        }
        return res.status(409).json({
          success: false,
          status: currentAttempt?.status === 'Uncertain' ? 'unknown' : 'processing',
          message: 'The previous email status changed while retrying. Check the recipient inbox before sending again.',
        });
      }
    } catch (lookupError) {
      console.error('Sales Performance email attempt could not be checked:', lookupError);
      return res.status(500).json({
        success: false,
        status: 'unknown',
        message: 'Unable to check the report email status. Refresh the status before retrying.',
      });
    }
  }

  let result;
  try {
    result = await sendSalesPerformanceEmail({
      recipient: email,
      subject: cleanSubject,
      message: cleanMessage,
      pdfBuffer,
      pdfFileName: filename,
    });
  } catch (error) {
    console.error('Sales Performance email delivery could not be confirmed:', error);
    result = {
      success: false,
      uncertain: true,
      errorMessage: 'The email service stopped before delivery could be confirmed.',
    };
  }
  const finalStatus = result.success
    ? 'Accepted'
    : result.uncertain || !result.safeToRetry
      ? 'Uncertain'
      : 'Failed';
  try {
    const updatedLog = await EmailLog.findByIdAndUpdate(emailLog._id, {
      status: finalStatus,
      sentAt: result.success ? new Date() : null,
      errorMessage: result.success
        ? ''
        : finalStatus === 'Failed'
          ? `${SAFE_RETRY_ERROR_PREFIX}${result.errorMessage || 'The email service did not send the message.'}`
          : result.errorMessage || 'Email delivery could not be confirmed.',
      providerMessageId: String(result.messageId || ''),
      providerResponse: String(result.providerResponse || '').slice(0, 2000),
    });
    if (!updatedLog) throw new Error('Email delivery attempt log no longer exists.');
  } catch (error) {
    console.error('Sales Performance email result could not be recorded:', error);
    return res.status(500).json({
      success: false,
      status: 'unknown',
      message: 'The email delivery status could not be recorded. Check the recipient inbox before retrying to avoid a duplicate email.',
      messageId: String(result.messageId || ''),
      providerResponse: String(result.providerResponse || '').slice(0, 2000),
    });
  }

  if (!result.success) {
    return res.status(502).json({
      success: false,
      status: finalStatus === 'Uncertain' ? 'unknown' : 'failed',
      message: finalStatus === 'Uncertain'
        ? `Email delivery status is uncertain. ${result.errorMessage || 'Check the recipient inbox before retrying to avoid a duplicate email.'}`
        : result.errorMessage || 'The report email could not be sent.',
      messageId: String(result.messageId || ''),
      providerResponse: String(result.providerResponse || '').slice(0, 2000),
    });
  }
  return res.status(200).json({
    success: true,
    status: 'accepted',
    message: 'Sales Performance Report accepted by the email provider.',
    messageId: String(result.messageId || ''),
    providerResponse: String(result.providerResponse || '').slice(0, 2000),
  });
};

const getSalesPerformanceEmailStatus = async (req, res) => {
  const reportId = String(req.query?.reportId || '');
  const email = String(req.query?.recipient || '').trim().toLowerCase();
  if (!UUID_PATTERN.test(reportId) || !EMAIL_PATTERN.test(email)) {
    return res.status(400).json({
      success: false,
      status: 'unknown',
      message: 'A valid report identifier and recipient email are required to check delivery status.',
    });
  }

  const recipientHash = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  const recipientId = `sales-report:${String(req.user.id)}:${reportId}:${recipientHash}`;
  try {
    let attempt = await EmailLog.findOne({ recipientId, campaignId: `sales-performance:${reportId}` })
      .select('status errorMessage providerMessageId providerResponse updatedAt createdAt')
      .lean();
    if (!attempt) {
      return res.status(200).json({
        success: true,
        status: 'not_found',
        message: 'No email attempt was recorded for this report and recipient. It is safe to send.',
      });
    }

    const isLegacyProcessingAttempt = attempt.status === 'Failed'
      && attempt.errorMessage === 'Email delivery is in progress.';
    const isProcessing = attempt.status === 'Processing' || isLegacyProcessingAttempt;
    if (isProcessing) {
      const updatedAt = new Date(attempt.updatedAt || attempt.createdAt).getTime();
      if (Number.isFinite(updatedAt) && Date.now() - updatedAt > EMAIL_PROCESSING_STALE_MS) {
        await EmailLog.findOneAndUpdate(
          {
            recipientId,
            campaignId: `sales-performance:${reportId}`,
            status: attempt.status,
            ...(attempt.updatedAt ? { updatedAt: attempt.updatedAt } : { createdAt: attempt.createdAt }),
            ...(isLegacyProcessingAttempt ? { errorMessage: 'Email delivery is in progress.' } : {}),
          },
          {
            $set: {
              status: 'Uncertain',
              errorMessage: 'Email processing exceeded the expected time; delivery could not be confirmed.',
            },
          },
          { new: true },
        );
        attempt = await EmailLog.findOne({ recipientId, campaignId: `sales-performance:${reportId}` })
          .select('status errorMessage providerMessageId providerResponse updatedAt createdAt')
          .lean();
      }
    } else if (attempt.status === 'Failed'
      && !String(attempt.errorMessage || '').startsWith(SAFE_RETRY_ERROR_PREFIX)) {
      await EmailLog.findOneAndUpdate(
        {
          recipientId,
          campaignId: `sales-performance:${reportId}`,
          status: 'Failed',
          errorMessage: attempt.errorMessage,
          ...(attempt.updatedAt ? { updatedAt: attempt.updatedAt } : {}),
        },
        {
          $set: {
            status: 'Uncertain',
            errorMessage: 'A prior attempt may have been delivered; its result could not be confirmed.',
          },
        },
        { new: true },
      );
      attempt = await EmailLog.findOne({ recipientId, campaignId: `sales-performance:${reportId}` })
        .select('status errorMessage providerMessageId providerResponse updatedAt createdAt')
        .lean();
    }

    const status = toPublicEmailStatus(attempt?.status);
    const message = status === 'accepted'
      ? 'The email provider accepted this report.'
      : status === 'processing'
        ? 'The email is still being processed.'
        : status === 'failed'
          ? 'The email provider did not accept the report. It is safe to retry.'
          : 'Email delivery status could not be verified. Check the recipient inbox before retrying.';
    return res.status(200).json({
      success: true,
      status,
      message,
      messageId: attempt?.providerMessageId || '',
      providerResponse: attempt?.providerResponse || '',
    });
  } catch (error) {
    console.error('Sales Performance email status lookup failed:', error);
    return res.status(500).json({
      success: false,
      status: 'unknown',
      message: 'The email status could not be checked. Try refreshing the status again.',
    });
  }
};

module.exports = {
  generateSalesPerformanceReport,
  sendSalesPerformanceReport,
  getSalesPerformanceEmailStatus,
};
