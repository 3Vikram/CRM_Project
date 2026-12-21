const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const EmailLog = require('../models/EmailLog');
const reportService = require('../services/salesPerformanceReportService');
const salesAnalyticsController = require('../controllers/salesAnalyticsController');
const { createPdfToken } = reportService;
let capturedAnalyticsRequest;
const originalGenerationDependencies = {
  getAnalyticsData: salesAnalyticsController._getAnalyticsData,
  buildReport: reportService.buildSalesPerformanceReport,
  createPdf: reportService.createSalesPerformancePdf,
};
salesAnalyticsController._getAnalyticsData = async (request) => {
  capturedAnalyticsRequest = request;
  return {};
};
reportService.buildSalesPerformanceReport = (_analytics, period) => ({
  ...period,
  periodLabel: `${period.startDate} – ${period.endDate}`,
});
reportService.createSalesPerformancePdf = async () => Buffer.from('%PDF-1.4 test report');
const salesPerformanceReportController = require('../controllers/salesPerformanceReportController');
salesAnalyticsController._getAnalyticsData = originalGenerationDependencies.getAnalyticsData;
reportService.buildSalesPerformanceReport = originalGenerationDependencies.buildReport;
reportService.createSalesPerformancePdf = originalGenerationDependencies.createPdf;
const {
  generateSalesPerformanceReport,
  getSalesPerformanceEmailStatus,
  sendSalesPerformanceReport,
} = salesPerformanceReportController;

const originalMethods = {
  create: EmailLog.create,
  findOne: EmailLog.findOne,
  findOneAndUpdate: EmailLog.findOneAndUpdate,
  findByIdAndUpdate: EmailLog.findByIdAndUpdate,
  createTransport: nodemailer.createTransport,
};
const smtpEnvKeys = ['EMAIL_USER', 'EMAIL_PASS'];

