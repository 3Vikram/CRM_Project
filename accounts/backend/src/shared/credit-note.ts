import { z } from 'zod'
import { CompanyIdSchema, IsoDateSchema } from './accounting.js'

/** The client supplies only the taxable value; GST follows the original invoice's rate and CGST/SGST vs IGST split. */
export const CreateCreditNoteSchema = z.object({
  companyId: CompanyIdSchema,
  number: z.string().min(1).max(100),
  noteDate: IsoDateSchema,
  salesInvoiceId: z.string().uuid(),
  reason: z.string().min(1).max(500),
  taxableAmount: z.number().positive(),
})
export type CreateCreditNote = z.infer<typeof CreateCreditNoteSchema>
