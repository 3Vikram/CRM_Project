import type { Buyer, Entity, InvoiceDraft, LineItem } from '@accounts-shared'
import { rowsFromWorkbook } from '@/accounts/lib/rowsFromWorkbook'
import { groupIdentical } from '@/accounts/lib/groupLines'
import { suggestTaxTypeFor } from '@/accounts/lib/tax-suggest'
import { emptyDraft } from '@/accounts/pages/sale-invoice/draft-context'

/** One invoice-to-be: the rows of one Excel file for one seller (a mixed-company file yields one plan per company). */
export type InvoicePlan = { id: string; fileName: string; seller: Entity; lines: LineItem[] }

export function pickSellerFromRows(rows: LineItem[], entities: Entity[]): Entity {
  const counts: Record<string, number> = {}
  for (const r of rows) if (r.company) counts[r.company] = (counts[r.company] ?? 0) + 1
  const majority = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0]
  if (majority === '3VIKRAM') return entities.find((e) => e.id === '3vikram')!
  if (majority === 'SYNOV') return entities.find((e) => e.id === 'synov')!
  return entities[0]
}

/** Parses every file in the browser. A bad file is reported and skipped; it never stops the rest. */
export async function plansFromFiles(files: File[], entities: Entity[]) {
  const plans: InvoicePlan[] = []
  const errors: { fileName: string; message: string }[] = []
  for (const file of files) {
    try {
      const byCompany = new Map<string, LineItem[]>()
      for (const row of await rowsFromWorkbook(await file.arrayBuffer())) byCompany.set(row.company ?? '', [...(byCompany.get(row.company ?? '') ?? []), row])
      for (const [company, rows] of byCompany) plans.push({ id: `${file.name}#${company}`, fileName: file.name, seller: pickSellerFromRows(rows, entities), lines: groupIdentical(rows) })
    } catch (e) {
      errors.push({ fileName: file.name, message: e instanceof Error ? e.message : 'Could not read this file' })
    }
  }
  return { plans, errors }
}

/** Same defaults the single-invoice page uses: seller footer/bank, tax type suggested from the two states. */
export function buildDraft(plan: InvoicePlan, buyer: Buyer, invoiceNo: string): InvoiceDraft {
  const { seller } = plan
  const party = { name: buyer.name, address: buyer.address, gstin: buyer.gstin, stateName: buyer.stateName, stateCode: buyer.stateCode }
  return {
    ...emptyDraft(seller),
    buyer: party,
    taxType: suggestTaxTypeFor(seller, party, true),
    invoiceNo,
    lines: plan.lines,
    footer: { remarks: '', declaration: seller.declaration, terms: seller.terms, bank: seller.bank },
  }
}
