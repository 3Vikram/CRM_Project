const path = require('path');
const nodemailer = require('nodemailer');

const logger = require('../utils/logger');

const getSmtpConfig = () => {
  const user = process.env.EMAIL_USER || process.env.SMTP_USER || '';
  const pass = process.env.EMAIL_PASS || process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = port === 465
    ? true
    : port === 587
      ? false
      : String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';

  return {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure,
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: false,
    },
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 20000,
  };
};

const redactSmtpErrorValue = (value, secrets, seen = new WeakSet()) => {
  if (typeof value === 'string') {
    return secrets.filter(Boolean).reduce(
      (redacted, secret) => redacted.split(secret).join('[REDACTED]'),
      value,
    );
  }
  if (!value || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value)) return '[binary data]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSmtpErrorValue(item, secrets, seen));
  }

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    /pass|secret|authorization/i.test(key)
      ? '[REDACTED]'
      : redactSmtpErrorValue(item, secrets, seen),
  ]));
};

const getSmtpErrorDetails = (error, ...secrets) => {
  const details = {};
  for (const field of ['name', 'code', 'command', 'responseCode', 'response', 'message', 'stack']) {
    if (error?.[field] !== undefined && error[field] !== null) {
      details[field] = redactSmtpErrorValue(error[field], secrets);
    }
  }
  return details;
};

const getSmtpConnectionDetails = ({ host, port, secure }) => ({
  smtpHost: host,
  smtpPort: port,
  smtpSecure: secure,
});

const getMailFailureMessage = (error) => {
  const code = String(error?.code || '').toUpperCase();
  const responseCode = Number(error?.responseCode || String(error?.response || '').match(/^\s*(\d{3})/)?.[1]);
  const details = `${error?.message || ''} ${error?.response || ''}`.toLowerCase();

  if (/credentials are not configured|smtp credentials|authentication failed|auth.*failed|login.*failed/i.test(details)
    || code === 'EAUTH'
    || responseCode === 535) {
    return 'Email server authentication failed. Check the configured SMTP username and password.';
  }
  if (['ECONNECTION', 'ECONNREFUSED', 'ETIMEDOUT', 'ESOCKET', 'EHOSTUNREACH', 'ENOTFOUND'].includes(code)
    || /connection (?:refused|timed out|timeout)|socket timed out|network is unreachable/i.test(details)) {
    return 'Unable to connect to the email server. Check the SMTP host, port, and TLS settings.';
  }
  if (responseCode === 552 || /too large|size limit|message size|attachment.{0,30}size|image.{0,30}size|maximum.{0,30}size|\b552\b/i.test(details)) {
    return 'An email attachment or image exceeds the mail server size limit. Reduce the file size and try again.';
  }
  if (code === 'EENVELOPE'
    || /invalid (?:recipient|email|address)|recipient.{0,30}(?:invalid|rejected|unavailable)|mailbox unavailable|user unknown|no such user|550 5\.1\./i.test(details)) {
    return 'One or more recipient email addresses were rejected. Review the recipient list and delivery report.';
  }

  return 'Unable to complete email delivery due to an unexpected server error.';
};

const createTransporter = () => nodemailer.createTransport(getSmtpConfig());

const logCampaignSmtpError = (event, label, error, config, metadata = {}) => {
  const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
  const details = {
    ...metadata,
    ...getSmtpConnectionDetails(config),
    ...errorDetails,
  };
  console.error(label, details);
  logger.error(event, details);
  return errorDetails;
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character]);

const normalizeRecipients = (recipients = []) => {
  if (!Array.isArray(recipients)) return [];
  const normalized = new Map();
  const emailPattern = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i;

  recipients.forEach((item) => {
    const email = String(item || '').trim();
    const [localPart] = email.split('@');
    if (!emailPattern.test(email) || localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) return;
    const key = email.toLowerCase();
    if (!normalized.has(key)) normalized.set(key, email);
  });

  return [...normalized.values()];
};