const withEmailControllerMocks = async (setup, run) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalSmtpEnv = Object.fromEntries(smtpEnvKeys.map((key) => [key, process.env[key]]));
  process.env.JWT_SECRET = 'sales-report-controller-test-secret';
  process.env.EMAIL_USER = 'mailer@example.com';
  process.env.EMAIL_PASS = 'smtp-controller-test-password';
  try {
    await setup();
    await run();
  } finally {
    EmailLog.create = originalMethods.create;
    EmailLog.findOne = originalMethods.findOne;
    EmailLog.findOneAndUpdate = originalMethods.findOneAndUpdate;
    EmailLog.findByIdAndUpdate = originalMethods.findByIdAndUpdate;
    nodemailer.createTransport = originalMethods.createTransport;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    for (const [key, value] of Object.entries(originalSmtpEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const makeRequest = (recipient = 'first@example.com') => {
  const reportId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'sales-user-1';
  const pdfBuffer = Buffer.from('%PDF-1.4 test report');
  const expiresAt = Date.now() + 60_000;
  return {
    user: { id: userId },
    body: {
      reportId,
      pdfBase64: pdfBuffer.toString('base64'),
      pdfToken: createPdfToken({ userId, reportId, expiresAt, pdfBuffer }),
      filename: 'Sales_Performance_Report_November_2026.pdf',
      recipient,
      subject: 'Sales Performance Report',
      message: 'Please review the report.',
    },
  };
};

const makeStatusRequest = (recipient = 'first@example.com') => ({
  user: { id: 'sales-user-1' },
  query: {
    reportId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    recipient,
  },
});

const makeResponse = () => ({
  statusCode: 200,
  headers: {},
  status(code) {
    this.statusCode = code;
    return this;
  },
  set(headers) {
    Object.assign(this.headers, headers);
    return this;
  },
  send(body) {
    this.body = body;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('serves generated reports as PDF when explicitly requested and preserves the JSON contract', async () => {
  const body = {
    reportType: 'custom',
    startDate: '2026-11-12',
    endDate: '2026-11-12',
  };
  const pdfRequest = {
    user: { id: 'sales-user-1' },
    headers: { accept: 'application/pdf' },
    body,
  };
  const pdfResponse = makeResponse();
  await generateSalesPerformanceReport(pdfRequest, pdfResponse);

  assert.equal(pdfResponse.statusCode, 200);
  assert.equal(pdfResponse.headers['Content-Type'], 'application/pdf');
  assert.match(pdfResponse.headers['Content-Disposition'], /^attachment; filename="Sales_Performance_Report_2026-11-12_to_2026-11-12\.pdf"$/);
  assert.equal(pdfResponse.body.toString(), '%PDF-1.4 test report');
  assert.deepEqual(capturedAnalyticsRequest.query, {
    period: 'custom',
    comparisonPeriod: 'custom',
    startDate: body.startDate,
    endDate: body.endDate,
  });

  const jsonRequest = {
    user: { id: 'sales-user-1' },
    headers: { accept: 'application/json, text/plain, */*' },
    body,
  };
  const jsonResponse = makeResponse();
  await generateSalesPerformanceReport(jsonRequest, jsonResponse);

  assert.equal(jsonResponse.statusCode, 200);
  assert.equal(jsonResponse.body.success, true);
  assert.equal(jsonResponse.body.data.pdfBase64, Buffer.from('%PDF-1.4 test report').toString('base64'));
});

test('omits empty unique tracking keys from report email logs', () => {
  const log = new EmailLog({
    campaignId: 'sales-performance:report-1',
    recipientEmail: 'manager@example.com',
    recipientId: 'sales-report:user:report:recipient',
  });

  assert.equal(log.trackingId, undefined);
  assert.equal(log.trackingToken, undefined);
  assert.equal(EmailLog.schema.path('status').enumValues.includes('Accepted'), true);
});

test('status refresh returns provider acceptance and message details', async () => {
  const state = {
    status: 'Accepted',
    providerMessageId: 'provider-message-123',
    providerResponse: '250 2.0.0 accepted',
    errorMessage: '',
    updatedAt: new Date(),
  };
  await withEmailControllerMocks(async () => {
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => ({ ...state }) };
      },
    });
  }, async () => {
    const response = makeResponse();
    await getSalesPerformanceEmailStatus(makeStatusRequest(), response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.status, 'accepted');
    assert.equal(response.body.messageId, 'provider-message-123');
    assert.equal(response.body.providerResponse, '250 2.0.0 accepted');
  });
});

test('status refresh reports processing, unknown, and missing attempts distinctly', async () => {
  let state = {
    status: 'Processing',
    errorMessage: '',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await withEmailControllerMocks(async () => {
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => (state ? { ...state } : null) };
      },
    });
    EmailLog.findOneAndUpdate = async (_filter, update) => {
      Object.assign(state, update.$set);
      return state;
    };
  }, async () => {
    const processingResponse = makeResponse();
    await getSalesPerformanceEmailStatus(makeStatusRequest(), processingResponse);
    assert.equal(processingResponse.body.status, 'processing');

    state = {
      ...state,
      createdAt: new Date(Date.now() - 5 * 60 * 1000),
      updatedAt: new Date(Date.now() - 5 * 60 * 1000),
    };
    const unknownResponse = makeResponse();
    await getSalesPerformanceEmailStatus(makeStatusRequest(), unknownResponse);
    assert.equal(unknownResponse.body.status, 'unknown');
    assert.equal(state.status, 'Uncertain');

    state = null;
    const missingResponse = makeResponse();
    await getSalesPerformanceEmailStatus(makeStatusRequest(), missingResponse);
    assert.equal(missingResponse.body.status, 'not_found');
  });
});

