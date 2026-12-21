import { describe, expect, it } from 'vitest'
import { matchStatement, type BookItem } from './bankMatcher'
import type { StatementLine } from './statementParser'

const line = (o: Partial<StatementLine>): StatementLine => ({ date: '2025-12-05', description: '', reference: '', debit: 0, credit: 0, ...o })
const item = (id: string, o: Partial<BookItem> = {}): BookItem => ({ type: 'bank_payment', id, number: id, date: '2025-12-05', party: 'Landlord', reference: '', amount: '500.0000', direction: 'out', clearance: 'Pending', ...o })
const pairs = (r: ReturnType<typeof matchStatement>) => r.map((m) => [m.line, m.item])

describe('matchStatement', () => {
  it('matches on exact amount plus direction, and never on amount alone', () => {
    expect(pairs(matchStatement([line({ debit: 500 })], [item('a', { date: '2025-11-01', party: 'Zed' })]))).toEqual([]) // nothing but the amount
    expect(pairs(matchStatement([line({ debit: 500 })], [item('a')]))).toEqual([[0, 'bank_payment:a']])
    expect(matchStatement([line({ debit: 500.01 })], [item('a')])).toEqual([])
    expect(matchStatement([line({ credit: 500 })], [item('a')])).toEqual([]) // deposit vs payment
    expect(pairs(matchStatement([line({ credit: 500 })], [item('r', { type: 'receipt', direction: 'in' })]))).toEqual([[0, 'receipt:r']])
  })

  it('date window is +-3 days; payer name in narration counts', () => {
    expect(matchStatement([line({ debit: 500, date: '2025-12-08' })], [item('a', { party: 'X' })])).toHaveLength(1)
    expect(matchStatement([line({ debit: 500, date: '2025-12-09' })], [item('a', { party: 'X' })])).toHaveLength(0)
    expect(matchStatement([line({ debit: 500, date: '2025-12-20', description: 'UPI/LANDLORD/rent' })], [item('a')])).toHaveLength(1)
  })

  it('reference beats date: picks the item whose reference appears in the line', () => {
    const lines = [line({ debit: 500, description: 'NEFT UTR998877 rent', date: '2025-12-06' })]
    const items = [item('near', { date: '2025-12-06' }), item('ref', { date: '2025-12-01', reference: 'UTR998877' })]
    expect(pairs(matchStatement(lines, items))).toEqual([[0, 'bank_payment:ref']])
  })

  it('is one-to-one and leaves identical ties to the user', () => {
    expect(matchStatement([line({ debit: 500 })], [item('a'), item('b')])).toEqual([]) // ambiguous items
    expect(matchStatement([line({ debit: 500 }), line({ debit: 500 })], [item('a')])).toEqual([]) // ambiguous lines
    const refd = [line({ debit: 500, reference: 'AAA111' }), line({ debit: 500, reference: 'BBB222' })]
    expect(pairs(matchStatement(refd, [item('a', { reference: 'AAA111' }), item('b', { reference: 'BBB222' })]))).toEqual([[0, 'bank_payment:a'], [1, 'bank_payment:b']])
  })

  it('ignores items already cleared', () => {
    expect(matchStatement([line({ debit: 500 })], [item('a', { clearance: 'Cleared' })])).toEqual([])
  })
})
