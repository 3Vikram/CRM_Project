import { randomUUID } from 'node:crypto'
import mongoose, { Schema } from 'mongoose'

// Ids are uuid strings (companies use their slug) so the API keeps the ids the Postgres version exposed.
const uuid = { type: String, default: () => randomUUID() }
const str = (extra: object = {}) => ({ type: String, required: true, ...extra })
const NATURES = ['asset', 'liability', 'equity', 'income', 'expense']
const ROLES = ['administrator', 'accountant', 'maker', 'approver', 'auditor', 'read_only_management', 'migration_operator']

const company = new Schema({
  _id: String,
  legalName: str(),
  gstin: String,
  pan: String,
  reportingCurrency: { type: String, default: 'INR' },
  booksBeginningDate: str(),
  requireMakerChecker: { type: Boolean, default: false },
  profile: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true })

const financialYear = new Schema({
  companyId: str(), name: str(), startsOn: str(), endsOn: str(), closedAt: { type: Date, default: null },
})
financialYear.index({ companyId: 1, name: 1 }, { unique: true })

const periodLock = new Schema({
  companyId: str(), lockedThrough: str(), reason: str(), lockedBy: str(),
  reopenedAt: { type: Date, default: null }, reopenedBy: String, reopenReason: String,
}, { timestamps: true })

const ledger = new Schema({
  _id: uuid,
  companyId: str(), code: str(), name: str(),
  nature: { type: String, enum: NATURES, required: true },
  currentClassification: { type: String, enum: ['current', 'non_current', 'not_applicable'], default: 'not_applicable' },
  currency: { type: String, default: 'INR' },
  openingBalanceEligible: { type: Boolean, default: false },
  billWise: { type: Boolean, default: false },
  scheduleIIIMap: String,
  active: { type: Boolean, default: true },
}, { timestamps: true })
ledger.index({ companyId: 1, code: 1 }, { unique: true })
ledger.index({ companyId: 1, name: 1 }, { unique: true })

// Amounts are integer minor units (x10^4) stored as Numbers, so $sum in reports is exact.
const voucherLine = new Schema({
  ledgerId: str(), debit: { type: Number, default: 0 }, credit: { type: Number, default: 0 },
  narration: { type: String, default: '' }, partyId: String, billReference: String, costCentreId: String,
})
const voucher = new Schema({
  _id: uuid,
  companyId: str(), financialYearId: str(), voucherType: str(), voucherNumber: str(), voucherDate: str(),
  status: { type: String, enum: ['draft', 'submitted', 'approved', 'posted', 'reversed'], default: 'draft' },
  narration: { type: String, default: '' },
  externalReference: String, invoiceReference: String,
  idempotencyKey: str(), sourceType: { type: String, default: 'manual' }, sourceId: String,
  createdBy: str(), submittedBy: String, approvedBy: String, postedBy: String, postedAt: Date,
  lines: { type: [voucherLine], default: [] },
}, { timestamps: true })
voucher.index({ companyId: 1, idempotencyKey: 1 }, { unique: true })
voucher.index({ companyId: 1, financialYearId: 1, voucherType: 1, voucherNumber: 1 }, { unique: true })
voucher.index({ companyId: 1, sourceId: 1 }, { unique: true, partialFilterExpression: { sourceType: 'reversal' } }) // one reversal per voucher
voucher.index({ companyId: 1, status: 1, voucherDate: 1 })

const counter = new Schema({ _id: String, seq: { type: Number, default: 0 } })

const auditEvent = new Schema({
  companyId: String, actorId: str(), action: str(), entityType: str(), entityId: str(), reason: String,
  metadata: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: { createdAt: true, updatedAt: false } })
// Insert-only: the old Postgres trigger raised on UPDATE/DELETE.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as const) {
  auditEvent.pre(op as 'updateOne', function () { throw new Error('Audit events are immutable') })
}

const user = new Schema({
  _id: uuid,
  email: str({ lowercase: true, trim: true, unique: true }), name: str(), passwordHash: str(),
  role: { type: String, enum: ROLES, required: true },
  active: { type: Boolean, default: true },
  lastLoginAt: Date,
}, { timestamps: true })

