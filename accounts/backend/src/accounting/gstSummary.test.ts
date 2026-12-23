import { describe, expect, it } from 'vitest'
import { gstSummary, monthsBetween } from './gstSummary.js'

const sale = (invoiceDate: string, taxable: number, cgst = 0, sgst = 0, igst = 0) => ({ invoiceDate, computed: { taxableTotal: taxable, ...(cgst ? { cgst: { amount: cgst } } : {}), ...(sgst ? { sgst: { amount: sgst } } : {}), ...(igst ? { igst: { amount: igst } } : {}) } })
const purchase = (invoiceDate: string, taxable: number, cgst = 0, sgst = 0, igst = 0) => ({ invoiceDate, totals: { taxable, cgst, sgst, igst } })

describe('gstSummary', () => {
  it('lists every month in range, including a year boundary', () => {
    expect(monthsBetween('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
  })

  it('buckets by month, splits intra/inter tax and nets output against input', () => {
    const r = gstSummary(
      [sale('2025-04-10', 1000, 90, 90), sale('2025-04-20', 500, 0, 0, 90), sale('2025-06-01', 200, 18, 18)],
      [purchase('2025-04-05', 300, 27, 27), purchase('2025-05-05', 100, 0, 0, 18)],
      '2025-04-01', '2025-06-30',
    )
    expect(r.rows.map((x) => x.month)).toEqual(['2025-04', '2025-05', '2025-06'])
    expect(r.rows[0]).toMatchObject({ outwardTaxable: 1500, outputCgst: 90, outputSgst: 90, outputIgst: 90, outputTax: 270, inwardTaxable: 300, inputTax: 54, netPayable: 216 })
    expect(r.rows[1]).toMatchObject({ outwardTaxable: 0, inputIgst: 18, netPayable: -18 })
    expect(r.totals).toMatchObject({ month: 'Total', outwardTaxable: 1700, outputTax: 306, inwardTaxable: 400, inputTax: 72, netPayable: 234 })
  })

  it('ignores documents dated outside the range and sums in paise without float drift', () => {
    const r = gstSummary([sale('2025-03-31', 999, 1, 1), sale('2025-04-01', 0.1, 0.01, 0.01), sale('2025-04-02', 0.2, 0.02, 0.02)], [purchase('2025-05-01', 5)], '2025-04-01', '2025-04-30')
    expect(r.rows).toHaveLength(1)
    expect(r.totals).toMatchObject({ outwardTaxable: 0.3, outputTax: 0.06, inwardTaxable: 0 })
  })
})
