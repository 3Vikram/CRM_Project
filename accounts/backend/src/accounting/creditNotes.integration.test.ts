import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { authHeader, closeTestDb, ledgerIds, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('Credit notes against a real database', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const base = `/api/accounts/companies/${COMPANY}`
  const admin = authHeader('administrator')
  let ids: Record<string, string> = {}

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(async () => { await resetBusinessData(); ids = await ledgerIds(COMPANY) })

  // 1000 taxable + 18% GST (9% CGST + 9% SGST) = 1180
  const issue = async (invoiceNo = 'C/1', invoiceDate = '2025-11-10') => (await request(app).post('/api/accounts/invoices').set('Authorization', admin).send({
    sellerId: COMPANY, buyer: { name: 'Buyer', address: 'x', gstin: '29AAACF9405D1ZS', stateName: 'Karnataka', stateCode: '29' }, shippingSameAsBilling: true, hsn: '997315',
    gstApplicable: true, gstRate: 18, taxType: 'CGST_SGST', roundOff: false, returnedBillingRate: 0, invoiceNo, invoiceDate, billingMonth: { from: '2025-11-01', to: '2025-11-30' },
    lines: [{ rowRef: 1, make: 'A', model: 'B', serial: 'S', configuration: 'c', price: 1000, quantity: 1, isReturned: false, amount: 1000 }],
    toggles: { eInvoice: false, buyersOrder: false, dispatchDetails: false, lineDiscount: false, showRemarks: false, showDeclaration: false, showTc: false, showBank: false }, footer: {},
  }).expect(201)).body
  const getInvoice = async (id: string) => (await request(app).get(`/api/accounts/invoices/${id}?companyId=${COMPANY}`).set('Authorization', admin).expect(200)).body
  const create = (body: object, auth = admin) => request(app).post(`${base}/credit-notes`).set('Authorization', auth).send({ noteDate: '2025-12-01', reason: 'Returned goods', ...body })
  const act = (id: string, action: string, auth = admin) => request(app).post(`${base}/credit-notes/${id}/${action}`).set('Authorization', auth).send({})
  const trialRow = async (name: string) => (await request(app).get(`${base}/reports/trial-balance?to=2025-12-31`).set('Authorization', admin).expect(200)).body.rows.find((r: any) => r.name === name)
  const credit = async (salesInvoiceId: string, number: string, taxableAmount: number) => {
    const c = (await create({ number, salesInvoiceId, taxableAmount }).expect(201)).body
    return (await act(c.id, 'post').expect(200)).body
  }
  const receive = async (invoiceId: string, number: string, amount: number) => {
    const r = (await request(app).post(`${base}/receipts`).set('Authorization', admin).send({ number, receiptDate: '2025-12-01', payer: 'Buyer', bankLedgerId: ids['Main Bank'], linkedSalesInvoiceId: invoiceId, amount }).expect(201)).body
    await request(app).post(`${base}/receipts/${r.id}/post`).set('Authorization', admin).send({}).expect(200)
  }

  it('computes GST from the invoice and posts Dr Sales / Dr Output GST / Cr AR; invoice outstanding drops', async () => {
    const inv = await issue()
    const draft = (await create({ number: 'CN-1', salesInvoiceId: inv.id, taxableAmount: 200 }).expect(201)).body
    expect(draft).toMatchObject({ status: 'draft', gstRate: 18, taxableAmount: '200.0000', cgstAmount: '18.0000', sgstAmount: '18.0000', igstAmount: '0.0000', totalAmount: '236.0000' })
    expect((await getInvoice(inv.id)).outstanding).toBe('1180.0000') // drafts don't count
    const posted = (await act(draft.id, 'post').expect(200)).body
    expect(posted.status).toBe('posted')
    expect(await trialRow('Sales Income')).toMatchObject({ debit: '200.0000', credit: '1000.0000' })
    expect(await trialRow('Output GST')).toMatchObject({ debit: '36.0000', credit: '180.0000' })
    expect(await trialRow('Accounts Receivable')).toMatchObject({ debit: '1180.0000', credit: '236.0000' })
    expect(await getInvoice(inv.id)).toMatchObject({ creditedAmount: '236.0000', paidAmount: '0.0000', outstanding: '944.0000', paymentStatus: 'Partially paid' })
    const list = (await request(app).get(`/api/accounts/invoices?companyId=${COMPANY}`).set('Authorization', admin).expect(200)).body
    expect(list[0]).toMatchObject({ outstanding: '944.0000' })
    expect(list[0].draft).toBeUndefined()
    expect((await getInvoice(inv.id)).draft).toBeDefined()
    await credit(inv.id, 'CN-2', 800) // 800 + 144 = 944: fully credited
    expect(await getInvoice(inv.id)).toMatchObject({ outstanding: '0.0000', paymentStatus: 'Paid' })
  })

  it('rejects a credit note above the outstanding amount (net of receipts and other credit notes)', async () => {
    const inv = await issue()
    await create({ number: 'CN-1', salesInvoiceId: inv.id, taxableAmount: 1000.01 }).expect(422)
    await receive(inv.id, 'RC-1', 500) // outstanding 680 -> max taxable 576.27..
    await create({ number: 'CN-1', salesInvoiceId: inv.id, taxableAmount: 600 }).expect(422)
    const ok = (await create({ number: 'CN-1', salesInvoiceId: inv.id, taxableAmount: 500 }).expect(201)).body // total 590
    // a draft that later no longer fits fails on post
    const big = (await create({ number: 'CN-2', salesInvoiceId: inv.id, taxableAmount: 500 }).expect(201)).body
    await act(ok.id, 'post').expect(200)
    expect((await act(big.id, 'post').expect(422)).body.code).toBe('OVER_CREDIT')
    await create({ number: 'cn-1', salesInvoiceId: inv.id, taxableAmount: 10 }).expect(409)
    await request(app).post(`/api/accounts/companies/synov/credit-notes`).set('Authorization', admin)
      .send({ number: 'CN-9', noteDate: '2025-12-01', reason: 'x', salesInvoiceId: inv.id, taxableAmount: 10 }).expect(422)
  })

  it('a receipt after a credit note is limited to the reduced outstanding', async () => {
    const inv = await issue()
    await credit(inv.id, 'CN-1', 500) // 590 credited, 590 outstanding
    const rc = (amount: number) => request(app).post(`${base}/receipts`).set('Authorization', admin).send({ number: `RC-${amount}`, receiptDate: '2025-12-01', payer: 'Buyer', bankLedgerId: ids['Main Bank'], linkedSalesInvoiceId: inv.id, amount })
    await rc(590.01).expect(422)
    await rc(590).expect(201)
  })

  it('cancelling a posted credit note reverses it and restores the outstanding', async () => {
    const inv = await issue()
    const cn = await credit(inv.id, 'CN-1', 500)
    expect((await act(cn.id, 'cancel').expect(200)).body.status).toBe('cancelled')
    expect(await getInvoice(inv.id)).toMatchObject({ creditedAmount: '0.0000', outstanding: '1180.0000', paymentStatus: 'Unpaid' })
    const ar = await trialRow('Accounts Receivable')
    expect(ar).toMatchObject({ debit: '1770.0000', credit: '590.0000' }) // the reversal re-debits AR: net 1180
    await create({ number: 'CN-1', salesInvoiceId: inv.id, taxableAmount: 10 }).expect(201) // number free again
  })

  it('refuses to cancel an invoice with posted credit notes (409) until they are cancelled', async () => {
    const inv = await issue()
    const cn = await credit(inv.id, 'CN-1', 100)
    const cancelInv = () => request(app).post(`/api/accounts/invoices/${inv.id}/cancel`).set('Authorization', admin).send({ companyId: COMPANY })
    expect((await cancelInv().expect(409)).body.error).toMatch(/credit notes/i)
    await act(cn.id, 'cancel').expect(200)
    await cancelInv().expect(200)
  })

  it('drafts can be edited, posted notes cannot; role guard', async () => {
    const inv = await issue()
    const body = { number: 'CN-1', salesInvoiceId: inv.id, taxableAmount: 100 }
    await create(body, authHeader('read_only_management')).expect(403)
    await create(body, authHeader('auditor')).expect(403)
    const c = (await create(body, authHeader('maker')).expect(201)).body
    await act(c.id, 'post', authHeader('maker')).expect(403)
    await act(c.id, 'cancel', authHeader('maker')).expect(403)
    const put = (taxableAmount: number) => request(app).put(`${base}/credit-notes/${c.id}`).set('Authorization', admin).send({ ...body, noteDate: '2025-12-01', reason: 'r', taxableAmount })
    expect((await put(250).expect(200)).body.totalAmount).toBe('295.0000')
    await act(c.id, 'post').expect(200)
    await put(300).expect(409)
    await request(app).get(`${base}/credit-notes`).set('Authorization', authHeader('read_only_management')).expect(200)
  })

  it('posted credit notes reduce the month\'s GST summary', async () => {
    const inv = await issue()
    await credit(inv.id, 'CN-1', 200)
    const g = (await request(app).get(`${base}/reports/gst-summary?from=2025-11-01&to=2025-12-31`).set('Authorization', admin).expect(200)).body
    const row = (m: string) => g.rows.find((r: any) => r.month === m)
    expect(row('2025-11')).toMatchObject({ outwardTaxable: 1000, outputTax: 180 })
    expect(row('2025-12')).toMatchObject({ outwardTaxable: -200, outputCgst: -18, outputSgst: -18, outputTax: -36 })
    expect(g.totals).toMatchObject({ outwardTaxable: 800, outputTax: 144 })
  })
})
