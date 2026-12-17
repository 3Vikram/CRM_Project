import mongoose from 'mongoose';

const ReturnedChallanItemSchema = new mongoose.Schema(
  {
    productId: { type: String, default: '' },
    productName: { type: String, required: true, trim: true },
    productModel: { type: String, default: '', trim: true },
    description: { type: String, default: '' },
    hsnSac: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 0.01 },
    uom: { type: String, default: '' },
    serialNumber: { type: String, default: '' },
    condition: { type: String, default: '', trim: true },
    assetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset', default: null },
    deliveryChallanId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryChallan', default: null },
    unitPrice: { type: Number, default: 0, min: 0 },
    taxLabel: { type: String, default: '' },
    taxRate: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const ReturnedChallanSchema = new mongoose.Schema(
  {
    rcNumber: { type: String, required: true, unique: true, trim: true },
    createdBy: { type: String, default: 'System', trim: true },
    createdById: { type: String, default: '', trim: true, index: true },
    customerName: { type: String, required: true, trim: true },
    customerId: { type: String, default: '', trim: true, index: true },
    contactPerson: { type: String, default: '', trim: true },
    rcDate: { type: Date, required: true },
    collectingPerson: { type: String, required: true, enum: ['Person', 'Courier'] },
    collectingName: { type: String, required: true, trim: true },
    termsOfDelivery: { type: String, default: '' },
    purpose: { type: String, default: '' },
    remarks: { type: String, default: '' },
    status: { type: String, enum: ['Open', 'Close'], default: 'Open' },
    returnProcessingStarted: { type: Boolean, default: false },
    returnProcessed: { type: Boolean, default: false },
    returnError: { type: String, default: '' },
    items: {
      type: [ReturnedChallanItemSchema],
      default: [],
      validate: {
        validator(value) {
          return Array.isArray(value) && value.length > 0;
        },
        message: 'At least one product is required',
      },
    },
  },
  { timestamps: true }
);

export const ReturnedChallan = mongoose.model('ReturnedChallan', ReturnedChallanSchema);
