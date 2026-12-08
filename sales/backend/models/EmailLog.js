const mongoose = require('mongoose');

const emailLogSchema = new mongoose.Schema(
  {
    campaignId: { type: String, required: true, index: true },
    campaignName: { type: String, default: '' },
    recipientEmail: { type: String, required: true, trim: true, lowercase: true },
    status: {
      type: String,
      enum: ['Processing', 'Accepted', 'Sent', 'Failed', 'Uncertain'],
      default: 'Failed',
    },
    sentAt: { type: Date, default: Date.now },
    errorMessage: { type: String, default: '' },
    providerMessageId: { type: String, default: '' },
    providerResponse: { type: String, default: '' },
    senderEmail: { type: String, default: '', trim: true, lowercase: true },
    recipientId: { type: String, default: '', unique: true, sparse: true, index: true },
    trackingId: { type: String, default: undefined, unique: true, sparse: true, index: true },
    trackingToken: { type: String, default: undefined, unique: true, sparse: true, index: true },
    openedAt: { type: Date, default: null },
    openCount: { type: Number, default: 0 },
    firstOpenedAt: { type: Date, default: null },
    lastOpenedAt: { type: Date, default: null },
    clickedAt: { type: Date, default: null },
    clickCount: { type: Number, default: 0 },
    firstClickedAt: { type: Date, default: null },
    lastClickedAt: { type: Date, default: null },
    leadCreated: { type: Boolean, default: false },
    leadId: { type: String, default: '' },
  },
  { timestamps: true }
);

emailLogSchema.index({ campaignId: 1, recipientEmail: 1, sentAt: -1 });

module.exports = mongoose.model('EmailLog', emailLogSchema);
