import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { CreateBankPaymentSchema, CreatePurchaseInvoiceSchema, CreateVoucherSchema, BuyerInputSchema, InvoiceDraftSchema, IsoDateSchema, normalizeMatchText, ReportPeriodSchema, ReverseVoucherSchema } from '../shared/index.js'
import { allow } from '../auth/token.js'
import { Buyer, Company, Ledger } from '../models.js'
import { NotFoundError } from './errors.js'
import { ledgerDto } from './adminRoutes.js'
import { computeInvoice, type ComputeError } from '../services/compute.js'
import { listEntities, loadEntity } from '../services/entities.js'
import { balanceSheet, dashboard, ledgerReport, profitAndLoss, trialBalance } from './reports.js'
import { createVoucher, deleteDraftVoucher, getVoucher, listVouchers, postDirect, reverseVoucher, transitionVoucher, updateDraftVoucher } from './service.js'
import { cancelPurchaseInvoice, createPurchaseInvoice, getPurchaseInvoice, listPurchaseInvoices, postPurchaseInvoice, updatePurchaseInvoice } from './purchaseInvoices.js'
import { cancelBankPayment, createBankPayment, getBankPayment, listBankPayments, postBankPayment, setBankPaymentClearance, updateBankPayment } from './bankPayments.js'
import { cancelSalesInvoice, deleteInvoiceDraft, getInvoiceDraft, getSalesInvoice, issueSalesInvoice, listSalesInvoices, saveInvoiceDraft } from './salesInvoices.js'

// `requireActor` already ran in app.ts; every handler below assumes req.actor is set.
export const accountsRouter = Router()

/** Wraps an async handler so a throw reaches the error middleware. */
const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next: NextFunction) => { fn(req, res).catch(next) }
const co = (req: Request) => req.params.companyId
const maker = allow('administrator', 'accountant', 'maker', 'migration_operator')
const poster = allow('administrator', 'accountant')
const reason = (req: Request) => (typeof req.body?.reason === 'string' ? req.body.reason : undefined)

accountsRouter.get('/companies', h(async (_req, res) => {
  const companies = await Company.find().sort({ legalName: 1 }).lean()
  res.json(companies.map((c: any) => ({ id: c._id, legalName: c.legalName, gstin: c.gstin ?? null, pan: c.pan ?? null, reportingCurrency: c.reportingCurrency, booksBeginningDate: c.booksBeginningDate })))
}))

accountsRouter.get('/companies/:companyId/ledgers', h(async (req, res) => {
  const ledgers = await Ledger.find({ companyId: co(req) }).sort({ code: 1, name: 1 }).lean()
  res.json(ledgers.map(ledgerDto))
}))

// --- saved buyers (matched to Excel file names by the bulk invoice page) -----

const buyerDto = (b: any) => ({ id: b._id, name: b.name, address: b.address, gstin: b.gstin, stateName: b.stateName, stateCode: b.stateCode, matchKeys: b.matchKeys })
const buyerDoc = (body: unknown) => {
  const b = BuyerInputSchema.parse(body)
  return { ...b, nameLower: b.name.toLowerCase(), gstin: b.gstin.toUpperCase(), matchKeys: [...new Set(b.matchKeys.map(normalizeMatchText).filter(Boolean))] }
}
accountsRouter.get('/buyers', h(async (_req, res) => { res.json((await Buyer.find().sort({ nameLower: 1 }).lean()).map(buyerDto)) }))
accountsRouter.post('/buyers', maker, h(async (req, res) => { res.status(201).json(buyerDto((await Buyer.create(buyerDoc(req.body))).toObject())) }))
accountsRouter.put('/buyers/:id', maker, h(async (req, res) => {
  const b = await Buyer.findOneAndUpdate({ _id: req.params.id }, { $set: buyerDoc(req.body) }, { new: true }).lean()
  if (!b) throw new NotFoundError('Buyer not found')
  res.json(buyerDto(b))
}))
accountsRouter.delete('/buyers/:id', maker, h(async (req, res) => { await Buyer.deleteOne({ _id: req.params.id }); res.status(204).end() }))