const buildRenewalReminderEmail = ({ employeeName, opf, renewalDate, daysRemaining = 7 }) => {
  const opfNumber = opf.opfNo || opf.quotationNumber || String(opf._id);
  const formattedDate = new Date(renewalDate).toLocaleDateString('en-GB', { timeZone: 'UTC' });
  const subject = `Renewal Reminder – OPF ${opfNumber} – Due in 7 Days`;
  const text = [
    `Dear ${employeeName},`,
    '',
    'This is a reminder that the following OPF is due for renewal in 7 days.',
    '',
    `OPF Number: ${opfNumber}`,
    `Customer Name: ${opf.customerName || '-'}`,
    `Product: ${opf.product || '-'}`,
    `Renewal Date: ${formattedDate}`,
    `Days Remaining: ${daysRemaining}`,
    '',
    'Please review the renewal details and coordinate with the customer to initiate the renewal process before the expiry date.',
    '',
    'Kindly update the renewal status once the necessary action has been taken.',
    '',
    'Best regards,',
    'Synov IT Services',
    'CRM Renewal Management System',
  ].join('\n');
  const html = `<p>Dear ${escapeHtml(employeeName)},</p>
    <p>This is a reminder that the following OPF is due for renewal in 7 days.</p>
    <ul>
      <li><strong>OPF Number:</strong> ${escapeHtml(opfNumber)}</li>
      <li><strong>Customer Name:</strong> ${escapeHtml(opf.customerName || '-')}</li>
      <li><strong>Product:</strong> ${escapeHtml(opf.product || '-')}</li>
      <li><strong>Renewal Date:</strong> ${escapeHtml(formattedDate)}</li>
      <li><strong>Days Remaining:</strong> ${daysRemaining}</li>
    </ul>
    <p>Please review the renewal details and coordinate with the customer to initiate the renewal process before the expiry date.</p>
    <p>Kindly update the renewal status once the necessary action has been taken.</p>
    <p>Best regards,<br>Synov IT Services<br>CRM Renewal Management System</p>`;

  return { opfNumber, subject, text, html };
};

