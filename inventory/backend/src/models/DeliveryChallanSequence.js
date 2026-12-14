import mongoose from 'mongoose';

const DeliveryChallanSequenceSchema = new mongoose.Schema(
  {
    _id: String,
    value: {
      type: Number,
      default: 0,
    },
  },
  { versionKey: false }
);

export const DeliveryChallanSequence = mongoose.model(
  'DeliveryChallanSequence',
  DeliveryChallanSequenceSchema
);