test('allows another recipient to receive the same generated report', async () => {
  const records = [];
  const updates = [];
  await withEmailControllerMocks(async () => {
    EmailLog.create = async (record) => {
      records.push(record);
      return { _id: `email-log-${records.length}` };
    };
    EmailLog.findByIdAndUpdate = async (_id, update) => updates.push(update);
    nodemailer.createTransport = () => ({
      verify: async () => {},
      sendMail: async ({ to }) => ({
        accepted: [to],
        messageId: `message-${to}`,
        response: '250 2.0.0 accepted',
      }),
    });
  }, async () => {
    const firstResponse = makeResponse();
    await sendSalesPerformanceReport(makeRequest('first@example.com'), firstResponse);
    const secondResponse = makeResponse();
    await sendSalesPerformanceReport(makeRequest('second@example.com'), secondResponse);

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(secondResponse.statusCode, 200);
    assert.equal(firstResponse.body.success, true);
    assert.equal(secondResponse.body.success, true);
    assert.equal(firstResponse.body.status, 'accepted');
    assert.equal(records.length, 2);
    assert.notEqual(records[0].recipientId, records[1].recipientId);
    assert.deepEqual(updates.map((update) => update.status), ['Accepted', 'Accepted']);
    assert.equal(updates[0].providerMessageId, 'message-first@example.com');
    assert.equal(updates[0].providerResponse, '250 2.0.0 accepted');
  });
});

test('does not misread tracking-index conflicts as an existing email attempt', async () => {
  let transportCreated = false;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async () => {
      const duplicateError = new Error('Duplicate trackingId index.');
      duplicateError.code = 11000;
      duplicateError.keyPattern = { trackingId: 1 };
      throw duplicateError;
    };
    nodemailer.createTransport = () => {
      transportCreated = true;
      throw new Error('Provider must not be contacted when no log can be created.');
    };
  }, async () => {
    const response = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), response);

    assert.equal(response.statusCode, 500);
    assert.equal(response.body.status, 'failed');
    assert.match(response.body.message, /no email was sent/i);
    assert.equal(transportCreated, false);
  });
});

test('records an explicit provider rejection as failed with its response', async () => {
  let finalUpdate;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async () => ({ _id: 'email-log-rejected' });
    EmailLog.findByIdAndUpdate = async (_id, update) => {
      finalUpdate = update;
      return { _id: 'email-log-rejected' };
    };
    nodemailer.createTransport = () => ({
      verify: async () => {},
      sendMail: async () => ({
        accepted: [],
        rejected: ['first@example.com'],
        messageId: 'message-rejected',
        response: '550 5.1.1 mailbox unavailable',
      }),
    });
  }, async () => {
    const response = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), response);

    assert.equal(response.statusCode, 502);
    assert.equal(response.body.status, 'failed');
    assert.equal(finalUpdate.status, 'Failed');
    assert.equal(finalUpdate.providerMessageId, 'message-rejected');
    assert.equal(finalUpdate.providerResponse, '550 5.1.1 mailbox unavailable');
  });
});

test('releases the retry lock after a confirmed SMTP failure', async () => {
  let state;
  let transportCount = 0;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async (record) => {
      if (!state) {
        state = { ...record, _id: 'email-log-retry', createdAt: new Date(), updatedAt: new Date() };
        return state;
      }
      const duplicateError = new Error('Duplicate recipient key.');
      duplicateError.code = 11000;
      duplicateError.keyPattern = { recipientId: 1 };
      throw duplicateError;
    };
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => ({ ...state }) };
      },
    });
    EmailLog.findOneAndUpdate = async (_filter, update) => {
      Object.assign(state, update.$set, { updatedAt: new Date() });
      return state;
    };
    EmailLog.findByIdAndUpdate = async (_id, update) => Object.assign(state, update);
    nodemailer.createTransport = () => {
      const attempt = transportCount++;
      return {
        verify: async () => {
          if (attempt === 0) throw new Error('SMTP authentication failed.');
        },
        sendMail: async ({ to }) => ({ accepted: [to], messageId: 'message-retry' }),
      };
    };
  }, async () => {
    const firstResponse = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), firstResponse);
    assert.equal(firstResponse.statusCode, 502);
    assert.equal(state.status, 'Failed');

    const retryResponse = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), retryResponse);
    assert.equal(retryResponse.statusCode, 200);
    assert.equal(state.status, 'Accepted');
    assert.equal(transportCount, 2);
  });
});

