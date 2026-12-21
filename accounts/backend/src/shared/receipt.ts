import { z } from 'zod'
import { CompanyIdSchema, IsoDateSchema } from './accounting.js'

/** Sale invoices carry no due date of their own: due = invoiceDate + this many days. */
export const SALE_INVOICE_DUE_DAYS = 30

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const saleDueDate = (invoiceDate: string) => addDays(invoiceDate, SALE_INVOICE_DUE_DAYS)

export const CreateReceiptSchema = z.object({
  companyId: CompanyIdSchema,
  number: z.string().min(1).max(100),
  receiptDate: IsoDateSchema,
  payer: z.string().min(1).max(200),
  bankLedgerId: z.string().uuid(),
  categoryLedgerId: z.string().uuid().optional(),
  linkedSalesInvoiceId: z.string().uuid().optional(),
  mode: z.string().max(50).default(''),
  reference: z.string().max(200).default(''),
  amount: z.number().positive(),
  narration: z.string().max(2000).default(''),
}).refine((v) => Boolean(v.categoryLedgerId) || Boolean(v.linkedSalesInvoiceId), {
  message: 'A receipt needs either a category ledger or a linked sale invoice',
  path: ['categoryLedgerId'],
})
export type CreateReceipt = z.infer<typeof CreateReceiptSchema>
