import { describe, expect, it } from 'vitest'
import { addDays, filterRows, nextNumber } from './list-utils'

type R = { no: string; who: string; date: string; status: string }
const rows: R[] = [
  { no: 'PI-0001', who: 'Acme Traders', date: '2026-01-05', status: 'posted' },
  { no: 'PI-0002', who: 'Beta Corp', date: '2026-02-10', status: 'draft' },
  { no: 'PI-0003', who: 'Acme Metals', date: '2026-03-15', status: 'cancelled' },
]
const cfg = { search: (r: R) => `${r.no} ${r.who}`, date: (r: R) => r.date, facets: { status: (r: R) => r.status } }

describe('filterRows', () => {
  it('returns everything for empty filters', () => expect(filterRows(rows, { q: '', status: '' }, cfg)).toHaveLength(3))
  it('matches every word, case-insensitively', () => {
    expect(filterRows(rows, { q: 'acme' }, cfg).map((r) => r.no)).toEqual(['PI-0001', 'PI-0003'])
    expect(filterRows(rows, { q: 'ACME metals' }, cfg).map((r) => r.no)).toEqual(['PI-0003'])
  })
  it('applies an inclusive date range', () => {
    expect(filterRows(rows, { from: '2026-02-10', to: '2026-03-14' }, cfg).map((r) => r.no)).toEqual(['PI-0002'])
  })
  it('applies facets and combines with q', () => {
    expect(filterRows(rows, { status: 'posted' }, cfg)).toHaveLength(1)
    expect(filterRows(rows, { q: 'acme', status: 'cancelled' }, cfg).map((r) => r.no)).toEqual(['PI-0003'])
  })
  it('ignores unknown filter keys and dates when no date accessor', () => {
    expect(filterRows(rows, { nope: 'x', from: '2030-01-01' }, { search: cfg.search })).toHaveLength(3)
  })
})

describe('nextNumber', () => {
  it('starts at 0001', () => expect(nextNumber([], 'PI')).toBe('PI-0001'))
  it('uses the max suffix, not the count (gaps after cancellations)', () => {
    expect(nextNumber(['PI-0001', 'PI-0004'], 'PI')).toBe('PI-0005')
  })
  it('ignores other prefixes and malformed numbers', () => {
    expect(nextNumber(['BP-0009', 'PI-x', 'PI-0002-A', 'PI-0002'], 'PI')).toBe('PI-0003')
  })
  it('grows past 4 digits', () => expect(nextNumber(['PI-9999'], 'PI')).toBe('PI-10000'))
})

describe('addDays', () => {
  it('adds across months and years', () => {
    expect(addDays('2026-12-21', 30)).toBe('2027-01-20')
    expect(addDays('2026-01-31', 30)).toBe('2026-03-02')
  })
  it('rejects bad input', () => expect(addDays('', 30)).toBe(''))
})
