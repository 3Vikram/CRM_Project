// GST summary: pure aggregation (unit-tested) over already-loaded invoices. Everything is summed in integer paise, so the totals can't drift.
export type GstSale = { invoiceDate: string; computed: { taxableTotal?: number; cgst?: { amount: number }; sgst?: { amount: number }; igst?: { amount: number } } }
export type GstPurchase = { invoiceDate: string; totals: { taxable: number; cgst: number; sgst: number; igst: number } }
const KEYS = ['outwardTaxable', 'outputCgst', 'outputSgst', 'outputIgst', 'inwardTaxable', 'inputCgst', 'inputSgst', 'inputIgst'] as const
export type GstRow = { month: string } & Record<(typeof KEYS)[number] | 'outputTax' | 'inputTax' | 'netPayable', number>

const paise = (n?: number) => Math.round((n ?? 0) * 100)

/** Every YYYY-MM from `from` to `to` inclusive (string math, no Date timezone shifts). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++ } }
  return out
}

export function gstSummary(sales: GstSale[], purchases: GstPurchase[], from: string, to: string) {
  const acc = new Map<string, Record<(typeof KEYS)[number], number>>(monthsBetween(from.slice(0, 7), to.slice(0, 7)).map((m) => [m, Object.fromEntries(KEYS.map((k) => [k, 0])) as Record<(typeof KEYS)[number], number>]))
  const inRange = (d: string) => d >= from && d <= to
  for (const s of sales) {
    const r = inRange(s.invoiceDate) && acc.get(s.invoiceDate.slice(0, 7))
    if (!r) continue
    r.outwardTaxable += paise(s.computed.taxableTotal); r.outputCgst += paise(s.computed.cgst?.amount); r.outputSgst += paise(s.computed.sgst?.amount); r.outputIgst += paise(s.computed.igst?.amount)
  }
  for (const p of purchases) {
    const r = inRange(p.invoiceDate) && acc.get(p.invoiceDate.slice(0, 7))
    if (!r) continue
    r.inwardTaxable += paise(p.totals.taxable); r.inputCgst += paise(p.totals.cgst); r.inputSgst += paise(p.totals.sgst); r.inputIgst += paise(p.totals.igst)
  }
  const toRow = (month: string, r: Record<(typeof KEYS)[number], number>): GstRow => {
    const outputTax = r.outputCgst + r.outputSgst + r.outputIgst, inputTax = r.inputCgst + r.inputSgst + r.inputIgst
    return Object.fromEntries([['month', month], ...Object.entries({ ...r, outputTax, inputTax, netPayable: outputTax - inputTax }).map(([k, v]) => [k, v / 100])]) as GstRow
  }
  const rows = [...acc].map(([m, r]) => toRow(m, r))
  const sumAll = Object.fromEntries(KEYS.map((k) => [k, [...acc.values()].reduce((t, r) => t + r[k], 0)])) as Record<(typeof KEYS)[number], number>
  return { from, to, rows, totals: toRow('Total', sumAll) }
}