test('converts a legacy abandoned processing lock to uncertain without resending', async () => {
  let state = {
    status: 'Failed',
    errorMessage: 'Email delivery is in progress.',
    createdAt: new Date(Date.now() - 5 * 60 * 1000),
    updatedAt: new Date(Date.now() - 5 * 60 * 1000),
  };
  let transportCreated = false;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async () => {
      const duplicateError = new Error('Duplicate recipient key.');
      duplicateError.code = 11000;
      duplicateError.keyPattern = { recipientId: 1 };
      throw duplicateError;
    };
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => ({ ...state }) };
      },
    });
    EmailLog.findOneAndUpdate = async (_filter, update) => {
      Object.assign(state, update.$set);
      return state;
    };
    nodemailer.createTransport = () => {
      transportCreated = true;
      throw new Error('An uncertain prior delivery must not be sent again.');
    };
  }, async () => {
    const response = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), response);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /delivery status is uncertain/i);
    assert.equal(state.status, 'Uncertain');
    assert.equal(transportCreated, false);
  });
});

test('rejects a duplicate request while the original email is actively processing', async () => {
  const state = {
    status: 'Processing',
    errorMessage: '',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  let transportCreated = false;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async () => {
      const duplicateError = new Error('Duplicate recipient key.');
      duplicateError.code = 11000;
      duplicateError.keyPattern = { recipientId: 1 };
      throw duplicateError;
    };
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => ({ ...state }) };
      },
    });
    nodemailer.createTransport = () => {
      transportCreated = true;
      throw new Error('An active duplicate must not start another send.');
    };
  }, async () => {
    const response = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), response);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /still being processed/i);
    assert.equal(transportCreated, false);
  });
});

test('does not retry a legacy failed attempt whose delivery result is unknown', async () => {
  let state = {
    status: 'Failed',
    errorMessage: 'Connection closed after DATA.',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  let transportCreated = false;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async () => {
      const duplicateError = new Error('Duplicate recipient key.');
      duplicateError.code = 11000;
      duplicateError.keyPattern = { recipientId: 1 };
      throw duplicateError;
    };
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => ({ ...state }) };
      },
    });
    EmailLog.findOneAndUpdate = async (_filter, update) => {
      Object.assign(state, update.$set);
      return state;
    };
    nodemailer.createTransport = () => {
      transportCreated = true;
      throw new Error('A potentially sent message must not be retried.');
    };
  }, async () => {
    const response = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), response);

    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /may have been delivered/i);
    assert.equal(state.status, 'Uncertain');
    assert.equal(transportCreated, false);
  });
});

test('records an interrupted SMTP send as uncertain and blocks a duplicate delivery', async () => {
  let state;
  let transportCount = 0;
  await withEmailControllerMocks(async () => {
    EmailLog.create = async (record) => {
      if (!state) {
        state = { ...record, _id: 'email-log-uncertain', createdAt: new Date(), updatedAt: new Date() };
        return state;
      }
      const duplicateError = new Error('Duplicate recipient key.');
      duplicateError.code = 11000;
      duplicateError.keyPattern = { recipientId: 1 };
      throw duplicateError;
    };
    EmailLog.findOne = () => ({
      select() {
        return { lean: async () => ({ ...state }) };
      },
    });
    EmailLog.findByIdAndUpdate = async (_id, update) => Object.assign(state, update);
    nodemailer.createTransport = () => {
      transportCount += 1;
      return {
        verify: async () => {},
        sendMail: async () => {
          throw new Error('Connection interrupted after sending started.');
        },
      };
    };
  }, async () => {
    const firstResponse = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), firstResponse);
    assert.equal(firstResponse.statusCode, 502);
    assert.equal(state.status, 'Uncertain');

    const duplicateResponse = makeResponse();
    await sendSalesPerformanceReport(makeRequest(), duplicateResponse);
    assert.equal(duplicateResponse.statusCode, 409);
    assert.match(duplicateResponse.body.message, /check the recipient inbox/i);
    assert.equal(transportCount, 1);
  });
});
