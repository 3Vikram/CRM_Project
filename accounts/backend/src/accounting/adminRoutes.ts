// Admin / reporting endpoints: chart of accounts, books & periods, activity log, GST summary. Mounted in app.ts.
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { AccountNatureSchema, CurrentClassificationSchema, IsoDateSchema } from '../shared/index.js'
import { purchaseInvoiceTotals } from '../shared/index.js'
import { allow } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { AuditEvent, BankPayment, Company, FinancialYear, Ledger, PeriodLock, PurchaseInvoice, SalesInvoice, User, Voucher } from '../models.js'
import { AccountingError, ConflictError, NotFoundError } from './errors.js'
import { gstSummary } from './gstSummary.js'
import { CreditNote } from './creditNoteModel.js'
import { audit } from './service.js'

export const adminRouter = Router()
const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next: NextFunction) => { fn(req, res).catch(next) }
const co = (req: Request) => req.params.companyId
const manager = allow('administrator', 'accountant')
const admin = allow('administrator')
const unprocessable = (message: string, code: string) => new AccountingError(message, 422, code)
const needReason = (body: unknown) => z.object({ reason: z.string().trim().min(1, 'A reason is required').max(500) }).parse(body).reason

// --- chart of accounts -------------------------------------------------------

/** Ledgers that posting code looks up by name (findLedgerIdByName) or that hold cash/bank: they can't be renamed, deactivated or change nature. */
export const SYSTEM_LEDGERS = ['Accounts Payable', 'Accounts Receivable', 'Input GST', 'Output GST', 'Other Expenses', 'Other Income', 'Sales Income', 'Cash', 'Main Bank']

export const ledgerDto = (l: any) => ({
  id: l._id, companyId: l.companyId, code: l.code, name: l.name, nature: l.nature, currentClassification: l.currentClassification, active: l.active,
  openingBalanceEligible: l.openingBalanceEligible, billWise: l.billWise, scheduleIIIMap: l.scheduleIIIMap || null, system: SYSTEM_LEDGERS.includes(l.name),
})

const LedgerFields = z.object({
  code: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(120), nature: AccountNatureSchema,
  currentClassification: CurrentClassificationSchema, scheduleIIIMap: z.string().trim().max(120), billWise: z.boolean(), openingBalanceEligible: z.boolean(),
})
const CreateLedger = LedgerFields.partial().required({ code: true, name: true, nature: true })
const UpdateLedger = LedgerFields.partial().extend({ active: z.boolean().optional() })

adminRouter.post('/companies/:companyId/ledgers', manager, h(async (req, res) => {
  const input = CreateLedger.parse(req.body)
  const created = await withTransaction(async (s) => {
    if (!(await Company.exists({ _id: co(req) }).session(s))) throw new NotFoundError('Company not found')
    const [l] = await Ledger.create([{ currentClassification: 'not_applicable', billWise: false, openingBalanceEligible: false, ...input, scheduleIIIMap: input.scheduleIIIMap || undefined, companyId: co(req) }], { session: s })
    await audit(s, co(req), req.actor!.id, 'ledger.created', l._id, { code: l.code, name: l.name, nature: l.nature }, 'ledger')
    return l.toObject()
  })
  res.status(201).json(ledgerDto(created))
}))

