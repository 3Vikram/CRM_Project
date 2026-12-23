import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import type { InvoiceDraft } from '../shared/index.js'
import { authHeader, closeTestDb, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('Sale invoices against a real database', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const admin = authHeader('administrator')

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(resetBusinessData)

  function draft(overrides: Partial<InvoiceDraft> = {}): InvoiceDraft {
    return {
      sellerId: COMPANY,
      buyer: { name: 'Acme Buyer', address: 'Bengaluru', gstin: '29AAACF9405D1ZS', stateName: 'Karnataka', stateCode: '29' },
      shippingSameAsBilling: true, consignee: undefined, hsn: '997315', gstApplicable: true, gstRate: 18, taxType: 'CGST_SGST', roundOff: true, returnedBillingRate: 2500,
      invoiceNo: '3VT/SMOKE/1', invoiceDate: '2025-06-15', billingMonth: { from: '2025-06-01', to: '2025-06-30' },
      lines: [{ rowRef: 1, make: 'DELL', model: 'X1', serial: 'S1', configuration: 'cfg', price: 1000, quantity: 1, isReturned: false, amount: 1000 }],
      toggles: { eInvoice: false, buyersOrder: false, dispatchDetails: false, lineDiscount: false, showRemarks: true, showDeclaration: true, showTc: true, showBank: true },
      footer: {},
      ...overrides,
    } as InvoiceDraft
  }
  const issue = (d = draft(), auth = admin) => request(app).post('/api/accounts/invoices').set('Authorization', auth).send(d)
  const cancel = (id: string, companyId = COMPANY) => request(app).post(`/api/accounts/invoices/${id}/cancel`).set('Authorization', admin).send({ companyId, reason: 'test' })
  const trialRow = async (name: string) => (await request(app).get(`/api/accounts/companies/${COMPANY}/reports/trial-balance?to=2025-12-31`).set('Authorization', admin).expect(200)).body.rows.find((r: any) => r.name === name)

  it('issues a sale invoice and posts AR 1180 / Sales 1000 / Output GST 180', async () => {
    const res = await issue().expect(201)
    expect(res.body).toMatchObject({ status: 'issued', grandTotal: '1180.0000' })
    expect(await trialRow('Accounts Receivable')).toMatchObject({ debit: '1180.0000' })
    expect(await trialRow('Sales Income')).toMatchObject({ credit: '1000.0000' })
    expect(await trialRow('Output GST')).toMatchObject({ credit: '180.0000' })
  })

  it('rejects a duplicate invoice number with 409', async () => {
    await issue().expect(201)
    await issue().expect(409)
  })

  it('cancelling an issued invoice nets the books back to zero', async () => {
    const issued = (await issue().expect(201)).body
    expect((await cancel(issued.id).expect(200)).body.status).toBe('cancelled')
    const ar = await trialRow('Accounts Receivable')
    expect(ar.debit).toBe(ar.credit)
    expect(await trialRow('Sales Income')).toMatchObject({ debit: '1000.0000', credit: '1000.0000' })
  })

  it('a cancelled invoice number can be issued again, and both invoices are posted', async () => {
    const first = (await issue().expect(201)).body
    await cancel(first.id).expect(200)
    const second = (await issue().expect(201)).body
    expect(second.id).not.toBe(first.id)
    expect(second.postedVoucherId).not.toBe(first.postedVoucherId)
    expect(await trialRow('Accounts Receivable')).toMatchObject({ debit: '2360.0000', credit: '1180.0000' }) // two issues, one reversal
    const list = (await request(app).get(`/api/accounts/invoices?companyId=${COMPANY}`).set('Authorization', admin).expect(200)).body
    expect(list.map((i: any) => i.status).sort()).toEqual(['cancelled', 'issued'])
  })

  it('cancel is scoped to the company in the request', async () => {
    const issued = (await issue().expect(201)).body
    await cancel(issued.id, 'synov').expect(404)
    expect((await cancel(issued.id).expect(200)).body.status).toBe('cancelled')
  })

  it('books the round-off to Other Expenses / Other Income', async () => {
    await issue(draft({ lines: [{ rowRef: 1, make: 'D', model: 'X', serial: 'S', configuration: 'c', price: 100.48, quantity: 1, isReturned: false, amount: 100.48 }] as any, gstApplicable: false })).expect(201)
    expect(await trialRow('Other Expenses')).toMatchObject({ debit: '0.4800' })
    expect((await request(app).get(`/api/accounts/companies/${COMPANY}/reports/trial-balance?to=2025-12-31`).set('Authorization', admin)).body.totals.balanced).toBe(true)
  })

  it('rejects mixed-company rows with 422', async () => {
    const res = await issue(draft({
      lines: [
        { rowRef: 1, make: 'DELL', model: 'X1', serial: 'S1', configuration: 'cfg', price: 1000, quantity: 1, isReturned: false, amount: 1000, company: 'SYNOV' },
        { rowRef: 2, make: 'HP', model: 'X2', serial: 'S2', configuration: 'cfg', price: 500, quantity: 1, isReturned: false, amount: 500, company: '3VIKRAM' },
      ] as any,
    })).expect(422)
    expect(res.body.code).toBe('MIXED_COMPANY')
  })

  it('an auditor cannot issue invoices', async () => {
    await issue(draft(), authHeader('auditor')).expect(403)
  })

  it('read-only roles cannot cancel an issued invoice', async () => {
    const { body } = await issue().expect(201)
    for (const role of ['auditor', 'read_only_management', 'maker'] as const) {
      await request(app).post(`/api/accounts/invoices/${body.id}/cancel`).set('Authorization', authHeader(role)).send({ companyId: COMPANY }).expect(403)
    }
    expect(await trialRow('Accounts Receivable')).toMatchObject({ debit: '1180.0000' })
  })

  it('saves, reads and clears a per-user invoice draft', async () => {
    const put = () => request(app).put('/api/accounts/invoice-draft').set('Authorization', admin)
    await put().send(draft()).expect(204)
    const read = await request(app).get('/api/accounts/invoice-draft').set('Authorization', admin).expect(200)
    expect(read.body.draft.invoiceNo).toBe('3VT/SMOKE/1')
    // another user has their own draft
    expect((await request(app).get('/api/accounts/invoice-draft').set('Authorization', authHeader('accountant')).expect(200)).body.draft).toBeNull()
    await request(app).delete('/api/accounts/invoice-draft').set('Authorization', admin).expect(204)
    expect((await request(app).get('/api/accounts/invoice-draft').set('Authorization', admin).expect(200)).body.draft).toBeNull()
  })
})
