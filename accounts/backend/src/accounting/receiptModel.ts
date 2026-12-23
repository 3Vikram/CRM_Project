import { randomUUID } from 'node:crypto'
import mongoose, { Schema } from 'mongoose'

const str = (extra: object = {}) => ({ type: String, required: true, ...extra })

const receipt = new Schema({
  _id: { type: String, default: () => randomUUID() },
  companyId: str(), number: str(), numberLower: str(), receiptDate: str(), payer: str(),
  bankLedgerId: str(), categoryLedgerId: String, linkedSalesInvoiceId: String,
  mode: { type: String, default: '' }, reference: { type: String, default: '' },
  amount: { type: Number, required: true }, // minor units
  narration: { type: String, default: '' },
  clearance: { type: String, enum: ['Pending', 'Cleared'], default: 'Pending' },
  status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'draft' },
  isLive: { type: Boolean, default: true },
  postedVoucherId: String, createdBy: str(),
}, { timestamps: true })
receipt.index({ companyId: 1, numberLower: 1 }, { unique: true, partialFilterExpression: { isLive: true } })
receipt.index({ companyId: 1, linkedSalesInvoiceId: 1 })

export const Receipt: any = mongoose.models.Receipt ?? mongoose.model('Receipt', receipt)
