import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { rowsFromWorkbook, WorkbookParseError } from './rowsFromWorkbook'

// A synthetic workbook with the rental-ledger layout; no real customer data.
const HEADERS = ['SL. NO.', 'DC.NO.', 'MAKE', 'MODEL', 'SL. NO.', 'CONFIGURATION', 'PRICE', 'MONTHS', 'RETURNED', 'COMPANY', 'PERSON']
async function workbook(rows: unknown[][], sheetName = 'Sheet1') {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName)
  ws.addRow(HEADERS)
  rows.forEach((r) => ws.addRow(r))
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}
const ROWS = [
  [1, 'DC1', 'LENOVO', 'L14', 'PG0001', 'ULTRA 7/32GB/512GB', 4200, 1, '', 'SYNOV', 'Someone'],
  [2, 'DC1', 'DELL', '5450', 'JK0002', 'I5/16GB/512GB', 3650, 1, '', '3vikram', 'Someone Else'],
  [3, 'DC2', 'LENOVO', 'L14', 'PG0003', 'ULTRA 7/32GB/512GB', 4200, 1, 'RETURNED ON 22-05-2026', 'SYNOV', 'Someone'],
]

describe('rowsFromWorkbook', () => {
  it('parses make/model/serial/configuration/price into line items', async () => {
    const rows = await rowsFromWorkbook(await workbook(ROWS))
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ rowRef: 1, make: 'LENOVO', model: 'L14', serial: 'PG0001', price: 4200, quantity: 1 })
    expect(rows[0].configuration).toContain('ULTRA 7')
  })

  it('flags returned rows with their return date', async () => {
    const rows = await rowsFromWorkbook(await workbook(ROWS))
    expect(rows.filter((r) => r.isReturned)).toHaveLength(1)
    expect(rows[2].to).toBe('2026-05-22')
  })

  it('upper-cases the company and never carries the PERSON column', async () => {
    const rows = await rowsFromWorkbook(await workbook(ROWS))
    expect(rows.map((r) => r.company)).toEqual(['SYNOV', '3VIKRAM', 'SYNOV'])
    expect(JSON.stringify(rows)).not.toContain('Someone')
  })

  it('defaults each row amount to one month (price * 1)', async () => {
    for (const r of await rowsFromWorkbook(await workbook(ROWS))) expect(r.amount).toBe(r.price)
  })

  it('throws a clear error when Sheet1 is missing', async () => {
    await expect(rowsFromWorkbook(await workbook(ROWS, 'Other'))).rejects.toThrow(/Sheet1/)
  })

  it('throws WorkbookParseError for something that is not an xlsx', async () => {
    await expect(rowsFromWorkbook(new TextEncoder().encode('hello, not an xlsx'))).rejects.toBeInstanceOf(WorkbookParseError)
  })
})
