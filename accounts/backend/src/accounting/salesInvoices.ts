import { randomUUID } from 'node:crypto'
import type { ClientSession } from 'mongoose'
import { saleDueDate, type InvoiceDraft } from '../shared/index.js'
import type { Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { InvoiceDraft as InvoiceDraftModel, SalesInvoice } from '../models.js'
import { computeInvoice, type ComputeError } from '../services/compute.js'
import { loadEntity } from '../services/entities.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'
import { fromMinor, toMinor } from './money.js'
import { findLedgerIdByName } from './purchaseInvoices.js'
import { audit, createAndPostVoucher, reverseVoucherIn } from './service.js'
import { Receipt } from './receiptModel.js'
import { receiptPaidMinorByInvoice } from './receipts.js'
import { CreditNote, creditNoteMinorByInvoice } from './creditNoteModel.js'

const toDto = (i: any, paidMinor = 0, creditedMinor = 0) => {
  const issued = i.status === 'issued'
  const paid = Math.min(paidMinor, i.grandTotal)
  const credited = Math.min(creditedMinor, i.grandTotal - paid)
  const settled = paid + credited
  return {
    id: i._id, companyId: i.companyId, invoiceNumber: i.invoiceNumber, invoiceDate: i.invoiceDate, dueDate: saleDueDate(i.invoiceDate),
    buyerName: i.buyerName, buyerGstin: i.buyerGstin ?? null, status: i.status, computed: i.computed,
    grandTotal: fromMinor(i.grandTotal), paidAmount: fromMinor(paid), creditedAmount: fromMinor(credited), outstanding: fromMinor(issued ? i.grandTotal - settled : 0),
    paymentStatus: issued ? (settled <= 0 ? 'Unpaid' : settled >= i.grandTotal ? 'Paid' : 'Partially paid') : undefined,
    postedVoucherId: i.postedVoucherId ?? null, createdBy: i.createdBy, createdAt: i.createdAt,
  }
}

export async function listSalesInvoices(companyId?: string) {
  const invoices = await SalesInvoice.find(companyId ? { companyId } : {}).sort({ invoiceDate: -1, createdAt: -1 }).lean()
  const ids = invoices.map((i: any) => i._id)
  const [paid, credited] = await Promise.all([receiptPaidMinorByInvoice(companyId, ids), creditNoteMinorByInvoice(companyId, ids)])
  return invoices.map((i: any) => toDto(i, paid.get(i._id), credited.get(i._id)))
}

export async function getSalesInvoice(companyId: string, id: string, session?: ClientSession) {
  const invoice = await SalesInvoice.findOne({ _id: id, companyId }).session(session ?? null).lean()
  if (!invoice) throw new NotFoundError('Sale invoice not found')
  return { ...toDto(invoice, (await receiptPaidMinorByInvoice(companyId, [id], session)).get(id), (await creditNoteMinorByInvoice(companyId, [id], session)).get(id)), draft: invoice.draft }
}

/** Recomputes the draft server-side (never trusts a client-computed total), then issues and posts it. */
export async function issueSalesInvoice(draft: InvoiceDraft, actor: Actor) {
  let computed
  try {
    computed = computeInvoice(draft, await loadEntity(draft.sellerId))
  } catch (err) {
    const e = err as ComputeError
    throw new AccountingError(e.message ?? 'Could not compute invoice', e.status ?? 400, 'COMPUTE_FAILED')
  }
  if (computed.mixedCompany) throw new AccountingError(computed.mixedCompanyWarning ?? 'Split mixed-company rows into separate invoices first', 422, 'MIXED_COMPANY')
  if (!draft.invoiceNo?.trim()) throw new AccountingError('Invoice number is required', 422, 'INVOICE_NUMBER_REQUIRED')
  if (!draft.buyer.name?.trim()) throw new AccountingError('Buyer name is required', 422, 'BUYER_NAME_REQUIRED')

  const companyId = computed.seller.id
  return withTransaction(async (s) => {
    if (await SalesInvoice.exists({ companyId, isLive: true, invoiceNumberLower: draft.invoiceNo.toLowerCase() }).session(s)) {
      throw new ConflictError('An active sale invoice with this number already exists')
    }
    const arId = await findLedgerIdByName(s, companyId, 'Accounts Receivable')
    const salesId = await findLedgerIdByName(s, companyId, 'Sales Income')

    const lines: { ledgerId: string; side: 'debit' | 'credit'; amount: string; narration?: string }[] = [
      { ledgerId: arId, side: 'debit', amount: computed.roundedGrandTotal.toFixed(4), narration: `Sale invoice ${draft.invoiceNo}` },
      { ledgerId: salesId, side: 'credit', amount: computed.taxableTotal.toFixed(4), narration: 'Taxable value' },
    ]
    if (computed.totalTax > 0) lines.push({ ledgerId: await findLedgerIdByName(s, companyId, 'Output GST'), side: 'credit', amount: computed.totalTax.toFixed(4), narration: 'Output GST' })
    const diff = computed.roundedGrandTotal - computed.grandTotal
    if (Math.abs(diff) > 0.0001) {
      const roundLedgerId = await findLedgerIdByName(s, companyId, diff < 0 ? 'Other Expenses' : 'Other Income')
      lines.push({ ledgerId: roundLedgerId, side: diff < 0 ? 'debit' : 'credit', amount: Math.abs(diff).toFixed(4), narration: 'Round off' })
    }

    // The row goes in first so its id can key the voucher: a cancelled invoice number can then be issued again
    // (a number-based key would hand back the old, reversed voucher), and posted vouchers can't be backfilled.
    const invoiceId = randomUUID()
    await SalesInvoice.create([{
      _id: invoiceId, companyId, invoiceNumber: draft.invoiceNo, invoiceNumberLower: draft.invoiceNo.toLowerCase(), invoiceDate: draft.invoiceDate,
      buyerName: draft.buyer.name, buyerGstin: draft.buyer.gstin || null, draft, computed, grandTotal: toMinor(computed.roundedGrandTotal), createdBy: actor.id,
    }], { session: s })

    const voucher = await createAndPostVoucher(s, {
      companyId, voucherType: 'sales', voucherDate: draft.invoiceDate, narration: `Sale invoice ${draft.invoiceNo} to ${draft.buyer.name}`,
      invoiceReference: draft.invoiceNo, idempotencyKey: `sales-invoice:${invoiceId}`,
      sourceType: 'sales_invoice', sourceId: invoiceId, lines,
    }, actor)

    await SalesInvoice.updateOne({ _id: invoiceId }, { $set: { postedVoucherId: voucher._id } }, { session: s })
    await audit(s, companyId, actor.id, 'sales_invoice.issued', invoiceId, { invoiceNumber: draft.invoiceNo }, 'sales_invoice')
    return getSalesInvoice(companyId, invoiceId, s)
  })
}

export async function cancelSalesInvoice(companyId: string, id: string, actor: Actor, reason?: string) {
  return withTransaction(async (s) => {
    const invoice = await SalesInvoice.findOne({ _id: id, companyId }).session(s).lean()
    if (!invoice) throw new NotFoundError('Sale invoice not found')
    if (invoice.status === 'cancelled') return getSalesInvoice(companyId, id, s)
    if (await Receipt.exists({ companyId, linkedSalesInvoiceId: id, status: 'posted' }).session(s)) throw new ConflictError('Cancel the receipts recorded against this invoice first')
    if (await CreditNote.exists({ companyId, salesInvoiceId: id, status: 'posted' }).session(s)) throw new ConflictError('Cancel the credit notes raised against this invoice first')
    await reverseVoucherIn(s, companyId, invoice.postedVoucherId, invoice.invoiceDate, `reverse:sales-invoice:${id}`, reason ?? `Cancelling sale invoice ${invoice.invoiceNumber}`, actor)
    const cancelled = await SalesInvoice.findOneAndUpdate({ _id: id, companyId, status: 'issued' }, { $set: { status: 'cancelled', isLive: false } }, { session: s })
    if (!cancelled) throw new ConflictError('Sale invoice changed while cancelling; try again')
    await audit(s, companyId, actor.id, 'sales_invoice.cancelled', id, {}, 'sales_invoice')
    return getSalesInvoice(companyId, id, s)
  })
}

// --- per-user working draft --------------------------------------------------

export const getInvoiceDraft = async (userId: string) => (await InvoiceDraftModel.findById(userId).lean())?.draft ?? null
export const saveInvoiceDraft = (userId: string, draft: unknown) => InvoiceDraftModel.updateOne({ _id: userId }, { $set: { draft } }, { upsert: true })
export const deleteInvoiceDraft = (userId: string) => InvoiceDraftModel.deleteOne({ _id: userId })
