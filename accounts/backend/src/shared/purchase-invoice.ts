import { z } from 'zod'
import { CompanyIdSchema, IsoDateSchema } from './accounting.js'

export const TaxModeSchema = z.enum(['intra', 'inter', 'none'])
export type TaxMode = z.infer<typeof TaxModeSchema>

export const PurchaseInvoiceLineInputSchema = z.object({
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  rate: z.number().positive(),
  gstRate: z.number().min(0).max(100).default(0),
  ledgerId: z.string().uuid(),
})
export type PurchaseInvoiceLineInput = z.infer<typeof PurchaseInvoiceLineInputSchema>

export const CreatePurchaseInvoiceSchema = z.object({
  companyId: CompanyIdSchema,
  number: z.string().min(1).max(100),
  vendor: z.string().min(1).max(200),
  vendorGstin: z.string().max(20).optional(),
  vendorInvoiceNumber: z.string().min(1).max(100),
  invoiceDate: IsoDateSchema,
  dueDate: IsoDateSchema.optional(),
  taxMode: TaxModeSchema,
  notes: z.string().max(2000).default(''),
  lines: z.array(PurchaseInvoiceLineInputSchema).min(1),
})
export type CreatePurchaseInvoice = z.infer<typeof CreatePurchaseInvoiceSchema>

/** A line's taxable amount in whole paise — each line is rounded on its own so the posted voucher lines sum exactly to the totals. */
export const lineAmountCents = (line: Pick<PurchaseInvoiceLineInput, 'quantity' | 'rate'>): number =>
  Math.round((line.quantity || 0) * (line.rate || 0) * 100)

/**
 * Shared taxable/GST/total math for a purchase invoice, used by both the UI preview and the server posting
 * engine. Works in integer paise from per-line rounded amounts, so taxable + gst === total always holds.
 */
export function purchaseInvoiceTotals(lines: Pick<PurchaseInvoiceLineInput, 'quantity' | 'rate' | 'gstRate'>[], taxMode: TaxMode) {
  const taxableC = lines.reduce((sum, line) => sum + lineAmountCents(line), 0)
  const gstC = taxMode === 'none' ? 0 : Math.round(lines.reduce((sum, line) => sum + (lineAmountCents(line) * (line.gstRate || 0)) / 100, 0))
  const halfC = Math.round(gstC / 2)
  return {
    taxable: taxableC / 100,
    cgst: taxMode === 'intra' ? halfC / 100 : 0,
    sgst: taxMode === 'intra' ? halfC / 100 : 0,
    igst: taxMode === 'inter' ? gstC / 100 : 0,
    gst: gstC / 100,
    total: (taxableC + gstC) / 100,
  }
}

export const CreateBankPaymentSchema = z.object({
  companyId: CompanyIdSchema,
  number: z.string().min(1).max(100),
  paymentDate: IsoDateSchema,
  payee: z.string().min(1).max(200),
  bankLedgerId: z.string().uuid(),
  categoryLedgerId: z.string().uuid().optional(),
  linkedPurchaseInvoiceId: z.string().uuid().optional(),
  mode: z.string().max(50).default(''),
  reference: z.string().max(200).default(''),
  amount: z.number().positive(),
  narration: z.string().max(2000).default(''),
}).refine((v) => Boolean(v.categoryLedgerId) || Boolean(v.linkedPurchaseInvoiceId), {
  message: 'A bank payment needs either a category ledger or a linked purchase invoice',
  path: ['categoryLedgerId'],
})
export type CreateBankPayment = z.infer<typeof CreateBankPaymentSchema>
