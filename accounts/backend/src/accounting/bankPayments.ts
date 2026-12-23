import type { ClientSession } from 'mongoose'
import type { CreateBankPayment } from '../shared/index.js'
import type { Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { BankPayment, PurchaseInvoice } from '../models.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'
import { fromMinor, toMinor } from './money.js'
import { findLedgerIdByName } from './purchaseInvoices.js'
import { audit, createAndPostVoucher, reverseVoucherIn } from './service.js'

type Session = ClientSession | undefined

const toDto = (p: any) => ({
  id: p._id, companyId: p.companyId, number: p.number, paymentDate: p.paymentDate, payee: p.payee,
  bankLedgerId: p.bankLedgerId, categoryLedgerId: p.categoryLedgerId ?? null, linkedPurchaseInvoiceId: p.linkedPurchaseInvoiceId ?? null,
  mode: p.mode, reference: p.reference, amount: fromMinor(p.amount), narration: p.narration,
  clearance: p.clearance, status: p.status, postedVoucherId: p.postedVoucherId ?? null, createdBy: p.createdBy, createdAt: p.createdAt,
})

export async function listBankPayments(companyId: string) {
  return (await BankPayment.find({ companyId }).sort({ paymentDate: -1, createdAt: -1 }).lean()).map(toDto)
}

export async function getBankPayment(companyId: string, id: string, session?: Session) {
  const payment = await BankPayment.findOne({ _id: id, companyId }).session(session ?? null).lean()
  if (!payment) throw new NotFoundError('Bank payment not found')
  return toDto(payment)
}

async function assertValid(session: ClientSession, companyId: string, input: CreateBankPayment, excludeId?: string) {
  if (await BankPayment.exists({ companyId, isLive: true, numberLower: input.number.toLowerCase(), ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(session)) {
    throw new ConflictError('An active bank payment with this number already exists')
  }
  if (input.linkedPurchaseInvoiceId && !(await PurchaseInvoice.exists({ _id: input.linkedPurchaseInvoiceId, companyId }).session(session))) {
    throw new AccountingError('Linked purchase invoice not found for this company', 422, 'INVALID_LINK')
  }
}

const fields = (input: CreateBankPayment) => ({
  number: input.number, numberLower: input.number.toLowerCase(), paymentDate: input.paymentDate, payee: input.payee,
  bankLedgerId: input.bankLedgerId, categoryLedgerId: input.categoryLedgerId ?? null, linkedPurchaseInvoiceId: input.linkedPurchaseInvoiceId ?? null,
  mode: input.mode, reference: input.reference, amount: toMinor(input.amount), narration: input.narration,
})

export async function createBankPayment(input: CreateBankPayment, actor: Actor) {
  return withTransaction(async (s) => {
    await assertValid(s, input.companyId, input)
    const [created] = await BankPayment.create([{ companyId: input.companyId, createdBy: actor.id, ...fields(input) }], { session: s })
    await audit(s, input.companyId, actor.id, 'bank_payment.created', created._id, { number: input.number }, 'bank_payment')
    return getBankPayment(input.companyId, created._id, s)
  })
}

export async function updateBankPayment(companyId: string, id: string, input: CreateBankPayment, actor: Actor) {
  return withTransaction(async (s) => {
    if (!(await BankPayment.exists({ _id: id, companyId }).session(s))) throw new NotFoundError('Bank payment not found')
    await assertValid(s, companyId, input, id)
    const updated = await BankPayment.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: fields(input)}, { session: s })
    if (!updated) throw new ConflictError('Only draft bank payments can be edited')
    await audit(s, companyId, actor.id, 'bank_payment.updated', id, {}, 'bank_payment')
    return getBankPayment(companyId, id, s)
  })
}

export async function postBankPayment(companyId: string, id: string, actor: Actor) {
  return withTransaction(async (s) => {
    const payment = await BankPayment.findOne({ _id: id, companyId }).session(s).lean()
    if (!payment) throw new NotFoundError('Bank payment not found')
    if (payment.status !== 'draft') throw new ConflictError('Only draft bank payments can be posted')

    const debitLedgerId = payment.linkedPurchaseInvoiceId ? await findLedgerIdByName(s, companyId, 'Accounts Payable') : payment.categoryLedgerId
    const amount = fromMinor(payment.amount)
    const voucher = await createAndPostVoucher(s, {
      companyId, voucherType: 'payment', voucherDate: payment.paymentDate,
      narration: payment.narration || `Payment to ${payment.payee}`,
      externalReference: payment.reference || undefined, invoiceReference: payment.number,
      idempotencyKey: `bank-payment:${id}`, sourceType: 'bank_payment', sourceId: id,
      lines: [
        { ledgerId: debitLedgerId, side: 'debit', amount, narration: payment.narration || payment.payee },
        { ledgerId: payment.bankLedgerId, side: 'credit', amount, narration: payment.narration || payment.payee },
      ],
    }, actor)

    const marked = await BankPayment.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: { status: 'posted', postedVoucherId: voucher._id } }, { session: s })
    if (!marked) throw new ConflictError('Only draft bank payments can be posted')
    await audit(s, companyId, actor.id, 'bank_payment.posted', id, { voucherId: voucher._id }, 'bank_payment')
    return getBankPayment(companyId, id, s)
  })
}

export async function cancelBankPayment(companyId: string, id: string, actor: Actor, reason?: string) {
  return withTransaction(async (s) => {
    const payment = await BankPayment.findOne({ _id: id, companyId }).session(s).lean()
    if (!payment) throw new NotFoundError('Bank payment not found')
    if (payment.status === 'cancelled') return getBankPayment(companyId, id, s)
    if (payment.status === 'posted') await reverseVoucherIn(s, companyId, payment.postedVoucherId, payment.paymentDate, `reverse:bank-payment:${id}`, reason ?? `Cancelling bank payment ${payment.number}`, actor)
    const cancelled = await BankPayment.findOneAndUpdate({ _id: id, companyId, status: payment.status }, { $set: { status: 'cancelled', isLive: false } }, { session: s })
    if (!cancelled) throw new ConflictError('Bank payment changed while cancelling; try again')
    await audit(s, companyId, actor.id, 'bank_payment.cancelled', id, {}, 'bank_payment')
    return getBankPayment(companyId, id, s)
  })
}

export async function setBankPaymentClearance(companyId: string, id: string, clearance: 'Pending' | 'Cleared', actor: Actor) {
  return withTransaction(async (s) => {
    const updated = await BankPayment.findOneAndUpdate({ _id: id, companyId }, { $set: { clearance } }, { session: s })
    if (!updated) throw new NotFoundError('Bank payment not found')
    await audit(s, companyId, actor.id, 'bank_payment.clearance_changed', id, { clearance }, 'bank_payment')
    return getBankPayment(companyId, id, s)
  })
}
