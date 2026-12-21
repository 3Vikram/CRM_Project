import type { ClientSession } from 'mongoose'
import type { CreateReceipt } from '../shared/index.js'
import type { Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { SalesInvoice } from '../models.js'
import { Receipt } from './receiptModel.js'
import { creditNoteMinorByInvoice } from './creditNoteModel.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'
import { fromMinor, toMinor } from './money.js'
import { findLedgerIdByName } from './purchaseInvoices.js'
import { audit, createAndPostVoucher, reverseVoucherIn } from './service.js'

type Session = ClientSession | undefined

/** Posted receipts linked to each sale invoice, in minor units. */
export async function receiptPaidMinorByInvoice(companyId: string | undefined, ids: string[], session?: Session) {
  const rows = await Receipt.aggregate([
    { $match: { ...(companyId ? { companyId } : {}), linkedSalesInvoiceId: { $in: ids }, status: 'posted' } },
    { $group: { _id: '$linkedSalesInvoiceId', paid: { $sum: '$amount' } } },
  ]).session(session ?? null)
  return new Map<string, number>(rows.map((r) => [r._id, r.paid]))
}

const toDto = (r: any) => ({
  id: r._id, companyId: r.companyId, number: r.number, receiptDate: r.receiptDate, payer: r.payer,
  bankLedgerId: r.bankLedgerId, categoryLedgerId: r.categoryLedgerId ?? null, linkedSalesInvoiceId: r.linkedSalesInvoiceId ?? null,
  mode: r.mode, reference: r.reference, amount: fromMinor(r.amount), narration: r.narration,
  clearance: r.clearance, status: r.status, postedVoucherId: r.postedVoucherId ?? null, createdBy: r.createdBy, createdAt: r.createdAt,
})

export async function listReceipts(companyId: string) {
  return (await Receipt.find({ companyId }).sort({ receiptDate: -1, createdAt: -1 }).lean()).map(toDto)
}

export async function getReceipt(companyId: string, id: string, session?: Session) {
  const receipt = await Receipt.findOne({ _id: id, companyId }).session(session ?? null).lean()
  if (!receipt) throw new NotFoundError('Receipt not found')
  return toDto(receipt)
}

/** The linked invoice must belong to the company, be issued, and have room for `amountMinor` on top of the other posted receipts. */
async function assertInvoiceCapacity(session: ClientSession, companyId: string, invoiceId: string, amountMinor: number) {
  const invoice = await SalesInvoice.findOne({ _id: invoiceId, companyId }, 'status grandTotal').session(session).lean()
  if (!invoice) throw new AccountingError('Linked sale invoice not found for this company', 422, 'INVALID_LINK')
  if (invoice.status !== 'issued') throw new AccountingError('Linked sale invoice is cancelled', 422, 'INVALID_LINK')
  const paid = ((await receiptPaidMinorByInvoice(companyId, [invoiceId], session)).get(invoiceId) ?? 0) + ((await creditNoteMinorByInvoice(companyId, [invoiceId], session)).get(invoiceId) ?? 0)
  if (amountMinor > invoice.grandTotal - paid) throw new AccountingError(`Receipt exceeds the invoice outstanding amount of ${fromMinor(invoice.grandTotal - paid)}`, 422, 'OVER_PAYMENT')
}

async function assertValid(session: ClientSession, companyId: string, input: CreateReceipt, excludeId?: string) {
  if (await Receipt.exists({ companyId, isLive: true, numberLower: input.number.toLowerCase(), ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(session)) {
    throw new ConflictError('An active receipt with this number already exists')
  }
  if (input.linkedSalesInvoiceId) await assertInvoiceCapacity(session, companyId, input.linkedSalesInvoiceId, toMinor(input.amount))
}

const fields = (input: CreateReceipt) => ({
  number: input.number, numberLower: input.number.toLowerCase(), receiptDate: input.receiptDate, payer: input.payer,
  bankLedgerId: input.bankLedgerId, categoryLedgerId: input.categoryLedgerId ?? null, linkedSalesInvoiceId: input.linkedSalesInvoiceId ?? null,
  mode: input.mode, reference: input.reference, amount: toMinor(input.amount), narration: input.narration,
})

export async function createReceipt(input: CreateReceipt, actor: Actor) {
  return withTransaction(async (s) => {
    await assertValid(s, input.companyId, input)
    const [created] = await Receipt.create([{ companyId: input.companyId, createdBy: actor.id, ...fields(input) }], { session: s })
    await audit(s, input.companyId, actor.id, 'receipt.created', created._id, { number: input.number }, 'receipt')
    return getReceipt(input.companyId, created._id, s)
  })
}

export async function updateReceipt(companyId: string, id: string, input: CreateReceipt, actor: Actor) {
  return withTransaction(async (s) => {
    if (!(await Receipt.exists({ _id: id, companyId }).session(s))) throw new NotFoundError('Receipt not found')
    await assertValid(s, companyId, input, id)
    const updated = await Receipt.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: fields(input) }, { session: s })
    if (!updated) throw new ConflictError('Only draft receipts can be edited')
    await audit(s, companyId, actor.id, 'receipt.updated', id, {}, 'receipt')
    return getReceipt(companyId, id, s)
  })
}

export async function postReceipt(companyId: string, id: string, actor: Actor) {
  return withTransaction(async (s) => {
    const receipt = await Receipt.findOne({ _id: id, companyId }).session(s).lean()
    if (!receipt) throw new NotFoundError('Receipt not found')
    if (receipt.status !== 'draft') throw new ConflictError('Only draft receipts can be posted')
    if (receipt.linkedSalesInvoiceId) await assertInvoiceCapacity(s, companyId, receipt.linkedSalesInvoiceId, receipt.amount)

    const creditLedgerId = receipt.linkedSalesInvoiceId ? await findLedgerIdByName(s, companyId, 'Accounts Receivable') : receipt.categoryLedgerId
    const amount = fromMinor(receipt.amount)
    const voucher = await createAndPostVoucher(s, {
      companyId, voucherType: 'receipt', voucherDate: receipt.receiptDate,
      narration: receipt.narration || `Receipt from ${receipt.payer}`,
      externalReference: receipt.reference || undefined, invoiceReference: receipt.number,
      idempotencyKey: `receipt:${id}`, sourceType: 'receipt', sourceId: id,
      lines: [
        { ledgerId: receipt.bankLedgerId, side: 'debit', amount, narration: receipt.narration || receipt.payer },
        { ledgerId: creditLedgerId, side: 'credit', amount, narration: receipt.narration || receipt.payer },
      ],
    }, actor)

    const marked = await Receipt.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: { status: 'posted', postedVoucherId: voucher._id } }, { session: s })
    if (!marked) throw new ConflictError('Only draft receipts can be posted')
    await audit(s, companyId, actor.id, 'receipt.posted', id, { voucherId: voucher._id }, 'receipt')
    return getReceipt(companyId, id, s)
  })
}

