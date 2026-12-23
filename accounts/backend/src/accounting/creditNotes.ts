import type { ClientSession } from 'mongoose'
import type { CreateCreditNote } from '../shared/index.js'
import type { Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { SalesInvoice } from '../models.js'
import { CreditNote, creditNoteMinorByInvoice } from './creditNoteModel.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'
import { fromMinor, toMinor } from './money.js'
import { findLedgerIdByName } from './purchaseInvoices.js'
import { receiptPaidMinorByInvoice } from './receipts.js'
import { audit, createAndPostVoucher, reverseVoucherIn } from './service.js'

type Session = ClientSession | undefined

const toDto = (c: any) => ({
  id: c._id, companyId: c.companyId, number: c.number, noteDate: c.noteDate, salesInvoiceId: c.salesInvoiceId, reason: c.reason,
  gstRate: c.gstRate, taxableAmount: fromMinor(c.taxableAmount), cgstAmount: fromMinor(c.cgstAmount), sgstAmount: fromMinor(c.sgstAmount),
  igstAmount: fromMinor(c.igstAmount), totalAmount: fromMinor(c.totalAmount),
  status: c.status, postedVoucherId: c.postedVoucherId ?? null, createdBy: c.createdBy, createdAt: c.createdAt,
})

export async function listCreditNotes(companyId: string) {
  return (await CreditNote.find({ companyId }).sort({ noteDate: -1, createdAt: -1 }).lean()).map(toDto)
}

export async function getCreditNote(companyId: string, id: string, session?: Session) {
  const note = await CreditNote.findOne({ _id: id, companyId }).session(session ?? null).lean()
  if (!note) throw new NotFoundError('Credit note not found')
  return toDto(note)
}

/** Taxable value + GST at the original invoice's rate, split the way that invoice was (per-leg rates are stored on `computed`). Tax rounds to whole paise. */
function amountsFor(invoice: any, taxable: number) {
  const tax = (leg?: { rate: number }) => (leg ? Math.round((taxable * leg.rate) / 100 / 100) * 100 : 0)
  const c = invoice.computed ?? {}
  const cgstAmount = tax(c.cgst), sgstAmount = tax(c.sgst), igstAmount = tax(c.igst)
  return {
    taxableAmount: taxable, cgstAmount, sgstAmount, igstAmount, totalAmount: taxable + cgstAmount + sgstAmount + igstAmount,
    gstRate: (c.cgst?.rate ?? 0) + (c.sgst?.rate ?? 0) + (c.igst?.rate ?? 0),
  }
}

/** The invoice must be the company's, issued, and have room for the note on top of posted receipts and other posted credit notes. */
async function loadAndCheck(s: ClientSession, companyId: string, invoiceId: string, taxable: number) {
  const invoice = await SalesInvoice.findOne({ _id: invoiceId, companyId }, 'status grandTotal computed').session(s).lean()
  if (!invoice) throw new AccountingError('Sale invoice not found for this company', 422, 'INVALID_LINK')
  if (invoice.status !== 'issued') throw new AccountingError('Sale invoice is cancelled', 422, 'INVALID_LINK')
  const amounts = amountsFor(invoice, taxable)
  const paid = (await receiptPaidMinorByInvoice(companyId, [invoiceId], s)).get(invoiceId) ?? 0
  const credited = (await creditNoteMinorByInvoice(companyId, [invoiceId], s)).get(invoiceId) ?? 0
  const outstanding = invoice.grandTotal - paid - credited
  if (amounts.totalAmount > outstanding) throw new AccountingError(`Credit note of ${fromMinor(amounts.totalAmount)} exceeds the invoice outstanding amount of ${fromMinor(Math.max(outstanding, 0))}`, 422, 'OVER_CREDIT')
  return amounts
}

async function assertNumberFree(s: ClientSession, companyId: string, number: string, excludeId?: string) {
  if (await CreditNote.exists({ companyId, isLive: true, numberLower: number.toLowerCase(), ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(s)) {
    throw new ConflictError('An active credit note with this number already exists')
  }
}

const fields = (input: CreateCreditNote, amounts: ReturnType<typeof amountsFor>) => ({
  number: input.number, numberLower: input.number.toLowerCase(), noteDate: input.noteDate, salesInvoiceId: input.salesInvoiceId, reason: input.reason, ...amounts,
})

export async function createCreditNote(input: CreateCreditNote, actor: Actor) {
  return withTransaction(async (s) => {
    await assertNumberFree(s, input.companyId, input.number)
    const amounts = await loadAndCheck(s, input.companyId, input.salesInvoiceId, toMinor(input.taxableAmount))
    const [created] = await CreditNote.create([{ companyId: input.companyId, createdBy: actor.id, ...fields(input, amounts) }], { session: s })
    await audit(s, input.companyId, actor.id, 'credit_note.created', created._id, { number: input.number }, 'credit_note')
    return getCreditNote(input.companyId, created._id, s)
  })
}

export async function updateCreditNote(companyId: string, id: string, input: CreateCreditNote, actor: Actor) {
  return withTransaction(async (s) => {
    if (!(await CreditNote.exists({ _id: id, companyId }).session(s))) throw new NotFoundError('Credit note not found')
    await assertNumberFree(s, companyId, input.number, id)
    const amounts = await loadAndCheck(s, companyId, input.salesInvoiceId, toMinor(input.taxableAmount))
    const updated = await CreditNote.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: fields(input, amounts) }, { session: s })
    if (!updated) throw new ConflictError('Only draft credit notes can be edited')
    await audit(s, companyId, actor.id, 'credit_note.updated', id, {}, 'credit_note')
    return getCreditNote(companyId, id, s)
  })
}

export async function postCreditNote(companyId: string, id: string, actor: Actor) {
  return withTransaction(async (s) => {
    const note = await CreditNote.findOne({ _id: id, companyId }).session(s).lean()
    if (!note) throw new NotFoundError('Credit note not found')
    if (note.status !== 'draft') throw new ConflictError('Only draft credit notes can be posted')
    // recomputed at post time: the invoice may have received receipts since the draft was saved
    const a = await loadAndCheck(s, companyId, note.salesInvoiceId, note.taxableAmount)
    const tax = a.cgstAmount + a.sgstAmount + a.igstAmount
    const lines: { ledgerId: string; side: 'debit' | 'credit'; amount: string; narration: string }[] = [
      { ledgerId: await findLedgerIdByName(s, companyId, 'Sales Income'), side: 'debit', amount: fromMinor(a.taxableAmount), narration: note.reason },
    ]
    if (tax > 0) lines.push({ ledgerId: await findLedgerIdByName(s, companyId, 'Output GST'), side: 'debit', amount: fromMinor(tax), narration: 'Output GST reversed' })
    lines.push({ ledgerId: await findLedgerIdByName(s, companyId, 'Accounts Receivable'), side: 'credit', amount: fromMinor(a.totalAmount), narration: `Credit note ${note.number}` })
    const voucher = await createAndPostVoucher(s, {
      companyId, voucherType: 'credit_note', voucherDate: note.noteDate, narration: `Credit note ${note.number}: ${note.reason}`,
      invoiceReference: note.number, idempotencyKey: `credit-note:${id}`, sourceType: 'credit_note', sourceId: id, lines,
    }, actor)
    const marked = await CreditNote.findOneAndUpdate({ _id: id, companyId, status: 'draft' }, { $set: { status: 'posted', postedVoucherId: voucher._id, ...a } }, { session: s })
    if (!marked) throw new ConflictError('Only draft credit notes can be posted')
    await audit(s, companyId, actor.id, 'credit_note.posted', id, { voucherId: voucher._id }, 'credit_note')
    return getCreditNote(companyId, id, s)
  })
}

export async function cancelCreditNote(companyId: string, id: string, actor: Actor, reason?: string) {
  return withTransaction(async (s) => {
    const note = await CreditNote.findOne({ _id: id, companyId }).session(s).lean()
    if (!note) throw new NotFoundError('Credit note not found')
    if (note.status === 'cancelled') return getCreditNote(companyId, id, s)
    if (note.status === 'posted') await reverseVoucherIn(s, companyId, note.postedVoucherId, note.noteDate, `reverse:credit-note:${id}`, reason ?? `Cancelling credit note ${note.number}`, actor)
    const cancelled = await CreditNote.findOneAndUpdate({ _id: id, companyId, status: note.status }, { $set: { status: 'cancelled', isLive: false } }, { session: s })
    if (!cancelled) throw new ConflictError('Credit note changed while cancelling; try again')
    await audit(s, companyId, actor.id, 'credit_note.cancelled', id, {}, 'credit_note')
    return getCreditNote(companyId, id, s)
  })
}
