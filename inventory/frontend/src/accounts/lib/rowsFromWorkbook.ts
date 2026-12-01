import ExcelJS from 'exceljs'
import type { LineItem } from '@accounts-shared'

export class WorkbookParseError extends Error {}

const DATE_DD_MM_YYYY = /(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/

/** Parse a numeric Excel serial date to an ISO `YYYY-MM-DD`. */
function excelDate(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value === 'number') {
    // Excel serial with the 1900 leap-year bug; 25569 == 1970-01-01
    const utcDays = Math.floor(value - 25569)
    const ms = utcDays * 86400000
    const d = new Date(ms)
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10)
  }
  const s = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const m = s.match(DATE_DD_MM_YYYY)
  if (m) {
    const day = m[1].padStart(2, '0')
    const mon = m[2].padStart(2, '0')
    let year = m[3]
    if (year.length === 2) year = '20' + year
    return `${year}-${mon}-${day}`
  }
  return undefined
}

function normHeader(s: unknown): string {
  return String(s ?? '').trim().toUpperCase()
}

function normKeyMatch(key: string, header: string): boolean {
  // SheetJS suffixes duplicate column names with `_1`, `_2`, … and the source
  // headers carry stray trailing spaces. Compare on a stripped/upper form.
  return normKey(key) === header.toUpperCase()
}

function normKey(key: string): string {
  return key.trim().toUpperCase().replace(/_+\d+$/, '').trim()
}

/**
 * The workbook reuses "SL. NO." for both the row index (col A) and the
 * laptop serial (col H); SheetJS suffixes the duplicate as "SL. NO._1".
 * The serial column is the occurrence whose value is alphanumeric.
 */
function pickSerial(row: Record<string, unknown>): unknown {
  const pair = Object.entries(row).filter(([k]) => normKeyMatch(k, 'SL. NO.'))
  if (pair.length === 0) return undefined
  if (pair.length === 1) return pair[0][1]
  // Prefer the value that looks like an alphanumeric serial over a row index.
  const alnum = pair.map(([, v]) => v).find((v) => /[A-Za-z]/.test(String(v)))
  return alnum ?? pair[1][1]
}

function get<T = unknown>(row: Record<string, unknown>, header: string): T {
  const found = Object.entries(row).find(([k]) => normKeyMatch(k, header))
  return (found ? found[1] : undefined) as T
}

/** Plain value of an exceljs cell (formula results, rich text and hyperlinks unwrapped, dates as ISO). */
function cellValue(v: unknown): unknown {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: unknown }
    if ('result' in o) return cellValue(o.result)
    if (o.richText) return o.richText.map((t) => t.text).join('')
    if ('text' in o) return cellValue(o.text)
  }
  return v
}

/**
 * Parser: workbook bytes -> candidate `LineItem[]`. No React, no DOM.
 * Reads `Sheet1` only, validates the header shape, and strips the
 * privacy-sensitive PERSON / COURIER / CONTACT NO columns (never carried).
 * Duplicate headers get a `_1`, `_2` suffix, as the row-index/serial "SL. NO." pair relies on.
 */
export async function rowsFromWorkbook(bytes: Uint8Array | ArrayBuffer): Promise<LineItem[]> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(bytes instanceof ArrayBuffer ? bytes : (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer))
  } catch {
    throw new WorkbookParseError('This file is not a readable .xlsx workbook.')
  }
  const sheet = wb.getWorksheet('Sheet1')
  if (!sheet) {
    throw new WorkbookParseError('Workbook is missing the expected "Sheet1" tab.')
  }
  const headerRow = sheet.getRow(1)
  const seen = new Map<string, number>()
  const headers: string[] = []
  for (let c = 1; c <= sheet.columnCount; c++) {
    const name = String(cellValue(headerRow.getCell(c).value)).trim()
    const n = seen.get(name) ?? 0
    seen.set(name, n + 1)
    headers.push(n ? `${name}_${n}` : name)
  }
  const rows: Record<string, unknown>[] = []
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r)
    if (!row.hasValues) continue
    rows.push(Object.fromEntries(headers.map((h, i) => [h, cellValue(row.getCell(i + 1).value)])))
  }

  if (rows.length === 0) {
    throw new WorkbookParseError('Sheet1 is empty.')
  }

  const required = [
    'DC.NO.', 'MAKE', 'MODEL', 'CONFIGURATION', 'PRICE', 'RETURNED', 'COMPANY',
  ]
  const presentHeaders = Object.keys(rows[0])
  const present = new Set(presentHeaders.map(normHeader))
  for (const h of required) {
    if (!present.has(h)) {
      throw new WorkbookParseError(
        `Sheet1 is missing the expected column "${h}". Parsed headers: ${presentHeaders.join(', ')}`,
      )
    }
  }

  const items: LineItem[] = []
  rows.forEach((row, idx) => {
    const slRaw = get(row, 'SL. NO.')
    const sl = Number(slRaw)
    const rowRef = Number.isFinite(sl) ? sl : idx + 1
    const make = String(get(row, 'MAKE') ?? '').trim()
    const model = String(get(row, 'MODEL') ?? '').trim()
    const serial = String(pickSerial(row) ?? '').trim()
    const configuration = String(get(row, 'CONFIGURATION') ?? '').trim()
    const priceRaw = get(row, 'PRICE')
    const price = Number(priceRaw ?? 0)
    const monthsRaw = get(row, 'MONTHS')
    const months =
      monthsRaw === '' || monthsRaw == null ? undefined : Number(monthsRaw)
    const returnedText = String(get(row, 'RETURNED') ?? '').trim()
    const isReturned = returnedText.length > 0
    const company = String(get(row, 'COMPANY') ?? '').trim().toUpperCase()

    if (!make && !model && !serial && !configuration) return

    const returnedDate = isReturned ? parseReturnedDate(returnedText) : undefined

    items.push({
      rowRef,
      make,
      model,
      serial,
      configuration,
      price: Number.isFinite(price) ? price : 0,
      quantity: 1,
      from: undefined,
      to: returnedDate,
      isReturned,
      amount: Number.isFinite(price) ? price : 0,
      months: Number.isFinite(months as number) ? (months as number) : undefined,
      company,
    })
  })

  return items
}

/** Extract a `dd-mm-yyyy` date from "RETURNED ON 22-05-2026". */
function parseReturnedDate(s: string): string | undefined {
  const m = s.match(DATE_DD_MM_YYYY)
  if (!m) return undefined
  const day = m[1].padStart(2, '0')
  const mon = m[2].padStart(2, '0')
  let year = m[3]
  if (year.length === 2) year = '20' + year
  return `${year}-${mon}-${day}`
}

export { excelDate }