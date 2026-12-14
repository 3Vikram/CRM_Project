const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const logger = require('../utils/logger');
const { sendCampaignEmails, sendSalesPerformanceEmail } = require('../services/emailService');

const smtpEnvKeys = [
  'EMAIL_USER',
  'EMAIL_PASS',
  'SMTP_USER',
  'SMTP_PASS',
  'GMAIL_APP_PASSWORD',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
];

const withSmtpEnv = async (overrides, run) => {
  const originalEnv = Object.fromEntries(smtpEnvKeys.map((key) => [key, process.env[key]]));
  const originalCreateTransport = nodemailer.createTransport;
  const originalLogger = { info: logger.info, error: logger.error };

  for (const key of smtpEnvKeys) {
    if (Object.hasOwn(overrides, key)) {
      process.env[key] = overrides[key];
    } else {
      delete process.env[key];
    }
  }

  try {
    await run({
      setTransport: (transport) => {
        nodemailer.createTransport = transport;
      },
      setLogger: (methods) => Object.assign(logger, methods),
    });
  } finally {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    nodemailer.createTransport = originalCreateTransport;
    Object.assign(logger, originalLogger);
  }
};

test('logs SMTP error details while redacting the configured password', async () => {
  await withSmtpEnv({
    EMAIL_USER: 'mailer@synovconnect.com',
    EMAIL_PASS: 'smtp-test-secret',
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
  }, async ({ setTransport, setLogger }) => {
    const errors = [];
    setLogger({ error: (event, metadata) => errors.push({ event, metadata }) });
    setTransport(() => ({
      verify: async () => {
        const error = new Error('Authentication failed for smtp-test-secret');
        error.code = 'EAUTH';
        error.command = 'AUTH PLAIN';
        error.responseCode = 535;
        error.response = '535 smtp-test-secret rejected';
        throw error;
      },
    }));

    const report = await sendCampaignEmails({
      subject: 'Test',
      html: '<p>Campaign content</p>',
      to: ['recipient@example.com'],
    });

    assert.equal(report.results[0].status, 'Failed');
    assert.equal(report.failed, 1);
    assert.equal(errors.length, 1);
    assert.deepEqual(
      Object.fromEntries(['code', 'command', 'responseCode'].map((key) => [key, errors[0].metadata[key]])),
      { code: 'EAUTH', command: 'AUTH PLAIN', responseCode: 535 },
    );
    assert.match(errors[0].metadata.response, /535 \[REDACTED\] rejected/);
    assert.doesNotMatch(JSON.stringify(errors), /smtp-test-secret/);
    assert.doesNotMatch(report.results[0].errorMessage, /smtp-test-secret/);
  });
});

test('preserves SMTP credential fallbacks and marks unaccepted recipients as failed', async () => {
  await withSmtpEnv({
    EMAIL_USER: '',
    EMAIL_PASS: '',
    SMTP_USER: 'fallback@synovconnect.com',
    SMTP_PASS: 'fallback-password',
    SMTP_HOST: '',
    SMTP_PORT: '',
    SMTP_SECURE: '',
  }, async ({ setTransport, setLogger }) => {
    let transportConfig;
    const infoLogs = [];
    const trackingUrl = 'https://tracking.example/open/private-tracking-token';
    setLogger({ info: (event, metadata) => infoLogs.push({ event, metadata }) });
    setTransport((config) => {
      transportConfig = config;
      return {
        verify: async () => {},
        sendMail: async () => ({
          accepted: [],
          rejected: ['recipient@example.com'],
          pending: [],
          response: '550 Recipient rejected',
          messageId: '',
        }),
      };
    });

    const report = await sendCampaignEmails({
      subject: 'Test',
      html: (recipient) => `<p>Private campaign content for ${recipient}</p><img src="${trackingUrl}">`,
      to: ['recipient@example.com'],
      tracking: () => ({
        campaignId: 'campaign-1',
        trackingId: 'private-tracking-token',
        url: trackingUrl,
      }),
    });

    assert.equal(transportConfig.auth.user, 'fallback@synovconnect.com');
    assert.equal(transportConfig.auth.pass, 'fallback-password');
    assert.equal(transportConfig.host, 'smtp.gmail.com');
    assert.equal(transportConfig.port, 465);
    assert.equal(transportConfig.secure, true);
    assert.equal(report.results[0].status, 'Failed');
    assert.equal(report.successfullySent, 0);
    assert.equal(report.failed, 1);
    const serializedLogs = JSON.stringify(infoLogs);
    assert.doesNotMatch(serializedLogs, /Private campaign content/);
    assert.doesNotMatch(serializedLogs, /private-tracking-token/);
    assert.doesNotMatch(serializedLogs, /tracking\.example/);
    assert.doesNotMatch(serializedLogs, /fallback-password/);
  });
});