adminRouter.put('/companies/:companyId/ledgers/:id', manager, h(async (req, res) => {
  const input = UpdateLedger.parse(req.body)
  const out = await withTransaction(async (s) => {
    const companyId = co(req), id = req.params.id
    const cur = await Ledger.findOne({ _id: id, companyId }).session(s).lean()
    if (!cur) throw new NotFoundError('Ledger not found')
    const system = SYSTEM_LEDGERS.includes(cur.name)
    const renamed = input.name !== undefined && input.name !== cur.name, natureChanged = input.nature !== undefined && input.nature !== cur.nature
    const deactivating = input.active === false && cur.active
    if (system && renamed) throw unprocessable(`"${cur.name}" is a system ledger used by automatic posting and cannot be renamed`, 'SYSTEM_LEDGER')
    if (system && natureChanged) throw unprocessable(`"${cur.name}" is a system ledger and its nature cannot be changed`, 'SYSTEM_LEDGER')
    if (system && deactivating) throw unprocessable(`"${cur.name}" is a system ledger used by automatic posting and cannot be deactivated`, 'SYSTEM_LEDGER')
    if (natureChanged && await Voucher.exists({ companyId, status: 'posted', 'lines.ledgerId': id }).session(s)) throw unprocessable('This ledger has posted entries, so its nature cannot be changed', 'LEDGER_HAS_ACTIVITY')
    if (deactivating) {
      const [t] = await Voucher.aggregate([{ $match: { companyId, status: 'posted', 'lines.ledgerId': id } }, { $unwind: '$lines' }, { $match: { 'lines.ledgerId': id } }, { $group: { _id: null, balance: { $sum: { $subtract: ['$lines.debit', '$lines.credit'] } } } }]).session(s)
      if (t && t.balance !== 0) throw unprocessable('This ledger has a non-zero balance; clear it before deactivating', 'LEDGER_HAS_BALANCE')
    }
    const { active, ...fields } = input
    const changes: Record<string, [unknown, unknown]> = {}
    for (const [k, v] of Object.entries(fields)) { const old = cur[k] ?? (k === 'scheduleIIIMap' ? '' : undefined); if (v !== old) changes[k] = [old ?? null, v] }
    const set: Record<string, unknown> = { ...Object.fromEntries(Object.entries(changes).map(([k, [, v]]) => [k, v])) }
    if (active !== undefined && active !== cur.active) set.active = active
    if ('scheduleIIIMap' in set && !set.scheduleIIIMap) set.scheduleIIIMap = null
    if (!Object.keys(set).length) return cur
    const updated = await Ledger.findOneAndUpdate({ _id: id, companyId }, { $set: set }, { new: true, session: s }).lean()
    if (Object.keys(changes).length) await audit(s, companyId, req.actor!.id, 'ledger.updated', id, { name: cur.name, changes }, 'ledger')
    if (set.active !== undefined) await audit(s, companyId, req.actor!.id, set.active ? 'ledger.reactivated' : 'ledger.deactivated', id, { name: cur.name }, 'ledger')
    return updated
  })
  res.json(ledgerDto(out))
}))

// --- books & periods ---------------------------------------------------------

const lockDto = (l: any) => ({ id: l._id, lockedThrough: l.lockedThrough, reason: l.reason, lockedBy: l.lockedBy, lockedAt: l.createdAt, reopenedAt: l.reopenedAt ?? null, reopenedBy: l.reopenedBy ?? null, reopenReason: l.reopenReason ?? null })
const yearDto = (y: any) => ({ id: y._id, name: y.name, startsOn: y.startsOn, endsOn: y.endsOn, closedAt: y.closedAt ?? null })
const activeLock = (companyId: string, s?: any) => PeriodLock.findOne({ companyId, reopenedAt: null }).sort({ lockedThrough: -1, createdAt: -1 }).session(s ?? null).lean()

adminRouter.get('/companies/:companyId/periods', h(async (req, res) => {
  const company = await Company.findById(co(req)).lean()
  if (!company) throw new NotFoundError('Company not found')
  const [years, locks, current] = await Promise.all([FinancialYear.find({ companyId: co(req) }).sort({ startsOn: 1 }).lean(), PeriodLock.find({ companyId: co(req) }).sort({ createdAt: -1 }).lean(), activeLock(co(req))])
  res.json({ requireMakerChecker: company.requireMakerChecker ?? true, financialYears: years.map(yearDto), currentLock: current ? lockDto(current) : null, locks: locks.map(lockDto) })
}))

adminRouter.post('/companies/:companyId/periods/lock', admin, h(async (req, res) => {
  const { lockedThrough } = z.object({ lockedThrough: IsoDateSchema }).parse(req.body)
  const reason = needReason(req.body)
  const lock = await withTransaction(async (s) => {
    const cur = await activeLock(co(req), s)
    if (cur && lockedThrough < cur.lockedThrough) throw unprocessable(`Books are already locked through ${cur.lockedThrough}; reopen the lock to move it earlier`, 'LOCK_BEFORE_CURRENT')
    const [l] = await PeriodLock.create([{ companyId: co(req), lockedThrough, reason, lockedBy: req.actor!.id }], { session: s })
    await audit(s, co(req), req.actor!.id, 'period.locked', l._id, { lockedThrough, reason }, 'period_lock')
    return l.toObject()
  })
  res.status(201).json(lockDto(lock))
}))

