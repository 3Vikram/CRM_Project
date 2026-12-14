import mongoose from 'mongoose';

const AssetMovementSchema = new mongoose.Schema(
  {
    assetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Asset',
      required: true,
    },
    assetName: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ['INWARD', 'OUTWARD', 'RENT_OUT', 'RETURNED', 'SOLD', 'SOLD_OUT', 'DAMAGED', 'LOST', 'TRANSFER'],
      required: true,
    },
    customerName: {
      type: String,
      default: '',
    },
    outwardType: {
      type: String,
      enum: ['Rent', 'Sell'],
      default: 'Sell',
    },
    quantity: {
      type: Number,
      required: true,
    },
    serialNumber: {
      type: String,
      default: '',
    },
    productSerialNumber: {
      type: String,
      default: '',
    },
    productModel: {
      type: String,
      default: '',
    },
    vendorName: {
      type: String,
      default: '',
    },
    productName: {
      type: String,
      default: '',
    },
    productDescription: {
      type: String,
      default: '',
    },
    price: {
      type: Number,
      default: 0,
    },
    customerId: {
      type: String,
      default: '',
    },
    documentNumber: {
      type: String,
      default: '',
    },
    rentStartDate: {
      type: String,
      default: '',
    },
    rentEndDate: {
      type: String,
      default: '',
    },
    invoiceNumber: {
      type: String,
      default: '',
    },
    remarks: {
      type: String,
      default: '',
    },
    movementDate: {
      type: Date,
      default: Date.now,
    },
    description: {
      type: String,
      default: '',
    },
    performedBy: {
      type: String,
      default: 'Admin',
    },
    performedById: {
      type: String,
      default: '',
      index: true,
    },
    reference: {
      type: String,
      default: '',
    },
    deliveryChallanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DeliveryChallan',
      default: null,
    },
    dcNumber: {
      type: String,
      default: '',
      index: true,
    },
    opfNo: {
      type: String,
      default: '',
      index: true,
    },
    transactionType: {
      type: String,
      enum: ['', 'Rent', 'Sold'],
      default: '',
    },
    fromStatus: {
      type: String,
      default: '',
    },
    toStatus: {
      type: String,
      default: '',
    },
    returnChallanNumber: {
      type: String,
      default: '',
    },
    returnChallanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ReturnedChallan',
      default: null,
    },
    customerSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

AssetMovementSchema.index(
  { deliveryChallanId: 1, assetId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      deliveryChallanId: { $type: 'objectId' },
      returnChallanId: null,
    },
  }
);
AssetMovementSchema.index(
  { returnChallanId: 1, assetId: 1 },
  { unique: true, partialFilterExpression: { returnChallanId: { $type: 'objectId' } } }
);
AssetMovementSchema.index({ assetId: 1, movementDate: 1 });

export const AssetMovement = mongoose.model('AssetMovement', AssetMovementSchema);
