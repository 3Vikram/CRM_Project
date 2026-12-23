import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { authHeader, closeTestDb, ledgerIds, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('Customer receipts against a real database', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const base = `/api/accounts/companies/${COMPANY}`
  const admin = authHeader('administrator')
  let ids: Record<string, string> = {}

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(async () => { await resetBusinessData(); ids = await ledgerIds(COMPANY) })

  // 1000 taxable + 18% GST, no round off = 1180
  const issue = async (invoiceNo = 'R/1', invoiceDate = '2025-11-10') => (await request(app).post('/api/accounts/invoices').set('Authorization', admin).send({
    sellerId: COMPANY, buyer: { name: 'Buyer', address: 'x', gstin: '29AAACF9405D1ZS', stateName: 'Karnataka', stateCode: '29' }, shippingSameAsBilling: true, hsn: '997315',
    gstApplicable: true, gstRate: 18, taxType: 'CGST_SGST', roundOff: false, returnedBillingRate: 0, invoiceNo, invoiceDate, billingMonth: { from: '2025-11-01', to: '2025-11-30' },
    lines: [{ rowRef: 1, make: 'A', model: 'B', serial: 'S', configuration: 'c', price: 1000, quantity: 1, isReturned: false, amount: 1000 }],
    toggles: { eInvoice: false, buyersOrder: false, dispatchDetails: false, lineDiscount: false, showRemarks: false, showDeclaration: false, showTc: false, showBank: false }, footer: {},
  }).expect(201)).body
  const getInvoice = async (id: string) => (await request(app).get(`/api/accounts/invoices/${id}?companyId=${COMPANY}`).set('Authorization', admin).expect(200)).body
  const create = (body: object, auth = admin) => request(app).post(`${base}/receipts`).set('Authorization', auth).send({ receiptDate: '2025-12-01', payer: 'Buyer', bankLedgerId: ids['Main Bank'], ...body })
  const act = (id: string, action: string, auth = admin) => request(app).post(`${base}/receipts/${id}/${action}`).set('Authorization', auth).send({})
  const trialRow = async (name: string) => (await request(app).get(`${base}/reports/trial-balance?to=2025-12-31`).set('Authorization', admin).expect(200)).body.rows.find((r: any) => r.name === name)
  const dashboard = async () => (await request(app).get(`${base}/reports/dashboard?asOf=2025-12-31`).set('Authorization', admin).expect(200)).body
  const receive = async (invoiceId: string, number: string, amount: number) => {
    const r = (await create({ number, linkedSalesInvoiceId: invoiceId, amount }).expect(201)).body
    return (await act(r.id, 'post').expect(200)).body
  }

  it('receipts reduce AR and debit the bank; invoice goes Unpaid -> Partially paid -> Paid', async () => {
    const inv = await issue()
    expect(inv).toMatchObject({ paymentStatus: 'Unpaid', paidAmount: '0.0000', outstanding: '1180.0000', dueDate: '2025-12-10' })
    await receive(inv.id, 'RC-1', 400)
    expect(await getInvoice(inv.id)).toMatchObject({ paymentStatus: 'Partially paid', paidAmount: '400.0000', outstanding: '780.0000' })
    expect(await trialRow('Main Bank')).toMatchObject({ debit: '400.0000' })
    expect(await trialRow('Accounts Receivable')).toMatchObject({ debit: '1180.0000', credit: '400.0000' })
    await receive(inv.id, 'RC-2', 780)
    expect(await getInvoice(inv.id)).toMatchObject({ paymentStatus: 'Paid', outstanding: '0.0000' })
    const list = (await request(app).get(`/api/accounts/invoices?companyId=${COMPANY}`).set('Authorization', admin).expect(200)).body
    expect(list[0].paymentStatus).toBe('Paid')
  })

  it('a receipt without an invoice credits the chosen category ledger', async () => {
    const r = (await create({ number: 'RC-1', categoryLedgerId: ids['Other Income'], amount: 50 }).expect(201)).body
    await act(r.id, 'post').expect(200)
    expect(await trialRow('Other Income')).toMatchObject({ credit: '50.0000' })
  })

  it('rejects over-payment, a duplicate number, a missing target and another company\'s invoice', async () => {
    const inv = await issue()
    await create({ number: 'RC-1', linkedSalesInvoiceId: inv.id, amount: 1180.01 }).expect(422)
    await receive(inv.id, 'RC-1', 1000)
    await create({ number: 'RC-2', linkedSalesInvoiceId: inv.id, amount: 200 }).expect(422)
    await create({ number: 'rc-1', linkedSalesInvoiceId: inv.id, amount: 10 }).expect(409)
    await create({ number: 'RC-3', amount: 10 }).expect(400)
    await request(app).post(`/api/accounts/companies/synov/receipts`).set('Authorization', admin)
      .send({ number: 'RC-4', receiptDate: '2025-12-01', payer: 'B', bankLedgerId: ids['Main Bank'], linkedSalesInvoiceId: inv.id, amount: 10 }).expect(422)
  })

  it('rejects a receipt against a cancelled invoice, including posting an older draft', async () => {
    const inv = await issue()
    const draft = (await create({ number: 'RC-1', linkedSalesInvoiceId: inv.id, amount: 100 }).expect(201)).body
    await request(app).post(`/api/accounts/invoices/${inv.id}/cancel`).set('Authorization', admin).send({ companyId: COMPANY }).expect(200)
    await create({ number: 'RC-2', linkedSalesInvoiceId: inv.id, amount: 100 }).expect(422)
    await act(draft.id, 'post').expect(422)
  })

  it('cancelling a posted receipt reverses it and the invoice is Unpaid again', async () => {
    const inv = await issue()
    const rc = await receive(inv.id, 'RC-1', 1180)
    expect((await getInvoice(inv.id)).paymentStatus).toBe('Paid')
    expect((await act(rc.id, 'cancel').expect(200)).body.status).toBe('cancelled')
    expect(await getInvoice(inv.id)).toMatchObject({ paymentStatus: 'Unpaid', outstanding: '1180.0000' })
    const bank = await trialRow('Main Bank')
    expect(bank.debit).toBe(bank.credit)
    await create({ number: 'RC-1', linkedSalesInvoiceId: inv.id, amount: 10 }).expect(201) // number free again
  })

  it('refuses to cancel an invoice that has posted receipts (409) until they are cancelled', async () => {
    const inv = await issue()
    const rc = await receive(inv.id, 'RC-1', 100)
    const cancelInv = () => request(app).post(`/api/accounts/invoices/${inv.id}/cancel`).set('Authorization', admin).send({ companyId: COMPANY })
    expect((await cancelInv().expect(409)).body.error).toMatch(/receipts/i)
    await act(rc.id, 'cancel').expect(200)
    await cancelInv().expect(200)
  })

  it('drafts can be edited, posted receipts cannot; clearance toggles', async () => {
    const inv = await issue()
    const r = (await create({ number: 'RC-1', linkedSalesInvoiceId: inv.id, amount: 100 }).expect(201)).body
    const put = (amount: number) => request(app).put(`${base}/receipts/${r.id}`).set('Authorization', admin).send({ number: 'RC-1', receiptDate: '2025-12-01', payer: 'Buyer', bankLedgerId: ids['Main Bank'], linkedSalesInvoiceId: inv.id, amount })
    expect((await put(250).expect(200)).body.amount).toBe('250.0000')
    await act(r.id, 'post').expect(200)
    await put(300).expect(409)
    const cleared = await request(app).patch(`${base}/receipts/${r.id}/clearance`).set('Authorization', admin).send({ clearance: 'Cleared' }).expect(200)
    expect(cleared.body.clearance).toBe('Cleared')
  })

  it('read-only roles cannot create or post; a maker can create but not post', async () => {
    const inv = await issue()
    const body = { number: 'RC-1', linkedSalesInvoiceId: inv.id, amount: 100 }
    await create(body, authHeader('read_only_management')).expect(403)
    await create(body, authHeader('auditor')).expect(403)
    const r = (await create(body, authHeader('maker')).expect(201)).body
    await act(r.id, 'post', authHeader('maker')).expect(403)
    await act(r.id, 'post', authHeader('read_only_management')).expect(403)
    await request(app).get(`${base}/receipts`).set('Authorization', authHeader('read_only_management')).expect(200)
  })

  it('dashboard shows receivablesAging and overdueInvoices net of receipts', async () => {
    expect((await dashboard()).overdueInvoices).toEqual({ count: 0, amount: '0.0000' })
    const old = await issue('R/OLD', '2025-10-01') // due 2025-10-31 -> 61 days overdue at 31 Dec
    await issue('R/NEW', '2025-12-20') // due 2026-01-19 -> not due
    await receive(old.id, 'RC-1', 180)
    const d = await dashboard()
    const bucket = (b: string) => d.receivablesAging.find((x: any) => x.bucket === b).amount
    expect(d.receivablesAging.map((b: any) => b.bucket)).toEqual(d.payablesAging.map((b: any) => b.bucket))
    expect(bucket('61-90 days')).toBe('1000.0000')
    expect(bucket('Not due')).toBe('1180.0000')
    expect(d.overdueInvoices).toEqual({ count: 1, amount: '1000.0000' })
  })
})
