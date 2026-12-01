import type { ClientSession } from 'mongoose'
import { lineAmountCents, purchaseInvoiceTotals, type CreatePurchaseInvoice } from '../shared/index.js'
import type { Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { BankPayment, Ledger, PurchaseInvoice } from '../models.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'
import { audit, createAndPostVoucher, reverseVoucherIn } from './service.js'

type Session = ClientSession | undefined

/** Posted payments linked to each invoice, in minor units. */
async function paidMinorByInvoice(companyId: string, ids: string[], session?: Session) {
  const rows = await BankPayment.aggregate([
    { $match: { companyId, linkedPurchaseInvoiceId: { $in: ids }, status: 'posted' } },
    { $group: { _id: '$linkedPurchaseInvoiceId', paid: { $sum: '$amount' } } },
  ]).session(session ?? null)
  return new Map<string, number>(rows.map((r) => [r._id, r.paid]))
}

function toDto(inv: any, paidMinor: number) {
  const lines = inv.lines.map((l: any) => ({ id: String(l._id), description: l.description, quantity: l.quantity, rate: l.rate, gstRate: l.gstRate, ledgerId: l.ledgerId }))
  const totals = purchaseInvoiceTotals(lines, inv.taxMode)
  const paidAmount = paidMinor / 10_000
  const outstanding = Math.max(0, totals.total - paidAmount)
  const paymentStatus = paidAmount <= 0 ? 'Unpaid' : paidAmount >= totals.total - 0.005 ? 'Paid' : 'Partially paid'
  return {
    id: inv._id, companyId: inv.companyId, number: inv.number, vendor: inv.vendor, vendorGstin: inv.vendorGstin ?? null,
    vendorInvoiceNumber: inv.vendorInvoiceNumber, invoiceDate: inv.invoiceDate, dueDate: inv.dueDate ?? null, taxMode: inv.taxMode,
    notes: inv.notes, status: inv.status, postedVoucherId: inv.postedVoucherId ?? null, createdBy: inv.createdBy, createdAt: inv.createdAt,
    lines, totals, paidAmount, outstanding, paymentStatus: inv.status === 'posted' ? paymentStatus : undefined,
  }
}

export async function listPurchaseInvoices(companyId: string, session?: Session) {
  const invoices = await PurchaseInvoice.find({ companyId }).sort({ invoiceDate: -1, createdAt: -1 }).session(session ?? null).lean()
  const paid = await paidMinorByInvoice(companyId, invoices.map((i: any) => i._id), session)
  return invoices.map((i: any) => toDto(i, paid.get(i._id) ?? 0))
}

export async function getPurchaseInvoice(companyId: string, id: string, session?: Session) {
  const invoice = await PurchaseInvoice.findOne({ _id: id, companyId }).session(session ?? null).lean()
  if (!invoice) throw new NotFoundError('Purchase invoice not found')
  return toDto(invoice, (await paidMinorByInvoice(companyId, [id], session)).get(id) ?? 0)
}

async function assertUniqueVendorRef(session: ClientSession, companyId: string, input: CreatePurchaseInvoice, excludeId?: string) {
  const numberLower = input.number.toLowerCase()
  const clash = await PurchaseInvoice.exists({
    companyId, isLive: true, ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    $or: [{ numberLower }, { vendorLower: input.vendor.toLowerCase(), vendorInvoiceNumberLower: input.vendorInvoiceNumber.toLowerCase() }],
  }).session(session)
  if (clash) throw new ConflictError('An active purchase invoice with this number, or this vendor and supplier invoice number, already exists')
}

const fields = (input: CreatePurchaseInvoice) => ({
  number: input.number, numberLower: input.number.toLowerCase(), vendor: input.vendor, vendorLower: input.vendor.toLowerCase(),
  vendorGstin: input.vendorGstin ?? null, vendorInvoiceNumber: input.vendorInvoiceNumber, vendorInvoiceNumberLower: input.vendorInvoiceNumber.toLowerCase(),
  invoiceDate: input.invoiceDate, dueDate: input.dueDate ?? null, taxMode: input.taxMode, notes: input.notes, lines: input.lines,
})

export async function createPurchaseInvoice(input: CreatePurchaseInvoice, actor: Actor) {
  return withTransaction(async (s) => {
    await assertUniqueVendorRef(s, input.companyId, input)
    const [created] = await PurchaseInvoice.create([{ companyId: input.companyId, createdBy: actor.id, ...fields(input) }], { session: s })
    await audit(s, input.companyId, actor.id, 'purchase_invoice.created', created._id, { number: input.number }, 'purchase_invoice')
    return getPurchaseInvoice(input.companyId, created._id, s)
  })
}

export async function updatePurchaseInvoice(companyId: string, id: string, input: CreatePurchaseInvoice, actor: Actor) {
  return withTransaction(async (s) => {
    if (!(await PurchaseInvoice.exists({ _id: id, companyId }).session(s))) throw new NotFoundError('Purchase invoice not found')
    await assertUniqueVendorRef(s, companyId, input, id)
    const updated = await PurchaseInvoice.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: fields(input) }, { session: s })
    if (!updated) throw new ConflictError('Only draft purchase invoices can be edited')
    await audit(s, companyId, actor.id, 'purchase_invoice.updated', id, {}, 'purchase_invoice')
    return getPurchaseInvoice(companyId, id, s)
  })
}