const sendCampaignEmails = async ({
  subject,
  html,
  text,
  to,
  attachments = [],
  fromName = 'CRM Mail Campaign',
  tracking,
}) => {
  const recipients = normalizeRecipients(to);
  const config = getSmtpConfig();
  const smtpUser = config.auth.user;

  logger.info('mail-campaign.email.send.start', {
    ...getSmtpConnectionDetails(config),
    smtpAuthConfigured: Boolean(smtpUser && config.auth.pass),
    recipientCount: recipients.length,
    attachments: attachments.length,
  });

  if (!smtpUser || !config.auth.pass) {
    const message = 'SMTP credentials are not configured. EMAIL_USER and EMAIL_PASS are required.';
    logger.error('mail-campaign.email.config.invalid', { message });
    return {
      totalRecipients: recipients.length,
      successfullySent: 0,
      failed: recipients.length,
      results: recipients.map((recipient) => ({
        recipientEmail: recipient,
        status: 'Failed',
        messageId: '',
        errorMessage: message,
      })),
    };
  }

  if (!recipients.length) {
    return {
      totalRecipients: 0,
      successfullySent: 0,
      failed: 0,
      results: [],
    };
  }

  let transporter;
  try {
    transporter = createTransporter();
  } catch (error) {
    const errorDetails = logCampaignSmtpError(
      'mail-campaign.email.smtp.create.failed',
      '[mail-campaign] SMTP transport creation failed:',
      error,
      config,
    );
    return {
      totalRecipients: recipients.length,
      successfullySent: 0,
      failed: recipients.length,
      results: recipients.map((recipient) => ({
        recipientEmail: recipient,
        status: 'Failed',
        messageId: '',
        errorCode: errorDetails.code || '',
        responseCode: errorDetails.responseCode,
        command: errorDetails.command,
        response: errorDetails.response || '',
        errorMessage: getMailFailureMessage(error),
      })),
    };
  }

  try {
    await transporter.verify();
    logger.info('mail-campaign.email.smtp.verified', getSmtpConnectionDetails(config));
  } catch (error) {
    const errorDetails = logCampaignSmtpError(
      'mail-campaign.email.smtp.verify.failed',
      '[mail-campaign] SMTP verification failed:',
      error,
      config,
    );

    return {
      totalRecipients: recipients.length,
      successfullySent: 0,
      failed: recipients.length,
      results: recipients.map((recipient) => ({
        recipientEmail: recipient,
        status: 'Failed',
        messageId: '',
        errorCode: errorDetails.code || '',
        responseCode: errorDetails.responseCode,
        command: errorDetails.command,
        response: errorDetails.response || '',
        errorMessage: getMailFailureMessage(error),
      })),
    };
  }

  const results = [];

  for (const recipient of recipients) {
    try {
      const finalHtml = (typeof html === 'function' ? html(recipient) : html) || '<p>Email from CRM Mail Campaign</p>';
      const trackingDetails = typeof tracking === 'function' ? tracking(recipient, finalHtml) : null;
      const mailOptions = {
        from: `${fromName} <${smtpUser}>`,
        to: recipient,
        subject,
        text: text || 'Email from CRM Mail Campaign',
        html: finalHtml,
        attachments: attachments.map((attachment) => {
          const attachmentPath = attachment.path || attachment.filename || '';
          return {
            filename: attachment.filename || attachment.originalname || path.basename(attachmentPath) || 'attachment',
            path: attachmentPath,
            contentType: attachment.mimetype,
            cid: attachment.cid,
          };
        }),
      };

      if (trackingDetails) {
        const trackingPixelIncluded = Boolean(trackingDetails.url && finalHtml.includes(trackingDetails.url));
        logger.info('mail-campaign.email.final-html', {
          campaignId: trackingDetails.campaignId,
          trackingPixelIncluded,
        });
        if (!trackingPixelIncluded) {
          throw new Error(`Tracking pixel missing from final HTML for campaign ${trackingDetails.campaignId}, recipient ${recipient}.`);
        }
      }
      const finalImageSources = [...finalHtml.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((match) => match[1]);
      const invalidImageSources = finalImageSources.filter((source) => !/^cid:[^\s"']+$/i.test(source) && (!/^https:\/\//i.test(source) || /(?:localhost|127\.0\.0\.1|0\.0\.0\.0)/i.test(source) || /^(?:undefined|null)$/i.test(source)));
      if (invalidImageSources.length) {
        throw new Error(`Final email contains ${invalidImageSources.length} invalid image source(s).`);
      }
      const info = await transporter.sendMail(mailOptions);
      const accepted = Array.isArray(info.accepted) ? info.accepted : [];
      const rejected = Array.isArray(info.rejected) ? info.rejected : [];
      const pending = Array.isArray(info.pending) ? info.pending : [];
      const recipientAccepted = accepted.some((address) => String(address).toLowerCase() === recipient.toLowerCase());
      const recipientRejected = rejected.some((address) => String(address).toLowerCase() === recipient.toLowerCase());
      const status = recipientAccepted && !recipientRejected ? 'Sent' : 'Failed';
      const deliveryError = status === 'Failed'
        ? `Recipient was not accepted by SMTP. accepted=${accepted.join(',')} rejected=${rejected.join(',')} pending=${pending.join(',')}`
        : '';
      results.push({
        recipientEmail: recipient,
        status,
        accepted,
        rejected,
        pending,
        response: info.response || '',
        responseCode: Number(String(info.response || '').match(/^\s*(\d{3})/)?.[1]) || undefined,
        messageId: info.messageId || '',
        errorMessage: deliveryError,
        deliveryStatus: status === 'Sent' ? 'Accepted by SMTP; final delivery is not confirmed.' : deliveryError,
      });
    } catch (error) {
      const errorDetails = logCampaignSmtpError(
        'mail-campaign.email.send.failed',
        '[mail-campaign] SMTP send failed:',
        error,
        config,
        { recipient },
      );
      results.push({
        recipientEmail: recipient,
        status: 'Failed',
        accepted: [],
        rejected: [recipient],
        pending: [],
        errorCode: errorDetails.code || '',
        responseCode: errorDetails.responseCode,
        command: errorDetails.command,
        response: errorDetails.response || '',
        messageId: '',
        errorMessage: getMailFailureMessage(error),
      });
    }
  }

  const successfullySent = results.filter((item) => item.status === 'Sent').length;
  const failed = results.filter((item) => item.status === 'Failed').length;

  logger.info('mail-campaign.email.send.complete', {
    totalRecipients: recipients.length,
    successfullySent,
    failed,
  });

  return {
    totalRecipients: recipients.length,
    successfullySent,
    failed,
    results,
  };
};

const sendRenewalReminder = async ({ recipient, employeeName, opf, renewalDate, daysRemaining = 7 }) => {
  const email = String(recipient || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, errorMessage: 'A valid renewal reminder recipient is required.' };
  }

  const config = getSmtpConfig();
  if (!config.auth.user || !config.auth.pass) {
    const message = 'SMTP credentials are not configured.';
    logger.error('renewal.reminder.email.config.invalid', { message });
    return { success: false, retryable: true, errorMessage: message };
  }

  const { opfNumber, subject, text, html } = buildRenewalReminderEmail({
    employeeName,
    opf,
    renewalDate,
    daysRemaining,
  });

  try {
    const transporter = createTransporter();
    try {
      await transporter.verify();
    } catch (error) {
      const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
      logger.error('renewal.reminder.email.smtp.verify.failed', {
        opfNo: opfNumber,
        ...getSmtpConnectionDetails(config),
        ...errorDetails,
      });
      return { success: false, retryable: true, errorMessage: errorDetails.message || 'SMTP verification failed.' };
    }
    const info = await transporter.sendMail({
      from: `Synov IT Services <${config.auth.user}>`,
      to: email,
      subject,
      text,
      html,
    });
    const accepted = Array.isArray(info.accepted) ? info.accepted : [];
    if (!accepted.some((address) => String(address).toLowerCase() === email)) {
      return { success: false, errorMessage: 'SMTP did not accept the renewal reminder recipient.' };
    }

    logger.info('renewal.reminder.email.sent', { opfNo: opfNumber });
    return { success: true, messageId: info.messageId || '' };
  } catch (error) {
    const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
    logger.error('renewal.reminder.email.send.failed', {
      opfNo: opfNumber,
      ...getSmtpConnectionDetails(config),
      ...errorDetails,
    });
    return { success: false, errorMessage: errorDetails.message || 'Failed to send renewal reminder.' };
  }
};

const sendQuotationEmail = async ({
  recipient,
  cc = '',
  subject,
  message,
  quotationNumber,
  pdfBuffer,
  pdfFileName,
}) => {
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const parseEmails = (value) => String(value || '').split(/[,;\s]+/).map((item) => item.trim()).filter(Boolean);
  const toList = parseEmails(recipient);
  const ccList = parseEmails(cc);
  const config = getSmtpConfig();
  const smtpUser = config.auth.user;

  logger.info('quotation.email.send.start', {
    recipient,
    quotationNumber,
  });

  if (!smtpUser || !config.auth.pass) {
    const message = 'SMTP credentials are not configured. EMAIL_USER and EMAIL_PASS are required.';
    logger.error('quotation.email.config.invalid', { message });
    return {
      success: false,
      message,
      status: 'Failed',
      errorMessage: message,
    };
  }

  if (!toList.length || toList.some((email) => !emailPattern.test(email)) || ccList.some((email) => !emailPattern.test(email))) {
    const message = 'Invalid recipient or CC email address.';
    logger.error('quotation.email.recipient.invalid', { recipient, message });
    return {
      success: false,
      message,
      status: 'Failed',
      errorMessage: message,
    };
  }

  if (toList.length + ccList.length > 10) {
    const message = 'A maximum of 10 email recipients is allowed.';
    logger.error('quotation.email.recipient.limit.exceeded', { recipientCount: toList.length + ccList.length });
    return {
      success: false,
      message,
      status: 'Failed',
      errorMessage: message,
    };
  }

  if (!pdfBuffer || !pdfFileName) {
    const message = 'PDF buffer or filename is missing.';
    logger.error('quotation.email.pdf.missing', { message });
    return {
      success: false,
      message,
      status: 'Failed',
      errorMessage: message,
    };
  }

  const defaultMessage = `Dear Sir/Madam,\n\nPlease find attached the quotation.\n\nBest regards,\nSynov IT Services`;
  const defaultHtml = `<p>Dear Sir/Madam,</p><p>Please find attached the quotation ${quotationNumber}.</p><p>Best regards,<br>Synov IT Services</p>`;
  const emailMessage = message === undefined ? defaultMessage : String(message);
  const emailHtml = message === undefined
    ? defaultHtml
    : `<p>${escapeHtml(emailMessage).replace(/\r?\n/g, '<br>')}</p>`;

  const transporter = createTransporter();

  try {
    await transporter.verify();
    logger.info('quotation.email.smtp.verified', getSmtpConnectionDetails(config));
  } catch (error) {
    const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
    logger.error('quotation.email.smtp.verify.failed', {
      ...getSmtpConnectionDetails(config),
      ...errorDetails,
    });

    return {
      success: false,
      message: errorDetails.message || 'SMTP verification failed',
      status: 'Failed',
      errorMessage: errorDetails.message || 'SMTP verification failed',
    };
  }

  try {
    const mailOptions = {
      from: `CRM Quotation <${smtpUser}>`,
      to: toList.join(', '),
      cc: ccList.length ? ccList.join(', ') : undefined,
      subject: subject || `Quotation ${quotationNumber}`,
      text: emailMessage,
      html: emailHtml,
      attachments: [
        {
          filename: pdfFileName,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    };

    const info = await transporter.sendMail(mailOptions);
    const accepted = Array.isArray(info.accepted) ? info.accepted.map((address) => String(address).toLowerCase()) : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected.map((address) => String(address).toLowerCase()) : [];
    const unconfirmedRecipients = [...toList, ...ccList]
      .filter((email) => !accepted.includes(email.toLowerCase()));
    if (unconfirmedRecipients.length) {
      const allRejected = unconfirmedRecipients.every((email) => rejected.includes(email.toLowerCase()));
      const message = allRejected
        ? 'The configured email service did not accept one or more recipients.'
        : 'The email service did not confirm acceptance for every recipient. Check delivery before retrying.';
      logger.error('quotation.email.send.not-accepted', {
        recipientCount: unconfirmedRecipients.length,
        quotationNumber,
      });
      return {
        success: false,
        message,
        status: 'Failed',
        errorMessage: message,
      };
    }

    logger.info('quotation.email.send.success', {
      recipient,
      quotationNumber,
      messageId: info.messageId,
    });

    return {
      success: true,
      message: 'Quotation email sent successfully',
      status: 'Sent',
      messageId: info.messageId,
    };
  } catch (error) {
    const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
    logger.error('quotation.email.send.failed', {
      recipient,
      quotationNumber,
      ...getSmtpConnectionDetails(config),
      ...errorDetails,
    });

    return {
      success: false,
      message: errorDetails.message || 'Failed to send quotation email',
      status: 'Failed',
      errorMessage: errorDetails.message || 'Unknown email sending error',
    };
  }
};

const sendSalesPerformanceEmail = async ({
  recipient,
  subject,
  message,
  pdfBuffer,
  pdfFileName,
}) => {
  const email = String(recipient || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, safeToRetry: true, errorMessage: 'Enter a valid recipient email address.' };
  }
  if (!subject || !String(subject).trim() || String(subject).length > 200) {
    return { success: false, safeToRetry: true, errorMessage: 'Email subject is required and must be 200 characters or fewer.' };
  }
  if (!message || !String(message).trim() || String(message).length > 10000) {
    return { success: false, safeToRetry: true, errorMessage: 'Email message is required and must be 10,000 characters or fewer.' };
  }
  if (!Buffer.isBuffer(pdfBuffer) || !pdfBuffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return { success: false, safeToRetry: true, errorMessage: 'A generated Sales Performance PDF is required.' };
  }
  if (!pdfFileName || !/^[a-zA-Z0-9._-]+\.pdf$/i.test(pdfFileName)) {
    return { success: false, safeToRetry: true, errorMessage: 'The generated report filename is invalid.' };
  }

  const config = getSmtpConfig();
  if (!config.auth.user || !config.auth.pass) {
    const errorMessage = 'SMTP email credentials are not configured on the Sales backend.';
    logger.error('sales-performance.email.config.invalid', { message: errorMessage });
    return { success: false, safeToRetry: true, errorMessage };
  }

  let transporter;
  try {
    transporter = createTransporter();
    await transporter.verify();
  } catch (error) {
    const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
    logger.error('sales-performance.email.smtp.verify.failed', {
      recipient: email,
      ...getSmtpConnectionDetails(config),
      ...errorDetails,
    });
    return {
      success: false,
      safeToRetry: true,
      errorMessage: errorDetails.message || errorDetails.response || 'SMTP verification failed; the report email was not sent.',
      messageId: String(error.messageId || ''),
      providerResponse: String(errorDetails.response || '').slice(0, 2000),
    };
  }

  let info;
  try {
    info = await transporter.sendMail({
      from: `Synov IT Services <${config.auth.user}>`,
      to: email,
      subject: String(subject).trim(),
      text: String(message).trim(),
      html: `<p>${escapeHtml(String(message).trim()).replace(/\r?\n/g, '<br>')}</p>`,
      attachments: [{
        filename: pdfFileName,
        content: pdfBuffer,
        contentType: 'application/pdf',
      }],
    });
  } catch (error) {
    const errorDetails = getSmtpErrorDetails(error, config.auth.pass, config.auth.user);
    logger.error('sales-performance.email.send.failed', {
      recipient: email,
      ...getSmtpConnectionDetails(config),
      ...errorDetails,
    });
    return {
      success: false,
      uncertain: true,
      errorMessage: `SMTP connection ended before delivery could be confirmed. ${errorDetails.message || errorDetails.response || 'Check the recipient inbox before retrying.'}`,
      messageId: String(error.messageId || ''),
      providerResponse: String(errorDetails.response || '').slice(0, 2000),
    };
  }

  const accepted = Array.isArray(info.accepted) ? info.accepted : [];
  const providerResponse = String(info.response || '').slice(0, 2000);
  const messageId = String(info.messageId || '');
  if (accepted.some((address) => String(address).toLowerCase() === email)) {
    logger.info('sales-performance.email.send.success', { recipient: email, messageId, providerResponse });
    return { success: true, messageId, providerResponse };
  }
  const pending = Array.isArray(info.pending) ? info.pending : [];
  if (pending.some((address) => String(address).toLowerCase() === email)
    || !Array.isArray(info.rejected)
    || !info.rejected.some((address) => String(address).toLowerCase() === email)) {
    return {
      success: false,
      uncertain: true,
      errorMessage: 'The email service did not confirm whether it accepted the recipient. Check the recipient inbox before retrying.',
      messageId,
      providerResponse,
    };
  }
  return {
    success: false,
    safeToRetry: true,
    errorMessage: 'The configured email service did not accept the recipient.',
    messageId,
    providerResponse,
  };
};

const sendSupportEmail = async ({ to, replyTo, subject, text, html }) => {
  const config = getSmtpConfig();
  if (!config.auth.user || !config.auth.pass) {
    throw new Error('SMTP credentials are not configured.');
  }
  const transporter = createTransporter();
  return transporter.sendMail({
    from: `${process.env.MAIL_FROM_NAME || 'CRM Sales Assistant'} <${config.auth.user}>`,
    to,
    ...(replyTo ? { replyTo } : {}),
    subject,
    text,
    html,
  });
};

module.exports = {
  sendCampaignEmails,
  normalizeRecipients,
  getSmtpErrorDetails,
  getMailFailureMessage,
  sendRenewalReminder,
  sendQuotationEmail,
  sendSalesPerformanceEmail,
  buildRenewalReminderEmail,
  sendSupportEmail,
};