test('sends a validated Sales Performance PDF as an attachment through the configured SMTP service', async () => {
  await withSmtpEnv({
    EMAIL_USER: 'mailer@synovconnect.com',
    EMAIL_PASS: 'smtp-test-secret',
  }, async ({ setTransport, setLogger }) => {
    let sentMail;
    setLogger({ info: () => {}, error: () => {} });
    setTransport(() => ({
      verify: async () => {},
      sendMail: async (mail) => {
        sentMail = mail;
        return { accepted: ['manager@example.com'], messageId: 'message-1', response: '250 2.0.0 accepted' };
      },
    }));

    const pdfBuffer = Buffer.from('%PDF-1.4 test content');
    const result = await sendSalesPerformanceEmail({
      recipient: 'manager@example.com',
      subject: 'Sales Performance Report',
      message: 'Please review the report.',
      pdfBuffer,
      pdfFileName: 'Sales_Performance_Report_November_2026.pdf',
    });

    assert.equal(result.success, true);
    assert.equal(result.messageId, 'message-1');
    assert.equal(result.providerResponse, '250 2.0.0 accepted');
    assert.equal(sentMail.to, 'manager@example.com');
    assert.equal(sentMail.attachments[0].contentType, 'application/pdf');
    assert.equal(sentMail.attachments[0].filename, 'Sales_Performance_Report_November_2026.pdf');
    assert.equal(sentMail.attachments[0].content, pdfBuffer);
  });
});

test('rejects invalid Sales Performance email recipients without contacting SMTP', async () => {
  let transportCreated = false;
  const originalCreateTransport = nodemailer.createTransport;
  nodemailer.createTransport = () => {
    transportCreated = true;
    throw new Error('SMTP must not be used for invalid recipients.');
  };
  try {
    const result = await sendSalesPerformanceEmail({
      recipient: 'not-an-email',
      subject: 'Sales Performance Report',
      message: 'Please review the report.',
      pdfBuffer: Buffer.from('%PDF-1.4 test content'),
      pdfFileName: 'Sales_Performance_Report_November_2026.pdf',
    });
    assert.equal(result.success, false);
    assert.match(result.errorMessage, /valid recipient email/);
    assert.equal(transportCreated, false);
  } finally {
    nodemailer.createTransport = originalCreateTransport;
  }
});

test('marks SMTP verification failures as safe to retry', async () => {
  await withSmtpEnv({
    EMAIL_USER: 'mailer@synovconnect.com',
    EMAIL_PASS: 'smtp-test-secret',
  }, async ({ setTransport, setLogger }) => {
    setLogger({ info: () => {}, error: () => {} });
    setTransport(() => ({
      verify: async () => {
        throw new Error('SMTP authentication failed.');
      },
      sendMail: async () => {
        throw new Error('sendMail must not run when SMTP verification fails.');
      },
    }));

    const result = await sendSalesPerformanceEmail({
      recipient: 'manager@example.com',
      subject: 'Sales Performance Report',
      message: 'Please review the report.',
      pdfBuffer: Buffer.from('%PDF-1.4 test content'),
      pdfFileName: 'Sales_Performance_Report_November_2026.pdf',
    });

    assert.equal(result.success, false);
    assert.equal(result.safeToRetry, true);
  });
});

test('marks interrupted SMTP delivery as uncertain to prevent duplicate sends', async () => {
  await withSmtpEnv({
    EMAIL_USER: 'mailer@synovconnect.com',
    EMAIL_PASS: 'smtp-test-secret',
  }, async ({ setTransport, setLogger }) => {
    setLogger({ info: () => {}, error: () => {} });
    setTransport(() => ({
      verify: async () => {},
      sendMail: async () => {
        const error = new Error('Connection lost after DATA.');
        error.command = 'DATA';
        error.response = '451 temporary connection failure';
        throw error;
      },
    }));

    const result = await sendSalesPerformanceEmail({
      recipient: 'manager@example.com',
      subject: 'Sales Performance Report',
      message: 'Please review the report.',
      pdfBuffer: Buffer.from('%PDF-1.4 test content'),
      pdfFileName: 'Sales_Performance_Report_November_2026.pdf',
    });

    assert.equal(result.success, false);
    assert.equal(result.uncertain, true);
    assert.match(result.errorMessage, /delivery could be confirmed/i);
    assert.equal(result.providerResponse, '451 temporary connection failure');
  });
});

test('records an explicit provider rejection as failed and safe to retry', async () => {
  await withSmtpEnv({
    EMAIL_USER: 'mailer@synovconnect.com',
    EMAIL_PASS: 'smtp-test-secret',
  }, async ({ setTransport, setLogger }) => {
    setLogger({ info: () => {}, error: () => {} });
    setTransport(() => ({
      verify: async () => {},
      sendMail: async () => ({
        accepted: [],
        rejected: ['manager@example.com'],
        response: '550 5.1.1 mailbox unavailable',
        messageId: 'rejected-message-1',
      }),
    }));

    const result = await sendSalesPerformanceEmail({
      recipient: 'manager@example.com',
      subject: 'Sales Performance Report',
      message: 'Please review the report.',
      pdfBuffer: Buffer.from('%PDF-1.4 test content'),
      pdfFileName: 'Sales_Performance_Report_November_2026.pdf',
    });

    assert.equal(result.success, false);
    assert.equal(result.safeToRetry, true);
    assert.equal(result.messageId, 'rejected-message-1');
    assert.equal(result.providerResponse, '550 5.1.1 mailbox unavailable');
  });
});