adminRouter.post('/companies/:companyId/periods/reopen', admin, h(async (req, res) => {
  const reopenReason = needReason(req.body)
  const lock = await withTransaction(async (s) => {
    const cur = await activeLock(co(req), s)
    if (!cur) throw new ConflictError('The books are not locked')
    const l = await PeriodLock.findOneAndUpdate({ _id: cur._id, reopenedAt: null }, { $set: { reopenedAt: new Date(), reopenedBy: req.actor!.id, reopenReason } }, { new: true, session: s }).lean()
    if (!l) throw new ConflictError('The lock changed while reopening; try again')
    await audit(s, co(req), req.actor!.id, 'period.reopened', l._id, { lockedThrough: l.lockedThrough, reason: reopenReason }, 'period_lock')
    return l
  })
  res.json(lockDto(lock))
}))

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

adminRouter.post('/companies/:companyId/financial-years/:id/close', admin, h(async (req, res) => {
  const year = await withTransaction(async (s) => {
    const companyId = co(req)
    const y = await FinancialYear.findOne({ _id: req.params.id, companyId }).session(s).lean()
    if (!y) throw new NotFoundError('Financial year not found')
    if (y.closedAt) throw new ConflictError(`Financial year ${y.name} is already closed`)
    // ponytail: drafts created between this check and commit aren't blocked by a lock; posting into the closed year still fails in validatePostingContext
    const inYear = (field: string) => ({ companyId, status: 'draft', [field]: { $gte: y.startsOn, $lte: y.endsOn } })
    const [vouchers, invoices, payments] = await Promise.all([Voucher.countDocuments({ companyId, status: { $in: ['draft', 'submitted', 'approved'] }, voucherDate: { $gte: y.startsOn, $lte: y.endsOn } }).session(s), PurchaseInvoice.countDocuments(inYear('invoiceDate')).session(s), BankPayment.countDocuments(inYear('paymentDate')).session(s)])
    if (vouchers + invoices + payments) throw unprocessable(`Financial year ${y.name} still has ${plural(vouchers, 'unposted voucher')}, ${plural(invoices, 'draft purchase invoice')} and ${plural(payments, 'draft bank payment')}; post or delete them first`, 'FY_HAS_DRAFTS')
    const closed = await FinancialYear.findOneAndUpdate({ _id: y._id, closedAt: null }, { $set: { closedAt: new Date() } }, { new: true, session: s }).lean()
    if (!closed) throw new ConflictError('Financial year changed while closing; try again')
    await audit(s, companyId, req.actor!.id, 'financial_year.closed', y._id, { name: y.name }, 'financial_year')
    return closed
  })
  res.json(yearDto(year))
}))

adminRouter.post('/companies/:companyId/financial-years/:id/reopen', admin, h(async (req, res) => {
  const reason = needReason(req.body)
  const year = await withTransaction(async (s) => {
    const y = await FinancialYear.findOneAndUpdate({ _id: req.params.id, companyId: co(req), closedAt: { $ne: null } }, { $set: { closedAt: null } }, { new: false, session: s }).lean()
    if (!y) {
      const exists = await FinancialYear.exists({ _id: req.params.id, companyId: co(req) }).session(s)
      throw exists ? new ConflictError('Financial year is not closed') : new NotFoundError('Financial year not found')
    }
    await audit(s, co(req), req.actor!.id, 'financial_year.reopened', y._id, { name: y.name, reason }, 'financial_year')
    return { ...y, closedAt: null }
  })
  res.json(yearDto(year))
}))

// --- activity log ------------------------------------------------------------

