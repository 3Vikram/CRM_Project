// Pure matching for the top-bar command palette. Callers pass already-loaded rows; nothing here fetches.

export type SearchItem = { key: string; label: string; sub?: string; href: string }
export type SearchGroup = { title: string; items: SearchItem[] }
export type SearchData = {
  pages?: { label: string; href: string }[]
  purchaseInvoices?: { id: string; number: string; vendor: string; vendorInvoiceNumber?: string }[]
  bankPayments?: { id: string; number: string; payee: string }[]
  vouchers?: { id: string; voucherNumber: string; narration?: string }[]
  saleInvoices?: { id: string; invoiceNumber: string; buyerName: string }[]
  buyers?: { id: string; name: string; gstin?: string | null }[]
}

const ROUTES = {
  pi: '/accounts/purchase-invoice', bp: '/accounts/bank-payments', jv: '/accounts/journal-register',
  si: '/accounts/sale-invoices', buyers: '/accounts/buyers',
}
const link = (path: string, q: string) => `${path}?q=${encodeURIComponent(q)}`

/** Every word of `q` must appear in one of the fields. Empty query matches nothing (pages are shown unfiltered by the caller). */
const hit = (words: string[], ...fields: (string | null | undefined)[]) => {
  const text = fields.filter(Boolean).join(' ').toLowerCase()
  return words.every((w) => text.includes(w))
}

export function searchAll(query: string, data: SearchData, limit = 5): SearchGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const groups: SearchGroup[] = [
    { title: 'Pages', items: (data.pages ?? []).filter((p) => hit(words, p.label)).map((p) => ({ key: p.href, label: p.label, href: p.href })) },
    { title: 'Purchase invoices', items: (data.purchaseInvoices ?? []).filter((x) => hit(words, x.number, x.vendor, x.vendorInvoiceNumber)).map((x) => ({ key: x.id, label: x.number, sub: x.vendor, href: link(ROUTES.pi, x.number) })) },
    { title: 'Bank payments', items: (data.bankPayments ?? []).filter((x) => hit(words, x.number, x.payee)).map((x) => ({ key: x.id, label: x.number, sub: x.payee, href: link(ROUTES.bp, x.number) })) },
    { title: 'Journal vouchers', items: (data.vouchers ?? []).filter((x) => hit(words, x.voucherNumber)).map((x) => ({ key: x.id, label: x.voucherNumber, sub: x.narration, href: link(ROUTES.jv, x.voucherNumber) })) },
    { title: 'Sale invoices', items: (data.saleInvoices ?? []).filter((x) => hit(words, x.invoiceNumber, x.buyerName)).map((x) => ({ key: x.id, label: x.invoiceNumber, sub: x.buyerName, href: link(ROUTES.si, x.invoiceNumber) })) },
    { title: 'Buyers', items: (data.buyers ?? []).filter((x) => hit(words, x.name, x.gstin)).map((x) => ({ key: x.id, label: x.name, sub: x.gstin ?? undefined, href: link(ROUTES.buyers, x.name) })) },
  ]
  return groups.map((g) => ({ ...g, items: g.items.slice(0, limit) })).filter((g) => g.items.length)
}