export async function cancelReceipt(companyId: string, id: string, actor: Actor, reason?: string) {
  return withTransaction(async (s) => {
    const receipt = await Receipt.findOne({ _id: id, companyId }).session(s).lean()
    if (!receipt) throw new NotFoundError('Receipt not found')
    if (receipt.status === 'cancelled') return getReceipt(companyId, id, s)
    if (receipt.status === 'posted') await reverseVoucherIn(s, companyId, receipt.postedVoucherId, receipt.receiptDate, `reverse:receipt:${id}`, reason ?? `Cancelling receipt ${receipt.number}`, actor)
    const cancelled = await Receipt.findOneAndUpdate({ _id: id, companyId, status: receipt.status }, { $set: { status: 'cancelled', isLive: false } }, { session: s })
    if (!cancelled) throw new ConflictError('Receipt changed while cancelling; try again')
    await audit(s, companyId, actor.id, 'receipt.cancelled', id, {}, 'receipt')
    return getReceipt(companyId, id, s)
  })
}

export async function setReceiptClearance(companyId: string, id: string, clearance: 'Pending' | 'Cleared', actor: Actor) {
  return withTransaction(async (s) => {
    const updated = await Receipt.findOneAndUpdate({ _id: id, companyId }, { $set: { clearance } }, { session: s })
    if (!updated) throw new NotFoundError('Receipt not found')
    await audit(s, companyId, actor.id, 'receipt.clearance_changed', id, { clearance }, 'receipt')
    return getReceipt(companyId, id, s)
  })
}
