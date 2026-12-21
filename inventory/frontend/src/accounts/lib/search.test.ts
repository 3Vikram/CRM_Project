import { describe, expect, it } from 'vitest'
import { searchAll } from './search'

const data = {
  pages: [{ label: 'Ledger', href: '/accounts/ledger' }, { label: 'Balance Sheet', href: '/accounts/balance-sheet' }],
  purchaseInvoices: [{ id: 'p1', number: 'PI-0004', vendor: 'Acme Traders', vendorInvoiceNumber: 'AT/77' }],
  bankPayments: [{ id: 'b1', number: 'BP-0002', payee: 'Acme Traders' }],
  vouchers: [{ id: 'v1', voucherNumber: 'JV-0009' }],
  saleInvoices: [{ id: 's1', invoiceNumber: 'INV-12', buyerName: 'Zed & Co' }],
  buyers: [{ id: 'y1', name: 'Zed & Co', gstin: '29ABCDE1234F1Z5' }],
}

describe('searchAll', () => {
  it('returns nothing for an empty query', () => expect(searchAll('  ', data)).toEqual([]))
  it('matches pages and documents across groups, with list links carrying ?q=', () => {
    const g = searchAll('acme', data)
    expect(g.map((x) => x.title)).toEqual(['Purchase invoices', 'Bank payments'])
    expect(g[0].items[0].href).toBe('/accounts/purchase-invoice?q=PI-0004')
    expect(g[1].items[0].href).toBe('/accounts/bank-payments?q=BP-0002')
  })
  it('matches vendor invoice number and routes sale invoices to the new list', () => {
    expect(searchAll('at/77', data)[0].items[0].label).toBe('PI-0004')
    expect(searchAll('inv-12', data)[0].items[0].href).toBe('/accounts/sale-invoices?q=INV-12')
  })
  it('matches pages and buyers by GSTIN, encoding the link', () => {
    expect(searchAll('balance', data)[0]).toMatchObject({ title: 'Pages' })
    expect(searchAll('29abcde', data)[0].items[0].href).toBe('/accounts/buyers?q=Zed%20%26%20Co')
  })
  it('limits items per group', () => {
    const many = { buyers: Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, name: `Buyer ${i}` })) }
    expect(searchAll('buyer', many, 3)[0].items).toHaveLength(3)
  })
})
