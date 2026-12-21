// Pure helpers for the Sale Invoices and Receipts pages (no React, no network).

export const PAYMENT_FILTERS = ['unpaid', 'partial', 'open', 'paid', 'overdue'] as const
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number]

export type InvoiceRow = {
  invoiceNumber: string; buyerName: string; invoiceDate: string; dueDate: string
  status: 'issued' | 'cancelled'; paymentStatus?: 'Unpaid' | 'Partially paid' | 'Paid'; outstanding: string
}
export type InvoiceFilters = { q?: string; from?: string; to?: string; status?: string; payment?: string }

/** Issued and still owing something: Unpaid or Partially paid. */
export const isOpen = (i: InvoiceRow) => i.status === 'issued' && (i.paymentStatus === 'Unpaid' || i.paymentStatus === 'Partially paid')

/** Issued, still owing, and past its due date as of `asOf` (ISO dates compare lexically). */
export const isOverdue = (i: InvoiceRow, asOf: string) => i.status === 'issued' && Number(i.outstanding) > 0 && i.dueDate < asOf

const PAYMENT_STATUS: Record<string, InvoiceRow['paymentStatus']> = { unpaid: 'Unpaid', partial: 'Partially paid', paid: 'Paid' }

export function filterInvoices<T extends InvoiceRow>(rows: T[], f: InvoiceFilters, asOf: string): T[] {
  const q = f.q?.trim().toLowerCase()
  return rows.filter((i) =>
    (!q || i.invoiceNumber.toLowerCase().includes(q) || i.buyerName.toLowerCase().includes(q)) &&
    (!f.from || i.invoiceDate >= f.from) && (!f.to || i.invoiceDate <= f.to) &&
    (!f.status || i.status === f.status) &&
    (!f.payment || (f.payment === 'overdue' ? isOverdue(i, asOf) : f.payment === 'open' ? isOpen(i) : i.status === 'issued' && i.paymentStatus === PAYMENT_STATUS[f.payment])))
}

/** `RC-0007` after the highest numeric suffix among numbers with this prefix (never the list length). */
export function nextNumber(prefix: string, existing: string[], width = 4): string {
  const max = existing.reduce((m, n) => {
    const hit = n.toUpperCase().startsWith(prefix.toUpperCase()) ? /^\d+$/.exec(n.slice(prefix.length)) : null
    return hit ? Math.max(m, Number(hit[0])) : m
  }, 0)
  return `${prefix}${String(max + 1).padStart(width, '0')}`
}
