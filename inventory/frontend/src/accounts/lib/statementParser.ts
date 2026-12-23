import ExcelJS from 'exceljs'

export type StatementLine = { date: string; description: string; reference: string; debit: number; credit: number; balance?: number }
export type Cell = string | number | null | undefined
export type Grid = Cell[][]
export const COLUMN_KEYS = ['date', 'description', 'reference', 'debit', 'credit', 'balance'] as const
export type ColumnKey = (typeof COLUMN_KEYS)[number]
/** Column index per field, or -1 when the file has no such column. */
export type ColumnMapping = Record<ColumnKey, number>
export type Detected = { headerRow: number; mapping: ColumnMapping; ok: boolean }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function validIso(y: number, m: number, d: number): string | undefined {
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined
  return dt.toISOString().slice(0, 10)
}

/** dd/mm/yyyy, dd-mm-yy, dd-MMM-yyyy, dd MMM yy, ISO (with optional time) and Excel serial numbers -> YYYY-MM-DD. */
export function parseStatementDate(value: Cell): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value === 'number') {
    // Excel serial (25569 = 1970-01-01); anything outside ~1954..2119 is not a date
    return value > 20000 && value < 80000 ? new Date(Math.round((value - 25569) * 86400000)).toISOString().slice(0, 10) : undefined
  }
  const s = value.trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/.exec(s)
  if (m) return validIso(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})(?:\s|$)/.exec(s)
  if (m) return validIso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = /^(\d{1,2})[-/. ]([A-Za-z]{3})[a-z]*[-/. ,]*(\d{2}|\d{4})(?:\s|$)/.exec(s)
  const mon = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1
  if (m && mon >= 0) return validIso(m[3].length === 2 ? 2000 + +m[3] : +m[3], mon + 1, +m[1])
  return undefined
}

/** "1,23,456.70", "Rs. 500", "(250.00)", "1,000.00 Dr" -> number (Dr / parentheses / minus are negative); undefined if blank or not numeric. */
export function parseStatementAmount(value: Cell): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (value == null) return undefined
  let s = value.trim()
  if (!s) return undefined
  let neg = /^\(.*\)$/.test(s) || /\bdr\.?$/i.test(s) || s.startsWith('-')
  s = s.replace(/^(rs|inr)\.?/i, '').replace(/\b(cr|dr)\.?$/i, '').replace(/[^\d.]/g, '')
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return undefined
  const n = parseFloat(s)
  return neg ? -n : n
}

const norm = (c: Cell) => String(c ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
// Checked in this order, so "Closing Balance" is a balance and "Value Date" a date, not a description.
const ROLES: [ColumnKey, RegExp][] = [
  ['balance', /\bbalance\b/], ['date', /\bdate\b/], ['debit', /\b(withdrawals?|debits?|dr|paid out)\b/], ['credit', /\b(deposits?|credits?|cr|paid in)\b/],
  ['reference', /\b(chq|cheque|ref|reference|utr)\b/], ['description', /\b(narration|description|particulars|remarks|details)\b/],
]
// Among several date columns prefer the transaction date over the value date.
const dateRank = (h: string) => (/\b(txn|transaction|post|posting)\b/.test(h) ? 0 : /\bvalue\b/.test(h) ? 2 : 1)

function roleOf(cell: Cell): ColumnKey | undefined {
  const h = norm(cell)
  return h ? ROLES.find(([, re]) => re.test(h))?.[0] : undefined
}

function mappingForRow(row: Cell[]): ColumnMapping {
  const mapping: ColumnMapping = { date: -1, description: -1, reference: -1, debit: -1, credit: -1, balance: -1 }
  row.forEach((cell, i) => {
    const role = roleOf(cell)
    if (!role) return
    if (mapping[role] === -1 || (role === 'date' && dateRank(norm(cell)) < dateRank(norm(row[mapping.date])))) mapping[role] = i
  })
  return mapping
}

const usable = (m: ColumnMapping) => m.date >= 0 && (m.debit >= 0 || m.credit >= 0)

/** Finds the header row (banks put account details above it) and maps columns by common names. ok=false means the user must map columns. */
export function detectColumns(grid: Grid): Detected {
  for (let r = 0; r < Math.min(grid.length, 40); r++) {
    const mapping = mappingForRow(grid[r])
    if (usable(mapping)) return { headerRow: r, mapping, ok: true }
  }
  return { headerRow: 0, mapping: grid[0] ? mappingForRow(grid[0]) : mappingForRow([]), ok: false }
}

/** Rows below the header with a valid date and a non-zero debit or credit; closing balance = balance of the chronologically last row. */
export function extractLines(grid: Grid, headerRow: number, m: ColumnMapping): { lines: StatementLine[]; closingBalance?: number } {
  const at = (row: Cell[], i: number) => (i >= 0 ? row[i] : undefined)
  const lines: StatementLine[] = []
  for (const row of grid.slice(headerRow + 1)) {
    const date = parseStatementDate(at(row, m.date))
    if (!date) continue
    const debit = Math.abs(parseStatementAmount(at(row, m.debit)) ?? 0)
    const credit = Math.abs(parseStatementAmount(at(row, m.credit)) ?? 0)
    if (!debit && !credit) continue
    lines.push({ date, description: String(at(row, m.description) ?? '').trim(), reference: String(at(row, m.reference) ?? '').trim(), debit, credit, balance: parseStatementAmount(at(row, m.balance)) })
  }
  const withBalance = lines.filter((l) => l.balance !== undefined)
  // statements are usually oldest-first, but some exports are newest-first
  const last = withBalance.length > 1 && withBalance[0].date > withBalance[withBalance.length - 1].date ? withBalance[0] : withBalance[withBalance.length - 1]
  return { lines, closingBalance: last?.balance }
}

/** Minimal RFC 4180 CSV reader (quotes, escaped quotes, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const grid: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); grid.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); grid.push(row) }
  return grid.filter((r) => r.some((c) => c.trim()))
}

function plain(v: unknown): Cell {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: unknown }
    if ('result' in o) return plain(o.result)
    if (o.richText) return o.richText.map((t) => t.text).join('')
    if ('text' in o) return plain(o.text)
  }
  return v as Cell
}

/** A .csv or .xlsx file (first sheet) as a grid of cells. Runs entirely in the browser. */
export async function gridFromFile(file: File): Promise<Grid> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text())
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose a .csv or .xlsx bank statement.')
  const wb = new ExcelJS.Workbook()
  try { await wb.xlsx.load(await file.arrayBuffer()) } catch { throw new Error('This file is not a readable .xlsx workbook.') }
  const sheet = wb.worksheets[0]
  if (!sheet) throw new Error('The workbook has no sheets.')
  const grid: Grid = []
  sheet.eachRow({ includeEmpty: false }, (row) => grid.push(Array.from({ length: sheet.columnCount }, (_, i) => plain(row.getCell(i + 1).value))))
  return grid
}
