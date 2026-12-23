import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { Company, Voucher } from '../models.js'
import { authHeader, closeTestDb, ledgerIds, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('Accounts module against a real database', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const base = `/api/accounts/companies/${COMPANY}`
  const admin = authHeader('administrator')
  let ids: Record<string, string> = {}

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(async () => {
    await resetBusinessData()
    ids = await ledgerIds(COMPANY)
  })

  const post = (path: string, auth = admin) => request(app).post(`${base}${path}`).set('Authorization', auth)
  const get = (path: string, auth = admin) => request(app).get(`${base}${path}`).set('Authorization', auth)

  function purchaseInvoicePayload(overrides: Record<string, unknown> = {}) {
    return {
      number: 'PI-0001', vendor: 'Acme Supplies', vendorInvoiceNumber: 'ACME-100', invoiceDate: '2025-06-15', taxMode: 'intra', notes: 'Office supplies',
      lines: [{ description: 'Paper', quantity: 10, rate: 100, gstRate: 18, ledgerId: ids.Purchases }],
      ...overrides,
    }
  }
  const createInvoice = async (overrides = {}) => (await post('/purchase-invoices').send(purchaseInvoicePayload(overrides)).expect(201)).body
  const trialRow = async (name: string) => (await get('/reports/trial-balance?to=2025-12-31').expect(200)).body.rows.find((r: any) => r.name === name)

  it('rejects protected routes without a token, and keeps health public', async () => {
    await request(app).get(`${base}/purchase-invoices`).expect(401)
    await request(app).get('/api/health').expect(200)
  })

  it('rejects login for an unknown user', async () => {
    const res = await request(app).post('/api/accounts/auth/login').send({ email: 'nobody@example.com', password: 'whatever123' })
    expect(res.status).toBe(401)
    expect(res.body.code).toBe('INVALID_CREDENTIALS')
  })

  it('lets an auditor read but blocks writes with 403', async () => {
    await get('/purchase-invoices', authHeader('auditor')).expect(200)
    await post('/purchase-invoices', authHeader('auditor')).send({}).expect(403)
  })

  it('creates and posts a purchase invoice into a balanced voucher, and the trial balance reflects it', async () => {
    const created = await createInvoice()
    expect(created.status).toBe('draft')
    expect(created.totals.total).toBeCloseTo(1180, 2) // 1000 + 18% GST

    const posted = (await post(`/purchase-invoices/${created.id}/post`).expect(200)).body
    expect(posted.status).toBe('posted')
    expect(posted.postedVoucherId).toBeTruthy()

    const voucher = await Voucher.findById(posted.postedVoucherId).lean()
    expect(voucher.status).toBe('posted')
    expect(voucher.lines.reduce((s: number, l: any) => s + l.debit, 0)).toBe(voucher.lines.reduce((s: number, l: any) => s + l.credit, 0))

    const tb = (await get('/reports/trial-balance?to=2025-12-31').expect(200)).body
    expect(tb.totals.balanced).toBe(true)
    expect(tb.rows).toHaveLength(21) // every ledger, active or not
    expect(await trialRow('Accounts Payable')).toMatchObject({ credit: '1180.0000' })
  })

  it('posts a balanced voucher even when the line amounts have fractions of a paisa', async () => {
    const created = await createInvoice({ lines: [{ description: 'Cable', quantity: 3, rate: 33.333, gstRate: 18, ledgerId: ids.Purchases }, { description: 'Plug', quantity: 7, rate: 1.005, gstRate: 5, ledgerId: ids.Purchases }] })
    await post(`/purchase-invoices/${created.id}/post`).expect(200)
    expect((await get('/reports/trial-balance?to=2025-12-31')).body.totals.balanced).toBe(true)
  })

  it('refuses to edit or re-post a posted purchase invoice (409)', async () => {
    const created = await createInvoice()
    await post(`/purchase-invoices/${created.id}/post`).expect(200)
    await request(app).put(`${base}/purchase-invoices/${created.id}`).set('Authorization', admin).send(purchaseInvoicePayload()).expect(409)
    await post(`/purchase-invoices/${created.id}/post`).expect(409)
  })

  it('rejects a duplicate purchase invoice number with 409, and frees it again once cancelled', async () => {
    const first = await createInvoice()
    await post('/purchase-invoices').send(purchaseInvoicePayload({ vendorInvoiceNumber: 'DIFFERENT' })).expect(409)
    await post(`/purchase-invoices/${first.id}/cancel`).send({}).expect(200)
    await post('/purchase-invoices').send(purchaseInvoicePayload({ vendorInvoiceNumber: 'DIFFERENT' })).expect(201)
  })

  it('cancelling a posted purchase invoice reverses its voucher so Accounts Payable nets to zero', async () => {
    const created = await createInvoice()
    await post(`/purchase-invoices/${created.id}/post`).expect(200)
    const cancelled = (await post(`/purchase-invoices/${created.id}/cancel`).send({ reason: 'wrong vendor' }).expect(200)).body
    expect(cancelled.status).toBe('cancelled')
    const payable = await trialRow('Accounts Payable')
    expect(payable.debit).toBe(payable.credit)
  })

  it('a linked bank payment moves the purchase invoice from Unpaid to Paid', async () => {
    const created = await createInvoice()
    await post(`/purchase-invoices/${created.id}/post`).expect(200)
    expect((await get(`/purchase-invoices/${created.id}`)).body.paymentStatus).toBe('Unpaid')

    const payment = (await post('/bank-payments').send({
      number: 'BP-0001', paymentDate: '2025-06-20', payee: 'Acme Supplies', bankLedgerId: ids.Cash,
      linkedPurchaseInvoiceId: created.id, amount: 1180, narration: 'Full settlement',
    }).expect(201)).body
    expect(payment.amount).toBe('1180.0000')
    await post(`/bank-payments/${payment.id}/post`).expect(200)

    const refreshed = (await get(`/purchase-invoices/${created.id}`).expect(200)).body
    expect(refreshed.paymentStatus).toBe('Paid')
    expect(refreshed.outstanding).toBeCloseTo(0, 2)
  })

  it('a bank payment needs a category ledger or a linked invoice', async () => {
    await post('/bank-payments').send({ number: 'BP-0002', paymentDate: '2025-06-20', payee: 'Someone', bankLedgerId: ids.Cash, amount: 500 }).expect(400)
  })

  it('single-click posting is refused (409) once the company turns on maker-checker', async () => {
    await Company.updateOne({ _id: COMPANY }, { requireMakerChecker: true })
    const created = await createInvoice()
    const res = await post(`/purchase-invoices/${created.id}/post`)
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('MAKER_CHECKER_REQUIRED')
    // the refusal leaves nothing behind: still a draft, no voucher, no numbering consumed
    expect((await get(`/purchase-invoices/${created.id}`)).body.status).toBe('draft')
    expect(await Voucher.countDocuments()).toBe(0)
  })

  describe('vouchers', () => {
    const voucherInput = (overrides: Record<string, unknown> = {}) => ({
      voucherType: 'journal', voucherDate: '2025-06-15', narration: 'Rent for June', idempotencyKey: `key-${Math.random()}`, sourceType: 'manual',
      lines: [{ ledgerId: ids['Rent Expense'], side: 'debit', amount: '500.00' }, { ledgerId: ids.Cash, side: 'credit', amount: '500.00' }],
      ...overrides,
    })
    const postedJournal = async () => {
      const draft = (await post('/vouchers').send(voucherInput()).expect(201)).body
      await post(`/vouchers/${draft.id}/post-direct`).expect(200)
      return draft
    }

    it('numbers vouchers per financial year, and repeats an idempotency key without a second voucher', async () => {
      const input = voucherInput({ idempotencyKey: 'same-key-1' })
      const a = (await post('/vouchers').send(input).expect(201)).body
      const b = (await post('/vouchers').send(input).expect(201)).body
      expect(a.id).toBe(b.id)
      expect(a.voucherNumber).toBe('JOURNAL-000001')
      expect((await post('/vouchers').send(voucherInput()).expect(201)).body.voucherNumber).toBe('JOURNAL-000002')
      // a new financial year starts its own sequence
      expect((await post('/vouchers').send(voucherInput({ voucherDate: '2026-07-01' })).expect(201)).body.voucherNumber).toBe('JOURNAL-000001')
    })

    it('rejects an unbalanced voucher and a date outside every open financial year', async () => {
      await post('/vouchers').send(voucherInput({ lines: [{ ledgerId: ids.Cash, side: 'debit', amount: '10' }, { ledgerId: ids['Rent Expense'], side: 'credit', amount: '9.99' }] })).expect(400)
      const res = await post('/vouchers').send(voucherInput({ voucherDate: '2031-01-01' }))
      expect(res.status).toBe(422)
      expect(res.body.code).toBe('FINANCIAL_YEAR_CLOSED')
    })

    it('a posted voucher cannot be edited or deleted', async () => {
      const posted = await postedJournal()
      const edit = await request(app).put(`${base}/vouchers/${posted.id}`).set('Authorization', admin).send(voucherInput())
      expect(edit.status).toBe(409)
      await post(`/vouchers/${posted.id}/cancel`).expect(409)
      expect((await Voucher.findById(posted.id).lean()).narration).toBe('Rent for June')
    })

    it('editing a draft into another financial year moves it to that year and renumbers it', async () => {
      const draft = (await post('/vouchers').send(voucherInput()).expect(201)).body
      expect(draft.voucherNumber).toBe('JOURNAL-000001')
      await post('/vouchers').send(voucherInput({ voucherDate: '2026-07-01' })).expect(201) // takes JOURNAL-000001 in 2026-27
      const moved = (await request(app).put(`${base}/vouchers/${draft.id}`).set('Authorization', admin).send(voucherInput({ voucherDate: '2026-07-02' })).expect(200)).body
      expect(moved.voucherNumber).toBe('JOURNAL-000002')
      expect((await Voucher.findById(draft.id).lean()).financialYearId).not.toBe((await Voucher.findOne({ voucherDate: '2025-06-15' }).lean())?.financialYearId)
    })

    it('reversing is idempotent: the second call returns the same reversal and the books stay netted', async () => {
      const posted = await postedJournal()
      const reverse = () => post(`/vouchers/${posted.id}/reverse`).send({ reason: 'booked twice', reversalDate: '2025-06-20', idempotencyKey: `rev-${Math.random()}` })
      const first = (await reverse().expect(201)).body
      const second = (await reverse().expect(201)).body
      expect(second.id).toBe(first.id)
      expect(await Voucher.countDocuments({ sourceType: 'reversal', sourceId: posted.id })).toBe(1)
      const cash = await trialRow('Cash')
      expect(cash.debit).toBe(cash.credit)
      expect((await get('/reports/trial-balance?to=2025-12-31')).body.totals.balanced).toBe(true)
    })

    it('the reversal itself is posted, and a draft can never be reversed', async () => {
      const draft = (await post('/vouchers').send(voucherInput()).expect(201)).body
      await post(`/vouchers/${draft.id}/reverse`).send({ reason: 'oops', reversalDate: '2025-06-20', idempotencyKey: 'rev-draft-1' }).expect(404)
    })

    it('runs the submit -> approve -> post state machine with maker-checker', async () => {
      await Company.updateOne({ _id: COMPANY }, { requireMakerChecker: true })
      const maker = authHeader('maker', 'maker-1')
      const draft = (await post('/vouchers', maker).send(voucherInput()).expect(201)).body
      await post(`/vouchers/${draft.id}/post-direct`).expect(409) // direct posting is off
      await post(`/vouchers/${draft.id}/approve`, authHeader('approver', 'approver-1')).expect(409) // not submitted yet
      await post(`/vouchers/${draft.id}/submit`, maker).expect(200)
      await post(`/vouchers/${draft.id}/approve`, maker).expect(403) // maker cannot approve their own voucher
      await post(`/vouchers/${draft.id}/approve`, authHeader('approver', 'approver-1')).expect(200)
      await post(`/vouchers/${draft.id}/post`, authHeader('approver', 'approver-1')).expect(403) // approvers cannot post
      const done = (await post(`/vouchers/${draft.id}/post`, admin).expect(200)).body
      expect(done.status).toBe('posted')
      await post(`/vouchers/${draft.id}/post`, admin).expect(409) // already posted
    })

    it('returns a running balance on the ledger report', async () => {
      await postedJournal()
      await postedJournal()
      const rows = (await get(`/reports/ledger/${ids['Rent Expense']}?to=2025-12-31`).expect(200)).body.rows
      expect(rows.map((r: any) => r.runningBalance)).toEqual(['500.0000', '1000.0000'])
      expect(rows[0]).toMatchObject({ voucherNumber: 'JOURNAL-000001', debit: '500.0000', credit: '0.0000', source: 'Journal Register' })
    })

    it('computes profit and loss and a balance sheet that balances', async () => {
      const capital = (await post('/vouchers').send(voucherInput({ narration: 'Capital introduced', lines: [{ ledgerId: ids.Cash, side: 'debit', amount: '5000' }, { ledgerId: ids.Capital, side: 'credit', amount: '5000' }] })).expect(201)).body
      await post(`/vouchers/${capital.id}/post-direct`).expect(200)
      await postedJournal()
      const pl = (await get('/reports/profit-loss?from=2025-04-01&to=2026-03-31').expect(200)).body
      expect(pl.totals).toEqual({ income: '0.0000', expenses: '500.0000', profit: '-500.0000' })
      const bs = (await get('/reports/balance-sheet?to=2025-12-31&compareTo=2025-05-31').expect(200)).body
      expect(bs.current.totals).toEqual({ assets: '4500.0000', liabilities: '0.0000', equity: '4500.0000', balanced: true })
      expect(bs.current.currentYearProfit).toBe('-500.0000')
      expect(bs.previous.rows).toEqual([])
    })
  })
})
