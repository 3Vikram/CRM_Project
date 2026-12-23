import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { AuditEvent } from '../models.js'
import { authHeader, closeTestDb, ledgerIds, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('Bank reconciliation against a real database', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const base = `/api/accounts/companies/${COMPANY}`
  const admin = authHeader('administrator')
  let ids: Record<string, string> = {}

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(async () => { await resetBusinessData(); ids = await ledgerIds(COMPANY) })

  const post = async (kind: 'bank-payments' | 'receipts', body: object) => {
    const created = (await request(app).post(`${base}/${kind}`).set('Authorization', admin).send({ bankLedgerId: ids['Main Bank'], categoryLedgerId: ids['Other Income'], mode: 'UPI', reference: '', narration: '', ...body }).expect(201)).body
    return (await request(app).post(`${base}/${kind}/${created.id}/post`).set('Authorization', admin).send({}).expect(200)).body
  }
  const payment = (over: object = {}) => post('bank-payments', { number: 'BP-1', paymentDate: '2025-12-05', payee: 'Landlord', categoryLedgerId: ids['Rent Expense'], amount: 500, reference: 'UTR1', ...over })
  const receipt = (over: object = {}) => post('receipts', { number: 'RC-1', receiptDate: '2025-12-06', payer: 'Buyer', amount: 800, ...over })
  const items = (q = `bankLedgerId=${ids['Main Bank']}&from=2025-12-01&to=2025-12-31`, auth = admin) => request(app).get(`${base}/bank-reconciliation/book-items?${q}`).set('Authorization', auth)
  const clear = (body: object, auth = admin, company = COMPANY) => request(app).post(`/api/accounts/companies/${company}/bank-reconciliation/clear`).set('Authorization', auth).send({ bankLedgerId: ids['Main Bank'], clearance: 'Cleared', ...body })

  it('lists posted payments and receipts for the bank ledger and period only', async () => {
    const p = await payment()
    const r = await receipt()
    await payment({ number: 'BP-DRAFT-OUT', paymentDate: '2025-11-30' }) // outside period
    await request(app).post(`${base}/receipts`).set('Authorization', admin).send({ number: 'RC-D', receiptDate: '2025-12-07', payer: 'X', bankLedgerId: ids['Main Bank'], categoryLedgerId: ids['Other Income'], amount: 1, mode: '', reference: '' }).expect(201) // draft
    await receipt({ number: 'RC-CASH', bankLedgerId: ids.Cash }) // other ledger
    const body = (await items().expect(200)).body
    expect(body).toEqual([
      { type: 'bank_payment', id: p.id, number: 'BP-1', date: '2025-12-05', party: 'Landlord', reference: 'UTR1', amount: '500.0000', direction: 'out', clearance: 'Pending' },
      { type: 'receipt', id: r.id, number: 'RC-1', date: '2025-12-06', party: 'Buyer', reference: '', amount: '800.0000', direction: 'in', clearance: 'Pending' },
    ])
  })

  it('rejects a non-bank ledger and a bad period', async () => {
    await items(`bankLedgerId=${ids['Rent Expense']}&from=2025-12-01&to=2025-12-31`).expect(422)
    await items(`bankLedgerId=${ids['Main Bank']}&from=bad&to=2025-12-31`).expect(400)
  })

  it('clears and un-clears items in bulk, auditing each', async () => {
    const p = await payment()
    const r = await receipt()
    const res = await clear({ items: [{ type: 'bank_payment', id: p.id }, { type: 'receipt', id: r.id }, { type: 'receipt', id: r.id }] }).expect(200)
    expect(res.body).toEqual({ updated: 2, clearance: 'Cleared' })
    expect((await items().expect(200)).body.map((i: any) => i.clearance)).toEqual(['Cleared', 'Cleared'])
    expect(await AuditEvent.countDocuments({ companyId: COMPANY, action: { $in: ['bank_payment.clearance_changed', 'receipt.clearance_changed'] } })).toBe(2)
    await clear({ clearance: 'Pending', items: [{ type: 'bank_payment', id: p.id }] }).expect(200)
    expect((await items().expect(200)).body[0].clearance).toBe('Pending')
  })

  it('is all-or-nothing: an unknown, draft, other-ledger or other-company item changes nothing', async () => {
    const p = await payment()
    const cash = await receipt({ number: 'RC-CASH', bankLedgerId: ids.Cash })
    const draft = (await request(app).post(`${base}/bank-payments`).set('Authorization', admin).send({ number: 'BP-D', paymentDate: '2025-12-07', payee: 'X', bankLedgerId: ids['Main Bank'], categoryLedgerId: ids['Rent Expense'], amount: 1, mode: '', reference: '', narration: '' }).expect(201)).body
    for (const bad of [{ type: 'receipt', id: 'nope' }, { type: 'receipt', id: cash.id }, { type: 'bank_payment', id: draft.id }]) {
      await clear({ items: [{ type: 'bank_payment', id: p.id }, bad] }).expect(404)
    }
    await clear({ items: [{ type: 'bank_payment', id: p.id }] }, admin, 'synov').expect(422) // bank ledger is not synov's
    expect((await items().expect(200)).body[0].clearance).toBe('Pending')
    expect(await AuditEvent.countDocuments({ action: 'bank_payment.clearance_changed' })).toBe(0)
    await clear({ items: [] }).expect(400)
    await clear({ clearance: 'Done', items: [{ type: 'bank_payment', id: p.id }] }).expect(400)
  })

  it('guards clearing by role', async () => {
    const p = await payment()
    const body = { items: [{ type: 'bank_payment', id: p.id }] }
    await clear(body, authHeader('maker')).expect(200)
    await clear(body, authHeader('auditor')).expect(403)
    await clear(body, 'Bearer nope').expect(401)
  })
})
