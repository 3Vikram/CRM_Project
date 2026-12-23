import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { AuditEvent, FinancialYear, Ledger, User } from '../models.js'
import { CHART } from '../seedData.js'
import { authHeader, closeTestDb, ledgerIds, resetBusinessData, useTestDb } from '../testUtils/db.js'
import { actionLabel } from './adminRoutes.js'

describe('Admin features against a real database', () => {
  const app = createApp()
  const COMPANY = '3vikram'
  const base = `/api/accounts/companies/${COMPANY}`
  const admin = authHeader('administrator')
  let ids: Record<string, string> = {}

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(async () => {
    await resetBusinessData()
    // tests here create ledgers, lock periods and close years; put the seed back
    await Ledger.deleteMany({ code: { $nin: CHART.map((c) => c[0]) } })
    await Ledger.updateMany({}, { active: true })
    await FinancialYear.updateMany({}, { closedAt: null })
    ids = await ledgerIds(COMPANY)
  })

  const post = (path: string, auth = admin) => request(app).post(`${base}${path}`).set('Authorization', auth)
  const put = (path: string, auth = admin) => request(app).put(`${base}${path}`).set('Authorization', auth)
  const get = (path: string, auth = admin) => request(app).get(`${base}${path}`).set('Authorization', auth)
  const invoice = (overrides: Record<string, unknown> = {}) => ({
    number: 'PI-1', vendor: 'Acme', vendorInvoiceNumber: 'A-1', invoiceDate: '2025-06-15', taxMode: 'intra', notes: '',
    lines: [{ description: 'Paper', quantity: 10, rate: 50, gstRate: 18, ledgerId: ids.Purchases }], ...overrides,
  })
  const createInvoice = async (overrides = {}) => (await post('/purchase-invoices').send(invoice(overrides)).expect(201)).body
  const postedInvoice = async (overrides = {}) => { const i = await createInvoice(overrides); await post(`/purchase-invoices/${i.id}/post`).expect(200); return i }
  const newLedger = (over: Record<string, unknown> = {}) => ({ code: '5900', name: 'Test Expense', nature: 'expense', scheduleIIIMap: 'Other expenses', ...over })

  describe('chart of accounts', () => {
    it('creates a ledger, audits it, and refuses a duplicate code or name with 409', async () => {
      const res = await post('/ledgers', authHeader('accountant')).send(newLedger()).expect(201)
      expect(res.body).toMatchObject({ code: '5900', nature: 'expense', active: true, system: false, billWise: false })
      expect(await AuditEvent.countDocuments({ entityType: 'ledger', entityId: res.body.id, action: 'ledger.created' })).toBe(1)
      await post('/ledgers').send(newLedger({ name: 'Another' })).expect(409)
      await post('/ledgers').send(newLedger({ code: '5901' })).expect(409)
    })

    it('forbids makers and auditors from creating or editing ledgers', async () => {
      for (const role of ['maker', 'auditor', 'approver'] as const) {
        await post('/ledgers', authHeader(role)).send(newLedger()).expect(403)
        await put(`/ledgers/${ids.Purchases}`, authHeader(role)).send({ scheduleIIIMap: 'x' }).expect(403)
      }
    })

    it('edits a ledger, deactivates and reactivates it, auditing each change', async () => {
      const { id } = (await post('/ledgers').send(newLedger()).expect(201)).body
      expect((await put(`/ledgers/${id}`).send({ name: 'Renamed', billWise: true }).expect(200)).body).toMatchObject({ name: 'Renamed', billWise: true })
      expect((await put(`/ledgers/${id}`).send({ active: false }).expect(200)).body.active).toBe(false)
      expect((await put(`/ledgers/${id}`).send({ active: true }).expect(200)).body.active).toBe(true)
      const actions = (await AuditEvent.find({ entityId: id }).lean()).map((e: any) => e.action).sort()
      expect(actions).toEqual(['ledger.created', 'ledger.deactivated', 'ledger.reactivated', 'ledger.updated'])
      await put(`/ledgers/${id}`).send({ code: '5001' }).expect(200)
      await put('/ledgers/does-not-exist').send({ name: 'x' }).expect(404)
    })

    it('refuses to rename, deactivate or change the nature of a system ledger (422)', async () => {
      for (const name of ['Cash', 'Main Bank', 'Accounts Payable', 'Accounts Receivable', 'Input GST', 'Output GST', 'Other Expenses', 'Other Income', 'Sales Income']) {
        const res = await put(`/ledgers/${ids[name]}`).send({ name: `${name} 2` }).expect(422)
        expect(res.body.code).toBe('SYSTEM_LEDGER')
        await put(`/ledgers/${ids[name]}`).send({ active: false }).expect(422)
        await put(`/ledgers/${ids[name]}`).send({ nature: 'equity' }).expect(422)
      }
      // harmless edits and a same-name save are fine
      await put(`/ledgers/${ids.Cash}`).send({ name: 'Cash', scheduleIIIMap: 'Cash and cash equivalents' }).expect(200)
      expect((await get('/ledgers')).body.find((l: any) => l.name === 'Cash').system).toBe(true)
    })

    it('refuses to change the nature of a ledger with posted activity, and to deactivate one with a balance', async () => {
      await postedInvoice()
      const nature = await put(`/ledgers/${ids.Purchases}`).send({ nature: 'asset' }).expect(422)
      expect(nature.body.code).toBe('LEDGER_HAS_ACTIVITY')
      const off = await put(`/ledgers/${ids.Purchases}`).send({ active: false }).expect(422)
      expect(off.body.code).toBe('LEDGER_HAS_BALANCE')
      // a ledger with no activity can change nature
      const { id } = (await post('/ledgers').send(newLedger()).expect(201)).body
      await put(`/ledgers/${id}`).send({ nature: 'asset' }).expect(200)
    })

    it('allows deactivating a ledger whose activity nets to zero', async () => {
      const { id: pid } = await postedInvoice()
      await post(`/purchase-invoices/${pid}/cancel`).send({ reason: 'oops' }).expect(200)
      expect((await put(`/ledgers/${ids.Purchases}`).send({ active: false }).expect(200)).body.active).toBe(false)
    })
  })

  describe('books and periods', () => {
    it('locks books, blocks posting into the locked period with 423, then reopens', async () => {
      const inv = await createInvoice()
      await post('/periods/lock', authHeader('accountant')).send({ lockedThrough: '2025-06-30', reason: 'June close' }).expect(403)
      await post('/periods/lock').send({ lockedThrough: '2025-06-30' }).expect(400) // reason required
      const lock = (await post('/periods/lock').send({ lockedThrough: '2025-06-30', reason: 'June close' }).expect(201)).body
      expect(lock).toMatchObject({ lockedThrough: '2025-06-30', reopenedAt: null })
      expect((await post(`/purchase-invoices/${inv.id}/post`).expect(423)).body.code).toBe('PERIOD_LOCKED')

      await post('/periods/lock').send({ lockedThrough: '2025-05-31', reason: 'earlier' }).expect(422) // can't move earlier
      await post('/periods/lock').send({ lockedThrough: '2025-07-31', reason: 'July close' }).expect(201)
      const periods = (await get('/periods').expect(200)).body
      expect(periods.currentLock.lockedThrough).toBe('2025-07-31')
      expect(periods.locks).toHaveLength(2)
      expect(periods.requireMakerChecker).toBe(false)

      await post('/periods/reopen').send({ reason: 'x' }).set('Authorization', authHeader('accountant')).expect(403)
      await post('/periods/reopen').send({}).expect(400)
      const reopened = (await post('/periods/reopen').send({ reason: 'late bill' }).expect(200)).body
      expect(reopened).toMatchObject({ reopenReason: 'late bill', reopenedBy: 'test-administrator' })
      expect((await get('/periods')).body.currentLock.lockedThrough).toBe('2025-06-30') // previous lock applies again
      await post('/periods/reopen').send({ reason: 'again' }).expect(200)
      await post('/periods/reopen').send({ reason: 'none left' }).expect(409)
      await post(`/purchase-invoices/${inv.id}/post`).expect(200)
      const actions = (await AuditEvent.find({ entityType: 'period_lock' }).lean()).map((e: any) => e.action)
      expect(actions.filter((a: string) => a === 'period.locked')).toHaveLength(2)
      expect(actions.filter((a: string) => a === 'period.reopened')).toHaveLength(2)
    })

    it('refuses to close a year with drafts (reporting counts), closes it, blocks posting with 422, and reopens it', async () => {
      const year = (await get('/periods')).body.financialYears.find((y: any) => y.name === '2025-26')
      const inv = await createInvoice()
      const refused = await post(`/financial-years/${year.id}/close`).expect(422)
      expect(refused.body.code).toBe('FY_HAS_DRAFTS')
      expect(refused.body.error).toContain('1 draft purchase invoice')
      expect(refused.body.error).toContain('0 unposted vouchers')

      await post(`/purchase-invoices/${inv.id}/cancel`).send({}).expect(200) // cancelled, not draft any more
      await post(`/financial-years/${year.id}/close`, authHeader('accountant')).expect(403)
      expect((await post(`/financial-years/${year.id}/close`).expect(200)).body.closedAt).toBeTruthy()
      await post(`/financial-years/${year.id}/close`).expect(409)

      const next = await createInvoice({ number: 'PI-2', vendorInvoiceNumber: 'A-2' })
      expect((await post(`/purchase-invoices/${next.id}/post`).expect(422)).body.code).toBe('FINANCIAL_YEAR_CLOSED')

      await post(`/financial-years/${year.id}/reopen`).send({}).expect(400)
      expect((await post(`/financial-years/${year.id}/reopen`).send({ reason: 'audit adj' }).expect(200)).body.closedAt).toBeNull()
      await post(`/purchase-invoices/${next.id}/post`).expect(200)
      expect(await AuditEvent.countDocuments({ entityType: 'financial_year' })).toBe(2)
    })

    it('counts draft bank payments too', async () => {
      const year = (await get('/periods')).body.financialYears.find((y: any) => y.name === '2025-26')
      await post('/bank-payments').send({ number: 'BP-1', paymentDate: '2025-07-01', payee: 'Landlord', bankLedgerId: ids['Main Bank'], categoryLedgerId: ids['Rent Expense'], amount: 100 }).expect(201)
      expect((await post(`/financial-years/${year.id}/close`).expect(422)).body.error).toContain('1 draft bank payment')
    })
  })

  describe('activity log', () => {
    it('lists newest first with plain-words labels, actor names and filters', async () => {
      await User.create({ _id: 'u-ann', email: 'ann@example.com', name: 'Ann Accountant', passwordHash: 'x', role: 'accountant' })
      const a = await postedInvoice()
      await post('/ledgers', authHeader('accountant', 'u-ann')).send(newLedger()).expect(201)

      const all = (await get('/activity').expect(200)).body
      expect(all).toMatchObject({ page: 1, pageSize: 50 })
      expect(all.total).toBe(all.items.length)
      expect(all.items[0]).toMatchObject({ action: 'ledger.created', actionLabel: 'Ledger created', actorId: 'u-ann', actorName: 'Ann Accountant', actorEmail: 'ann@example.com', entityType: 'ledger' })
      expect(all.items.at(-1).actorName).toBeNull() // raw id for an unknown user
      expect(all.entityTypes).toEqual(expect.arrayContaining(['ledger', 'purchase_invoice', 'voucher']))

      const byType = (await get('/activity?entityType=purchase_invoice').expect(200)).body
      expect(byType.items.map((i: any) => i.action).sort()).toEqual(['purchase_invoice.created', 'purchase_invoice.posted'])
      expect(byType.items.find((i: any) => i.action === 'purchase_invoice.posted').actionLabel).toBe('Purchase invoice posted')
      expect((await get('/activity?action=voucher.').expect(200)).body.items.every((i: any) => i.action.startsWith('voucher.'))).toBe(true)
      expect((await get(`/activity?entityId=${a.id.slice(0, 8)}`).expect(200)).body.items.every((i: any) => i.entityId === a.id)).toBe(true)
      expect((await get('/activity?actor=ann').expect(200)).body.items).toHaveLength(1)
      expect((await get('/activity?actor=test-administrator').expect(200)).body.total).toBe(all.total - 1)
      const today = new Date().toISOString().slice(0, 10)
      expect((await get(`/activity?from=${today}&to=${today}`).expect(200)).body.total).toBe(all.total)
      expect((await get('/activity?from=2000-01-01&to=2000-01-31').expect(200)).body.total).toBe(0)
    })

    it('paginates 50 per page', async () => {
      await AuditEvent.insertMany(Array.from({ length: 120 }, (_, i) => ({ companyId: COMPANY, actorId: 'x', action: 'voucher.created', entityType: 'voucher', entityId: `v${i}` })))
      const p1 = (await get('/activity').expect(200)).body, p3 = (await get('/activity?page=3').expect(200)).body
      expect([p1.items.length, p1.total, p3.items.length]).toEqual([50, 120, 20])
    })

    it('is readable by administrator, accountant, auditor and read_only_management only', async () => {
      for (const role of ['administrator', 'accountant', 'auditor', 'read_only_management'] as const) await get('/activity', authHeader(role)).expect(200)
      for (const role of ['maker', 'approver', 'migration_operator'] as const) await get('/activity', authHeader(role)).expect(403)
    })

    it('words actions plainly', () => {
      expect(actionLabel('sales_invoice.cancelled')).toBe('Sale invoice cancelled')
      expect(actionLabel('bank_payment.clearance_changed')).toBe('Bank payment clearance changed')
      expect(actionLabel('voucher.self_approved')).toBe('Voucher self approved')
    })
  })

  describe('GST summary', () => {
    it('reports a known sale and purchase by month', async () => {
      await postedInvoice() // 10 x 50 = 500 taxable, 90 GST (45 + 45), June 2025
      await request(app).post('/api/accounts/invoices').set('Authorization', admin).send({
        sellerId: COMPANY, buyer: { name: 'Acme Buyer', address: 'Bengaluru', gstin: '29AAACF9405D1ZS', stateName: 'Karnataka', stateCode: '29' },
        shippingSameAsBilling: true, hsn: '997315', gstApplicable: true, gstRate: 18, taxType: 'CGST_SGST', roundOff: true, returnedBillingRate: 2500,
        invoiceNo: '3VT/GST/1', invoiceDate: '2025-06-20', billingMonth: { from: '2025-06-01', to: '2025-06-30' },
        lines: [{ rowRef: 1, make: 'DELL', model: 'X1', serial: 'S1', configuration: 'cfg', price: 1000, quantity: 1, isReturned: false, amount: 1000 }],
        toggles: { eInvoice: false, buyersOrder: false, dispatchDetails: false, lineDiscount: false, showRemarks: true, showDeclaration: true, showTc: true, showBank: true }, footer: {},
      }).expect(201)

      const r = (await get('/reports/gst-summary?from=2025-04-01&to=2026-03-31').expect(200)).body
      expect(r.rows).toHaveLength(12)
      expect(r.rows.find((x: any) => x.month === '2025-06')).toMatchObject({ outwardTaxable: 1000, outputCgst: 90, outputSgst: 90, outputIgst: 0, outputTax: 180, inwardTaxable: 500, inputCgst: 45, inputSgst: 45, inputTax: 90, netPayable: 90 })
      expect(r.totals).toMatchObject({ outwardTaxable: 1000, outputTax: 180, inputTax: 90, netPayable: 90 })
      expect((await get('/reports/gst-summary?from=2025-07-01&to=2026-03-31')).body.totals.netPayable).toBe(0)
      await get('/reports/gst-summary?from=2026-01-01&to=2025-01-01').expect(400)
      await get('/reports/gst-summary', authHeader('auditor')).expect(400)
    })
  })
})