// `isLive` (= status is not 'cancelled') + a stored lowercase key replace Postgres' partial unique indexes on lower(number).
const live = { isLive: true }
const purchaseInvoice = new Schema({
  _id: uuid,
  companyId: str(), number: str(), numberLower: str(), vendor: str(), vendorLower: str(), vendorGstin: String,
  vendorInvoiceNumber: str(), vendorInvoiceNumberLower: str(),
  invoiceDate: str(), dueDate: String,
  taxMode: { type: String, enum: ['intra', 'inter', 'none'], required: true },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'draft' },
  isLive: { type: Boolean, default: true },
  postedVoucherId: String, createdBy: str(),
  lines: [new Schema({ description: str(), quantity: { type: Number, required: true }, rate: { type: Number, required: true }, gstRate: { type: Number, default: 0 }, ledgerId: str() })],
}, { timestamps: true })
purchaseInvoice.index({ companyId: 1, numberLower: 1 }, { unique: true, partialFilterExpression: live })
purchaseInvoice.index({ companyId: 1, vendorLower: 1, vendorInvoiceNumberLower: 1 }, { unique: true, partialFilterExpression: live })

const bankPayment = new Schema({
  _id: uuid,
  companyId: str(), number: str(), numberLower: str(), paymentDate: str(), payee: str(),
  bankLedgerId: str(), categoryLedgerId: String, linkedPurchaseInvoiceId: String,
  mode: { type: String, default: '' }, reference: { type: String, default: '' },
  amount: { type: Number, required: true }, // minor units
  narration: { type: String, default: '' },
  clearance: { type: String, enum: ['Pending', 'Cleared'], default: 'Pending' },
  status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'draft' },
  isLive: { type: Boolean, default: true },
  postedVoucherId: String, createdBy: str(),
}, { timestamps: true })
bankPayment.index({ companyId: 1, numberLower: 1 }, { unique: true, partialFilterExpression: live })
bankPayment.index({ companyId: 1, linkedPurchaseInvoiceId: 1 })

const salesInvoice = new Schema({
  _id: uuid,
  companyId: str(), invoiceNumber: str(), invoiceNumberLower: str(), invoiceDate: str(),
  buyerName: str(), buyerGstin: String,
  status: { type: String, enum: ['issued', 'cancelled'], default: 'issued' },
  isLive: { type: Boolean, default: true },
  draft: { type: Schema.Types.Mixed, required: true }, computed: { type: Schema.Types.Mixed, required: true },
  grandTotal: { type: Number, required: true }, // minor units
  postedVoucherId: String, createdBy: str(),
}, { timestamps: true })
salesInvoice.index({ companyId: 1, invoiceNumberLower: 1 }, { unique: true, partialFilterExpression: live })

const buyer = new Schema({
  _id: uuid, name: str(), nameLower: str(),
  address: { type: String, default: '' }, gstin: { type: String, default: '' },
  stateName: { type: String, default: '' }, stateCode: { type: String, default: '' },
  matchKeys: { type: [String], default: [] },
}, { timestamps: true })
buyer.index({ nameLower: 1 }, { unique: true })

const invoiceDraft = new Schema({ _id: String, draft: { type: Schema.Types.Mixed, required: true } }, { timestamps: { createdAt: false, updatedAt: true } })

// Loosely typed on purpose: documents are shaped by the schemas above and mapped to DTOs at the edges.
const model = (name: string, schema: Schema): any => mongoose.models[name] ?? mongoose.model(name, schema)

export const Company = model('Company', company)
export const FinancialYear = model('FinancialYear', financialYear)
export const PeriodLock = model('PeriodLock', periodLock)
export const Ledger = model('Ledger', ledger)
export const Voucher = model('Voucher', voucher)
export const Counter = model('Counter', counter)
export const AuditEvent = model('AuditEvent', auditEvent)
export const User = model('User', user)
export const PurchaseInvoice = model('PurchaseInvoice', purchaseInvoice)
export const BankPayment = model('BankPayment', bankPayment)
export const SalesInvoice = model('SalesInvoice', salesInvoice)
export const InvoiceDraft = model('InvoiceDraft', invoiceDraft)
export const Buyer = model('Buyer', buyer)

/** Creates every collection and index up front — a transaction can't create collections lazily on older servers. */
export async function initModels() {
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
}