export async function findLedgerIdByName(session: ClientSession, companyId: string, name: string): Promise<string> {
  const ledger = await Ledger.findOne({ companyId, name, active: true }, '_id').session(session).lean()
  if (!ledger) throw new AccountingError(`Ledger "${name}" is not configured for this company`, 422, 'MISSING_LEDGER')
  return ledger._id as string
}

const money4 = (cents: number) => (cents / 100).toFixed(4)

export async function postPurchaseInvoice(companyId: string, id: string, actor: Actor) {
  return withTransaction(async (s) => {
    const invoice = await PurchaseInvoice.findOne({ _id: id, companyId }).session(s).lean()
    if (!invoice) throw new NotFoundError('Purchase invoice not found')
    if (invoice.status !== 'draft') throw new ConflictError('Only draft purchase invoices can be posted')
    if (!invoice.lines.length) throw new AccountingError('Add at least one line before posting', 422, 'EMPTY_INVOICE')
    const totals = purchaseInvoiceTotals(invoice.lines, invoice.taxMode)

    // Each line is posted at its own 2dp amount, so debits (lines + GST) always equal the payable credit.
    const lines: { ledgerId: string; side: 'debit' | 'credit'; amount: string; narration: string }[] =
      invoice.lines.map((l: any) => ({ ledgerId: l.ledgerId, side: 'debit', amount: money4(lineAmountCents(l)), narration: l.description }))
    if (totals.gst > 0) lines.push({ ledgerId: await findLedgerIdByName(s, companyId, 'Input GST'), side: 'debit', amount: totals.gst.toFixed(4), narration: 'Input GST' })
    lines.push({ ledgerId: await findLedgerIdByName(s, companyId, 'Accounts Payable'), side: 'credit', amount: totals.total.toFixed(4), narration: invoice.notes || invoice.vendorInvoiceNumber })

    const voucher = await createAndPostVoucher(s, {
      companyId, voucherType: 'purchase', voucherDate: invoice.invoiceDate,
      narration: invoice.notes || `Purchase invoice ${invoice.number} from ${invoice.vendor}`,
      externalReference: invoice.vendorInvoiceNumber, invoiceReference: invoice.number,
      idempotencyKey: `purchase-invoice:${id}`, sourceType: 'purchase_invoice', sourceId: id, lines,
    }, actor)

    const marked = await PurchaseInvoice.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: { status: 'posted', postedVoucherId: voucher._id } }, { session: s })
    if (!marked) throw new ConflictError('Only draft purchase invoices can be posted')
    await audit(s, companyId, actor.id, 'purchase_invoice.posted', id, { voucherId: voucher._id }, 'purchase_invoice')
    return getPurchaseInvoice(companyId, id, s)
  })
}

export async function cancelPurchaseInvoice(companyId: string, id: string, actor: Actor, reason?: string) {
  return withTransaction(async (s) => {
    const invoice = await PurchaseInvoice.findOne({ _id: id, companyId }).session(s).lean()
    if (!invoice) throw new NotFoundError('Purchase invoice not found')
    if (invoice.status === 'cancelled') return getPurchaseInvoice(companyId, id, s)
    if (invoice.status === 'posted') await reverseVoucherIn(s, companyId, invoice.postedVoucherId, invoice.invoiceDate, `reverse:purchase-invoice:${id}`, reason ?? `Cancelling purchase invoice ${invoice.number}`, actor)
    const cancelled = await PurchaseInvoice.findOneAndUpdate({ _id: id, companyId, status: invoice.status }, { $set: { status: 'cancelled', isLive: false } }, { session: s })
    if (!cancelled) throw new ConflictError('Purchase invoice changed while cancelling; try again')
    await audit(s, companyId, actor.id, 'purchase_invoice.cancelled', id, {}, 'purchase_invoice')
    return getPurchaseInvoice(companyId, id, s)
  })
}
