import { describe, expect, it } from 'vitest'
import { filterInvoices, isOverdue, nextNumber, type InvoiceRow } from './receivables'

const inv = (o: Partial<InvoiceRow>): InvoiceRow => ({ invoiceNumber: 'A/1', buyerName: 'Acme', invoiceDate: '2025-11-10', dueDate: '2025-12-10', status: 'issued', paymentStatus: 'Unpaid', outstanding: '100.0000', ...o })

describe('nextNumber', () => {
  it('uses the max numeric suffix, not the list length', () => {
    expect(nextNumber('RC-', [])).toBe('RC-0001')
    expect(nextNumber('RC-', ['RC-0001', 'RC-0006'])).toBe('RC-0007')
    expect(nextNumber('RC-', ['rc-0009', 'BP-0100', 'RC-X', 'RC-12'])).toBe('RC-0013')
  })
})

describe('isOverdue', () => {
  it('needs issued, outstanding and past due', () => {
    expect(isOverdue(inv({}), '2025-12-11')).toBe(true)
    expect(isOverdue(inv({}), '2025-12-10')).toBe(false)
    expect(isOverdue(inv({ outstanding: '0.0000', paymentStatus: 'Paid' }), '2026-01-01')).toBe(false)
    expect(isOverdue(inv({ status: 'cancelled' }), '2026-01-01')).toBe(false)
  })
})

describe('filterInvoices', () => {
  const rows = [
    inv({ invoiceNumber: 'A/1' }),
    inv({ invoiceNumber: 'A/2', buyerName: 'Globex', invoiceDate: '2025-12-20', dueDate: '2026-01-19', paymentStatus: 'Partially paid' }),
    inv({ invoiceNumber: 'A/3', paymentStatus: 'Paid', outstanding: '0.0000' }),
    inv({ invoiceNumber: 'A/4', status: 'cancelled', paymentStatus: undefined, outstanding: '0.0000' }),
  ]
  const nums = (f: object) => filterInvoices(rows, f, '2025-12-31').map((r) => r.invoiceNumber)
  it('filters by search, dates, status and payment', () => {
    expect(nums({})).toEqual(['A/1', 'A/2', 'A/3', 'A/4'])
    expect(nums({ q: 'globex' })).toEqual(['A/2'])
    expect(nums({ q: 'a/3' })).toEqual(['A/3'])
    expect(nums({ from: '2025-12-01' })).toEqual(['A/2'])
    expect(nums({ to: '2025-11-30', status: 'cancelled' })).toEqual(['A/4'])
    expect(nums({ payment: 'unpaid' })).toEqual(['A/1'])
    expect(nums({ payment: 'partial' })).toEqual(['A/2'])
    expect(nums({ payment: 'open' })).toEqual(['A/1', 'A/2']) // unpaid + partially paid, not paid or cancelled
    expect(nums({ payment: 'paid' })).toEqual(['A/3'])
    expect(nums({ payment: 'overdue' })).toEqual(['A/1'])
  })
})