// --- vouchers ---------------------------------------------------------------

accountsRouter.get('/companies/:companyId/vouchers', h(async (req, res) => {
  res.json(await listVouchers(co(req), typeof req.query.type === 'string' ? req.query.type : undefined))
}))
accountsRouter.post('/companies/:companyId/vouchers', maker, h(async (req, res) => {
  res.status(201).json(await createVoucher(CreateVoucherSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
accountsRouter.get('/companies/:companyId/vouchers/:voucherId', h(async (req, res) => { res.json(await getVoucher(co(req), req.params.voucherId)) }))
accountsRouter.put('/companies/:companyId/vouchers/:voucherId', maker, h(async (req, res) => {
  res.json(await updateDraftVoucher(co(req), req.params.voucherId, CreateVoucherSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
accountsRouter.post('/companies/:companyId/vouchers/:voucherId/cancel', maker, h(async (req, res) => {
  await deleteDraftVoucher(co(req), req.params.voucherId, req.actor!)
  res.status(204).end()
}))
for (const action of ['submit', 'approve', 'post'] as const) {
  accountsRouter.post(`/companies/:companyId/vouchers/:voucherId/${action}`, h(async (req, res) => { res.json(await transitionVoucher(co(req), req.params.voucherId, action, req.actor!)) }))
}
// Submit + approve + post in one call. Only allowed when the company has maker-checker switched off.
accountsRouter.post('/companies/:companyId/vouchers/:voucherId/post-direct', poster, h(async (req, res) => { res.json(await postDirect(co(req), req.params.voucherId, req.actor!)) }))
accountsRouter.post('/companies/:companyId/vouchers/:voucherId/reverse', poster, h(async (req, res) => {
  const input = ReverseVoucherSchema.parse(req.body)
  res.status(201).json(await reverseVoucher(co(req), req.params.voucherId, input.reversalDate, input.idempotencyKey, input.reason, req.actor!))
}))

// --- reports ----------------------------------------------------------------

accountsRouter.get('/companies/:companyId/reports/trial-balance', h(async (req, res) => { res.json(await trialBalance(co(req), ReportPeriodSchema.parse(req.query).to)) }))
accountsRouter.get('/companies/:companyId/reports/ledger/:ledgerId', h(async (req, res) => {
  const period = ReportPeriodSchema.parse(req.query)
  res.json(await ledgerReport(co(req), req.params.ledgerId, period.from, period.to))
}))
accountsRouter.get('/companies/:companyId/reports/profit-loss', h(async (req, res) => { const p = ReportPeriodSchema.parse(req.query); res.json(await profitAndLoss(co(req), p.from, p.to)) }))
accountsRouter.get('/companies/:companyId/reports/balance-sheet', h(async (req, res) => {
  const compareTo = typeof req.query.compareTo === 'string' ? IsoDateSchema.parse(req.query.compareTo) : undefined
  res.json(await balanceSheet(co(req), ReportPeriodSchema.parse(req.query).to, compareTo))
}))
accountsRouter.get('/companies/:companyId/reports/dashboard', h(async (req, res) => {
  const asOf = typeof req.query.asOf === 'string' ? IsoDateSchema.parse(req.query.asOf) : new Date().toISOString().slice(0, 10)
  res.json(await dashboard(co(req), asOf))
}))

// --- purchase invoices ------------------------------------------------------

accountsRouter.get('/companies/:companyId/purchase-invoices', h(async (req, res) => { res.json(await listPurchaseInvoices(co(req))) }))
accountsRouter.get('/companies/:companyId/purchase-invoices/:id', h(async (req, res) => { res.json(await getPurchaseInvoice(co(req), req.params.id)) }))
accountsRouter.post('/companies/:companyId/purchase-invoices', maker, h(async (req, res) => {
  res.status(201).json(await createPurchaseInvoice(CreatePurchaseInvoiceSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
accountsRouter.put('/companies/:companyId/purchase-invoices/:id', maker, h(async (req, res) => {
  res.json(await updatePurchaseInvoice(co(req), req.params.id, CreatePurchaseInvoiceSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
accountsRouter.post('/companies/:companyId/purchase-invoices/:id/post', poster, h(async (req, res) => { res.json(await postPurchaseInvoice(co(req), req.params.id, req.actor!)) }))
accountsRouter.post('/companies/:companyId/purchase-invoices/:id/cancel', poster, h(async (req, res) => { res.json(await cancelPurchaseInvoice(co(req), req.params.id, req.actor!, reason(req))) }))

// --- bank payments ----------------------------------------------------------

accountsRouter.get('/companies/:companyId/bank-payments', h(async (req, res) => { res.json(await listBankPayments(co(req))) }))
accountsRouter.get('/companies/:companyId/bank-payments/:id', h(async (req, res) => { res.json(await getBankPayment(co(req), req.params.id)) }))
accountsRouter.post('/companies/:companyId/bank-payments', maker, h(async (req, res) => {
  res.status(201).json(await createBankPayment(CreateBankPaymentSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
accountsRouter.put('/companies/:companyId/bank-payments/:id', maker, h(async (req, res) => {
  res.json(await updateBankPayment(co(req), req.params.id, CreateBankPaymentSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
accountsRouter.post('/companies/:companyId/bank-payments/:id/post', poster, h(async (req, res) => { res.json(await postBankPayment(co(req), req.params.id, req.actor!)) }))
accountsRouter.post('/companies/:companyId/bank-payments/:id/cancel', poster, h(async (req, res) => { res.json(await cancelBankPayment(co(req), req.params.id, req.actor!, reason(req))) }))
accountsRouter.patch('/companies/:companyId/bank-payments/:id/clearance', allow('administrator', 'accountant', 'maker'), h(async (req, res) => {
  const clearance = z.enum(['Pending', 'Cleared']).parse(req.body?.clearance)
  res.json(await setBankPaymentClearance(co(req), req.params.id, clearance, req.actor!))
}))

// --- sale invoices ----------------------------------------------------------

accountsRouter.get('/entities', h(async (_req, res) => { res.json(await listEntities()) }))

accountsRouter.post('/invoices/compute', h(async (req, res) => {
  const parsed = InvoiceDraftSchema.safeParse(req.body)
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid invoice draft', issues: parsed.error.issues })
  try {
    res.json(computeInvoice(parsed.data, await loadEntity(parsed.data.sellerId)))
  } catch (err) {
    const e = err as ComputeError
    if (e && typeof e.status === 'number') return void res.status(e.status).json({ error: e.message })
    throw err
  }
}))

accountsRouter.get('/invoices', h(async (req, res) => { res.json(await listSalesInvoices(typeof req.query.companyId === 'string' ? req.query.companyId : undefined)) }))
accountsRouter.get('/invoices/:id', h(async (req, res) => { res.json(await getSalesInvoice(z.string().min(1).parse(req.query.companyId), req.params.id)) }))
accountsRouter.post('/invoices', poster, h(async (req, res) => { res.status(201).json(await issueSalesInvoice(InvoiceDraftSchema.parse(req.body), req.actor!)) }))
accountsRouter.post('/invoices/:id/cancel', poster, h(async (req, res) => {
  res.json(await cancelSalesInvoice(z.string().min(1).parse(req.body?.companyId), req.params.id, req.actor!, reason(req)))
}))

// --- per-user autosaved sale invoice draft ----------------------------------

accountsRouter.get('/invoice-draft', h(async (req, res) => { res.json({ draft: await getInvoiceDraft(req.actor!.id) }) }))
accountsRouter.put('/invoice-draft', h(async (req, res) => { await saveInvoiceDraft(req.actor!.id, req.body); res.status(204).end() }))
accountsRouter.delete('/invoice-draft', h(async (req, res) => { await deleteInvoiceDraft(req.actor!.id); res.status(204).end() }))
