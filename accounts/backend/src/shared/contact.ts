import { z } from 'zod'

/** A party block (Buyer/Bill-to or Consignee/Ship-to). */
export const PartySchema = z.object({
  name: z.string(),
  address: z.string(),
  gstin: z.string(),
  stateName: z.string(),
  stateCode: z.string(),
})
export type Party = z.infer<typeof PartySchema>

/** Cleans a file name or match word for comparison: "Acme_Tech-Nov.xlsx" -> "ACME TECH NOV". */
export const normalizeMatchText = (s: string) => s.replace(/\.xlsx$/i, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()

/** A saved buyer. `matchKeys` are extra words that, found in an Excel file name, pick this buyer. */
export const BuyerInputSchema = PartySchema.extend({
  name: z.string().trim().min(1, 'Buyer name is required'),
  matchKeys: z.array(z.string()).default([]),
})
export const BuyerSchema = BuyerInputSchema.extend({ id: z.string() })
export type BuyerInput = z.infer<typeof BuyerInputSchema>
export type Buyer = z.infer<typeof BuyerSchema>
