import { describe, expect, it } from 'vitest'
import { detectColumns, extractLines, parseCsv, parseStatementAmount, parseStatementDate } from './statementParser'

describe('parseStatementDate', () => {
  it.each([
    ['05/12/2025', '2025-12-05'], ['5-12-25', '2025-12-05'], ['05-Dec-2025', '2025-12-05'], ['5 dec 25', '2025-12-05'],
    ['2025-12-05', '2025-12-05'], ['2025-12-05 10:30:00', '2025-12-05'], ['05.12.2025', '2025-12-05'], [45996, '2025-12-05'],
  ])('%s', (input, iso) => expect(parseStatementDate(input)).toBe(iso))
  it('rejects non-dates and impossible dates', () => {
    for (const bad of ['', 'Opening Balance', '31/02/2025', '13/13/2025', 5, undefined]) expect(parseStatementDate(bad as any)).toBeUndefined()
  })
})

describe('parseStatementAmount', () => {
  it.each([['1,23,456.70', 123456.7], ['Rs. 500', 500], ['(250.00)', -250], ['1,000.00 Dr', -1000], ['2,500.50 Cr', 2500.5], ['-75', -75], [12.5, 12.5]])('%s', (input, n) =>
    expect(parseStatementAmount(input as any)).toBe(n))
  it('treats blanks and text as no amount', () => {
    for (const bad of ['', '  ', 'n/a', undefined]) expect(parseStatementAmount(bad as any)).toBeUndefined()
  })
})

describe('detectColumns + extractLines', () => {
  it('HDFC-style: skips preamble, finds header, reads withdrawals/deposits and the closing balance', () => {
    const grid = parseCsv([
      'Account Statement,,,,,,', 'Account No: 1234,,,,,,',
      'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
      '05/12/25,UPI-LANDLORD-RENT,UTR1,05/12/25,"1,500.00",,"98,500.00"',
      '06/12/25,NEFT-BUYER LTD,N123,06/12/25,,"2,000.00","100,500.00"',
      ',,,,,,', 'Statement Summary,,,,,,',
    ].join('\r\n'))
    const d = detectColumns(grid)
    expect(d).toMatchObject({ ok: true, headerRow: 2, mapping: { date: 0, description: 1, reference: 2, debit: 4, credit: 5, balance: 6 } })
    const { lines, closingBalance } = extractLines(grid, d.headerRow, d.mapping)
    expect(lines).toEqual([
      { date: '2025-12-05', description: 'UPI-LANDLORD-RENT', reference: 'UTR1', debit: 1500, credit: 0, balance: 98500 },
      { date: '2025-12-06', description: 'NEFT-BUYER LTD', reference: 'N123', debit: 0, credit: 2000, balance: 100500 },
    ])
    expect(closingBalance).toBe(100500)
  })

  it('ICICI/SBI-style names (Txn Date, Particulars, Debit/Credit) with dd-MMM-yyyy and Excel serial dates', () => {
    const grid = [
      ['Txn Date', 'Value Date', 'Particulars', 'Cheque No', 'Debit', 'Credit', 'Balance'],
      ['05-Dec-2025', '06-Dec-2025', 'ATM', '', 200, '', '800.00 Cr'],
      [45997, 45997, 'SALARY', '9', '', '1,000', '1,800.00 Cr'],
    ]
    const d = detectColumns(grid)
    expect(d.mapping).toMatchObject({ date: 0, description: 2, reference: 3, debit: 4, credit: 5, balance: 6 })
    const { lines, closingBalance } = extractLines(grid, d.headerRow, d.mapping)
    expect(lines.map((l) => [l.date, l.debit, l.credit])).toEqual([['2025-12-05', 200, 0], ['2025-12-06', 0, 1000]])
    expect(closingBalance).toBe(1800)
  })

  it('Dr/Cr short headers; newest-first export takes the newest balance as closing', () => {
    const grid = [['Date', 'Description', 'Ref No', 'Dr', 'Cr', 'Balance'], ['2025-12-06', 'B', '', '', '10', '110'], ['2025-12-05', 'A', '', '5', '', '100']]
    const d = detectColumns(grid)
    expect(d.ok).toBe(true)
    expect(extractLines(grid, d.headerRow, d.mapping).closingBalance).toBe(110)
  })

  it('reports ok=false when no usable header exists so the user can map columns', () => {
    const grid = [['A', 'B', 'C'], ['05/12/2025', 'x', '10']]
    const d = detectColumns(grid)
    expect(d.ok).toBe(false)
    const { lines } = extractLines(grid, 0, { date: 0, description: 1, reference: -1, debit: 2, credit: -1, balance: -1 })
    expect(lines).toEqual([{ date: '2025-12-05', description: 'x', reference: '', debit: 10, credit: 0, balance: undefined }])
  })
})

describe('parseCsv', () => {
  it('handles quotes, embedded commas/newlines and BOM', () => {
    expect(parseCsv('﻿a,"b,1","c ""q""\nx"\n1,2,3\n')).toEqual([['a', 'b,1', 'c "q"\nx'], ['1', '2', '3']])
  })
})
