import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { authHeader, closeTestDb, ledgerIds, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('GET /reports/dashboard', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const base = `/api/accounts/companies/${COMPANY}`
  const admin = authHeader('administrator')
  let ids: Record<string, string> = {}

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(async () => { await resetBusinessData(); ids = await ledgerIds(COMPANY) })

  const post = (path: string) => request(app).post(`${base}${path}`).set('Authorization', admin)
  const dashboard = async (asOf = '2025-12-31') => (await request(app).get(`${base}/reports/dashboard?asOf=${asOf}`).set('Authorization', admin).expect(200)).body

  it('counts every cash/bank ledger, not just "Main Bank"', async () => {
    const { Ledger } = await import('../models.js')
    await Ledger.deleteMany({ companyId: COMPANY, name: 'Second Bank' })
    const [second] = await Ledger.create([{ companyId: COMPANY, code: '1990', name: 'Second Bank', nature: 'asset', currentClassification: 'current', scheduleIIIMap: 'Cash and cash equivalents' }])
    await post('/vouchers').send({ voucherType: 'journal', voucherDate: '2025-06-01', narration: 'fund second bank', idempotencyKey: 'fund-second-bank', sourceType: 'manual', lines: [
      { ledgerId: second._id, side: 'debit', amount: '500.0000' }, { ledgerId: ids.Capital, side: 'credit', amount: '500.0000' },
    ] }).expect(201).then((r) => post(`/vouchers/${r.body.id}/post-direct`).expect(200))
    try { expect((await dashboard()).balances.cashAndBank).toBe('500.0000') } finally {
      await resetBusinessData() // drop the voucher first so the seeded chart is left exactly as it was
      await Ledger.deleteOne({ _id: second._id })
    }
  })

  it('is empty but well-formed for a company with no activity', async () => {
    const d = await dashboard()
    expect(d.balances).toEqual({ cashAndBank: '0.0000', receivables: '0.0000', payables: '0.0000', gstPayable: '0.0000' })
    expect(d.financialYear.name).toBe('2025-26')
    expect(d.monthly).toHaveLength(12)
    expect(d.payablesAging.map((b: any) => b.bucket)).toEqual(['Not due', '0-30 days', '31-60 days', '61-90 days', '90+ days'])
    expect(d.recentVouchers).toEqual([])
    expect(d.receivablesAging.map((b: any) => b.bucket)).toEqual(d.payablesAging.map((b: any) => b.bucket))
    expect(d.overdueInvoices).toEqual({ count: 0, amount: '0.0000' })
  })

  it('totals balances, FY profit, monthly series, aging, drafts and uncleared payments', async () => {
    // sale: AR 1180 / Sales 1000 / Output GST 180
    await request(app).post('/api/accounts/invoices').set('Authorization', admin).send({
      sellerId: COMPANY, buyer: { name: 'Buyer', address: 'x', gstin: '29AAACF9405D1ZS', stateName: 'Karnataka', stateCode: '29' }, shippingSameAsBilling: true, hsn: '997315',
      gstApplicable: true, gstRate: 18, taxType: 'CGST_SGST', roundOff: false, returnedBillingRate: 0, invoiceNo: 'D/1', invoiceDate: '2025-11-10', billingMonth: { from: '2025-11-01', to: '2025-11-30' },
      lines: [{ rowRef: 1, make: 'A', model: 'B', serial: 'S', configuration: 'c', price: 1000, quantity: 1, isReturned: false, amount: 1000 }],
      toggles: { eInvoice: false, buyersOrder: false, dispatchDetails: false, lineDiscount: false, showRemarks: false, showDeclaration: false, showTc: false, showBank: false }, footer: {},
    }).expect(201)
    // purchase: 2000 taxable + 5% (100) = 2100 payable, Input GST 100, due 2025-10-15 (46 days overdue at 31 Dec)
    const invoice = (await post('/purchase-invoices').send({
      number: 'PI-1', vendor: 'Acme', vendorInvoiceNumber: 'A-1', invoiceDate: '2025-09-15', dueDate: '2025-11-15', taxMode: 'inter', notes: '',
      lines: [{ description: 'Stock', quantity: 1, rate: 2000, gstRate: 5, ledgerId: ids.Purchases }],
    }).expect(201)).body
    await post(`/purchase-invoices/${invoice.id}/post`).expect(200)
    // part payment 500 (pending clearance) + a draft payment and a draft voucher
    const payment = (await post('/bank-payments').send({ number: 'BP-1', paymentDate: '2025-12-01', payee: 'Acme', bankLedgerId: ids['Main Bank'], linkedPurchaseInvoiceId: invoice.id, amount: 500 }).expect(201)).body
    await post(`/bank-payments/${payment.id}/post`).expect(200)
    await post('/bank-payments').send({ number: 'BP-2', paymentDate: '2025-12-02', payee: 'Other', bankLedgerId: ids.Cash, categoryLedgerId: ids['Rent Expense'], amount: 50 }).expect(201)
    await post('/vouchers').send({ voucherType: 'journal', voucherDate: '2025-12-05', narration: 'draft', idempotencyKey: 'draft-journal-1', sourceType: 'manual',
      lines: [{ ledgerId: ids.Cash, side: 'debit', amount: '1' }, { ledgerId: ids.Capital, side: 'credit', amount: '1' }] }).expect(201)

    const d = await dashboard()
    expect(d.balances).toEqual({
      cashAndBank: '-500.0000', // Main Bank paid 500 out
      receivables: '1180.0000',
      payables: '1600.0000', // 2100 - 500
      gstPayable: '80.0000', // 180 output - 100 input
    })
    expect(d.fyToDate).toEqual({ income: '1000.0000', expense: '2000.0000', profit: '-1000.0000' })
    expect(d.monthly.at(-1)).toMatchObject({ month: '2025-12', sales: '0.0000', purchases: '0.0000' })
    expect(d.monthly.find((m: any) => m.month === '2025-11').sales).toBe('1000.0000')
    expect(d.monthly.find((m: any) => m.month === '2025-09').purchases).toBe('2000.0000')
    expect(d.payablesAging.find((b: any) => b.bucket === '31-60 days').amount).toBe('1600.0000')
    expect(d.overdueBills).toEqual({ count: 1, amount: '1600.0000' })
    expect(d.receivablesAging.find((b: any) => b.bucket === '0-30 days').amount).toBe('1180.0000') // due 10 Dec, 21 days late
    expect(d.overdueInvoices).toEqual({ count: 1, amount: '1180.0000' })
    expect(d.drafts).toEqual({ vouchers: 1, purchaseInvoices: 0, bankPayments: 1 })
    expect(d.unclearedPayments).toEqual({ count: 1, amount: '500.0000' })
    expect(d.recentVouchers).toHaveLength(3)
    expect(d.recentVouchers[0].voucherType).toBe('payment') // newest first
  })
})
