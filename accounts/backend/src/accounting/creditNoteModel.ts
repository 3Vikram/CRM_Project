import { randomUUID } from 'node:crypto'
import type { ClientSession } from 'mongoose'
import mongoose, { Schema } from 'mongoose'

const str = (extra: object = {}) => ({ type: String, required: true, ...extra })
const minor = { type: Number, required: true } // integer minor units (x10^4)

const creditNote = new Schema({
  _id: { type: String, default: () => randomUUID() },
  companyId: str(), number: str(), numberLower: str(), noteDate: str(), salesInvoiceId: str(), reason: str(),
  taxableAmount: minor, cgstAmount: minor, sgstAmount: minor, igstAmount: minor, totalAmount: minor,
  gstRate: { type: Number, required: true }, // combined rate in percent, from the original invoice
  status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'draft' },
  isLive: { type: Boolean, default: true },
  postedVoucherId: String, createdBy: str(),
}, { timestamps: true })
creditNote.index({ companyId: 1, numberLower: 1 }, { unique: true, partialFilterExpression: { isLive: true } })
creditNote.index({ companyId: 1, salesInvoiceId: 1 })

export const CreditNote: any = mongoose.models.CreditNote ?? mongoose.model('CreditNote', creditNote)

/** Posted credit notes per sale invoice, in minor units. */
export async function creditNoteMinorByInvoice(companyId: string | undefined, ids: string[], session?: ClientSession) {
  const rows = await CreditNote.aggregate([
    { $match: { ...(companyId ? { companyId } : {}), salesInvoiceId: { $in: ids }, status: 'posted' } },
    { $group: { _id: '$salesInvoiceId', credited: { $sum: '$totalAmount' } } },
  ]).session(session ?? null)
  return new Map<string, number>(rows.map((r: any) => [r._id, r.credited]))
}
