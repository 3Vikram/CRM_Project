const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const Lead = require('../models/Lead');
const leadController = require('../controllers/leadController');

const createResponse = () => ({
  statusCode: 200,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('sends the uploaded quotation PDF and records recipients in the timeline', async () => {
  const originalEnv = {
    EMAIL_USER: process.env.EMAIL_USER,
    EMAIL_PASS: process.env.EMAIL_PASS,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
  };
  const originalCreateTransport = nodemailer.createTransport;
  const originalFindById = Lead.findById;
  const timeline = [];
  let savedMail;
  const lead = {
    _id: 'lead-1',
    quotationId: 'SIS/Q/2026/R001',
    timeline,
    save: async () => {},
  };

  process.env.EMAIL_USER = 'mailer@synovconnect.com';
  process.env.EMAIL_PASS = 'smtp-test-secret';
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  nodemailer.createTransport = () => ({
    verify: async () => {},
    sendMail: async (mail) => {
      savedMail = mail;
      return { accepted: ['customer@example.com', 'manager@example.com'], messageId: 'quotation-email-1' };
    },
  });
  Lead.findById = async () => lead;

  try {
    const response = createResponse();
    const pdfBuffer = Buffer.from('%PDF-1.4 test content');
    await leadController.sendQuotationEmail({
      params: { id: 'lead-1' },
      body: {
        to: 'customer@example.com',
        cc: 'manager@example.com',
        subject: 'Quotation SIS/Q/2026/R001 from Synov',
        message: 'Please see the attached quotation.',
      },
      file: { mimetype: 'application/pdf', buffer: pdfBuffer },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.success, true);
    assert.equal(savedMail.attachments[0].filename, 'SIS-Q-2026-R001.pdf');
    assert.equal(savedMail.attachments[0].content, pdfBuffer);
    assert.equal(timeline[0].title, 'Quotation emailed');
    assert.match(timeline[0].description, /customer@example\.com/);
    assert.match(timeline[0].description, /manager@example\.com/);
    assert.ok(timeline[0].createdAt instanceof Date);
  } finally {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    nodemailer.createTransport = originalCreateTransport;
    Lead.findById = originalFindById;
  }
});

test('rejects a multipart attachment without a PDF signature', async () => {
  const originalFindById = Lead.findById;
  let databaseQueried = false;
  Lead.findById = async () => {
    databaseQueried = true;
    return null;
  };

  try {
    const response = createResponse();
    await leadController.sendQuotationEmail({
      params: { id: 'lead-1' },
      body: { to: 'customer@example.com', subject: 'Quotation' },
      file: { mimetype: 'application/pdf', buffer: Buffer.from('not a pdf') },
    }, response);

    assert.equal(response.statusCode, 400);
    assert.match(response.body.message, /not a valid PDF/i);
    assert.equal(databaseQueried, false);
  } finally {
    Lead.findById = originalFindById;
  }
});
