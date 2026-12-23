import { AccountingError } from './errors.js'

export function toMinorUnits(value: string, scale = 4): bigint {
  if (!/^\d+(\.\d{1,4})?$/.test(value)) throw new AccountingError(`Invalid decimal amount: ${value}`)
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0'))
}

/** Boundary conversion: decimal string (or number) -> integer minor units (x10^4), stored as a Number so $sum stays exact. */
export const toMinor = (value: string | number): number => Number(toMinorUnits(typeof value === 'number' ? value.toFixed(4) : value))

/** Integer minor units -> "1180.0000"-style decimal string. */
export function fromMinor(minor: number): string {
  const abs = Math.abs(Math.round(minor))
  return `${minor < 0 ? '-' : ''}${Math.floor(abs / 10_000)}.${String(abs % 10_000).padStart(4, '0')}`
}

/** A voucher needs >= 2 lines, each with one positive side, and equal debit and credit totals. */
export function assertBalanced(lines: Array<{ side: 'debit' | 'credit'; amount: string }>) {
  if (lines.length < 2) throw new AccountingError('A voucher needs at least two lines', 422, 'UNBALANCED_VOUCHER')
  if (lines.some((line) => toMinorUnits(line.amount) <= 0n)) throw new AccountingError('Every line needs a positive amount', 422, 'UNBALANCED_VOUCHER')
  const debit = lines.filter((line) => line.side === 'debit').reduce((sum, line) => sum + toMinorUnits(line.amount), 0n)
  const credit = lines.filter((line) => line.side === 'credit').reduce((sum, line) => sum + toMinorUnits(line.amount), 0n)
  if (debit !== credit) throw new AccountingError('Total debits must equal total credits', 422, 'UNBALANCED_VOUCHER')
}
