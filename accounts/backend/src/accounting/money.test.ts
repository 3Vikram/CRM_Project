import { describe, expect, it } from 'vitest'
import { assertBalanced, fromMinor, toMinor, toMinorUnits } from './money.js'

describe('decimal accounting amounts', () => {
  it('converts decimal strings without floating-point arithmetic', () => expect(toMinorUnits('123.4567')).toBe(1234567n))
  it('stores minor units as a plain Number and formats them back', () => {
    expect(toMinor('1180')).toBe(11_800_000)
    expect(toMinor(0.1) + toMinor(0.2)).toBe(toMinor(0.3))
    expect(fromMinor(11_800_000)).toBe('1180.0000')
    expect(fromMinor(-5)).toBe('-0.0005')
  })
  it('accepts equal debit and credit totals', () => expect(() => assertBalanced([{ side: 'debit', amount: '0.10' }, { side: 'debit', amount: '0.20' }, { side: 'credit', amount: '0.30' }])).not.toThrow())
  it('rejects unbalanced lines', () => expect(() => assertBalanced([{ side: 'debit', amount: '10.00' }, { side: 'credit', amount: '9.99' }])).toThrow(/debits/))
  it('rejects a single line or a zero line', () => {
    expect(() => assertBalanced([{ side: 'debit', amount: '1' }])).toThrow(/two lines/)
    expect(() => assertBalanced([{ side: 'debit', amount: '0' }, { side: 'credit', amount: '0' }])).toThrow(/positive/)
  })
})