const ENTITY_LABEL: Record<string, string> = { sales_invoice: 'Sale invoice', purchase_invoice: 'Purchase invoice', bank_payment: 'Bank payment', voucher: 'Voucher', ledger: 'Ledger', period: 'Period', financial_year: 'Financial year' }
/** 'sales_invoice.cancelled' -> 'Sale invoice cancelled'. */
export function actionLabel(action: string): string {
  const [entity, ...rest] = action.split('.')
  const noun = ENTITY_LABEL[entity] ?? entity.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())
  return [noun, ...rest.map((v) => v.replaceAll('_', ' '))].join(' ')
}
/** One short line from the metadata: scalar values as `key: value`, nested objects as a count of fields. */
export function summarize(metadata: unknown): string {
  if (!metadata || typeof metadata !== 'object') return ''
  const text = Object.entries(metadata).map(([k, v]) => `${k}: ${v !== null && typeof v === 'object' ? (k === 'changes' ? Object.keys(v).join(', ') : JSON.stringify(v)) : v}`).join(' · ')
  return text.length > 140 ? `${text.slice(0, 137)}…` : text
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PAGE_SIZE = 50

adminRouter.get('/companies/:companyId/activity', allow('administrator', 'accountant', 'auditor', 'read_only_management'), h(async (req, res) => {
  const q = z.object({
    page: z.coerce.number().int().min(1).default(1), entityType: z.string().max(60).optional(), action: z.string().max(80).optional(), entityId: z.string().max(80).optional(),
    from: IsoDateSchema.optional(), to: IsoDateSchema.optional(), actor: z.string().max(100).optional(),
  }).parse(req.query)
  const filter: Record<string, any> = { companyId: co(req) }
  if (q.entityType) filter.entityType = q.entityType
  if (q.action) filter.action = { $regex: `^${esc(q.action)}` }
  if (q.entityId) filter.entityId = { $regex: esc(q.entityId), $options: 'i' }
  if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: new Date(`${q.from}T00:00:00.000Z`) } : {}), ...(q.to ? { $lt: new Date(Date.parse(`${q.to}T00:00:00.000Z`) + 86_400_000) } : {}) }
  if (q.actor) {
    const rx = { $regex: esc(q.actor), $options: 'i' }
    const users = await User.find({ $or: [{ name: rx }, { email: rx }] }, '_id').lean()
    filter.$or = [{ actorId: { $in: users.map((u: any) => u._id) } }, { actorId: rx }]
  }
  const [total, events, entityTypes] = await Promise.all([AuditEvent.countDocuments(filter), AuditEvent.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(), AuditEvent.distinct('entityType', { companyId: co(req) })])
  const users = await User.find({ _id: { $in: [...new Set(events.map((e: any) => e.actorId))] } }, 'name email').lean()
  const byId = new Map<string, any>(users.map((u: any) => [u._id, u]))
  res.json({
    page: q.page, pageSize: PAGE_SIZE, total, entityTypes: entityTypes.sort(),
    items: events.map((e: any) => ({
      id: String(e._id), at: e.createdAt, actorId: e.actorId, actorName: byId.get(e.actorId)?.name ?? null, actorEmail: byId.get(e.actorId)?.email ?? null,
      action: e.action, actionLabel: actionLabel(e.action), entityType: e.entityType, entityId: e.entityId, summary: summarize(e.metadata),
    })),
  })
}))

// --- GST summary -------------------------------------------------------------

adminRouter.get('/companies/:companyId/reports/gst-summary', h(async (req, res) => {
  const { from, to } = z.object({ from: IsoDateSchema, to: IsoDateSchema }).refine((v) => v.from <= v.to, 'from must not be after to').parse(req.query)
  const range = { $gte: from, $lte: to }
  const [invoices, purchases, notes] = await Promise.all([
    SalesInvoice.find({ companyId: co(req), status: 'issued', invoiceDate: range }, 'invoiceDate computed.taxableTotal computed.cgst computed.sgst computed.igst').lean(),
    PurchaseInvoice.find({ companyId: co(req), status: 'posted', invoiceDate: range }, 'invoiceDate lines taxMode').lean(),
    CreditNote.find({ companyId: co(req), status: 'posted', noteDate: range }, 'noteDate taxableAmount cgstAmount sgstAmount igstAmount').lean(),
  ])
  // posted credit notes reduce outward supplies in the month they are dated (as negative sales)
  const neg = (minor: number) => ({ amount: -minor / 10_000 })
  const sales = [...invoices, ...notes.map((n: any) => ({ invoiceDate: n.noteDate, computed: { taxableTotal: -n.taxableAmount / 10_000, cgst: neg(n.cgstAmount), sgst: neg(n.sgstAmount), igst: neg(n.igstAmount) } }))]
  res.json({ companyId: co(req), ...gstSummary(sales, purchases.map((p: any) => ({ invoiceDate: p.invoiceDate, totals: purchaseInvoiceTotals(p.lines, p.taxMode) })), from, to) })
}))
