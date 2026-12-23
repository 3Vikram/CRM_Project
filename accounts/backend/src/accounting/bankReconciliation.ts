import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { IsoDateSchema } from '../shared/index.js'
import { allow, type Actor } from '../auth/token.js'
import { withTransaction } from '../db.js'
import { BankPayment, Ledger } from '../models.js'
import { AccountingError, NotFoundError } from './errors.js'
import { fromMinor } from './money.js'
import { Receipt } from './receiptModel.js'
import { audit } from './service.js'

// mounted under /api/accounts behind requireActor in app.ts
export const bankReconciliationRouter = Router()

const SOURCES = {
  bank_payment: { model: BankPayment, date: 'paymentDate', party: 'payee', direction: 'out', auditAction: 'bank_payment.clearance_changed' },
  receipt: { model: Receipt, date: 'receiptDate', party: 'payer', direction: 'in', auditAction: 'receipt.clearance_changed' },
} as const
type ItemType = keyof typeof SOURCES

async function assertBankLedger(companyId: string, bankLedgerId: string) {
  if (!(await Ledger.exists({ _id: bankLedgerId, companyId, nature: 'asset', scheduleIIIMap: 'Cash and cash equivalents' }))) {
    throw new AccountingError('Choose a cash or bank ledger of this company', 422, 'INVALID_LEDGER')
  }
}

/** Posted bank payments + receipts for one bank ledger in [from, to], newest last. */
export async function listBookItems(companyId: string, bankLedgerId: string, from: string, to: string) {
  await assertBankLedger(companyId, bankLedgerId)
  const rows = await Promise.all((Object.keys(SOURCES) as ItemType[]).map(async (type) => {
    const s = SOURCES[type]
    const docs = await s.model.find({ companyId, bankLedgerId, status: 'posted', [s.date]: { $gte: from, $lte: to } }).lean()
    return docs.map((d: any) => ({
      type, id: d._id, number: d.number, date: d[s.date], party: d[s.party], reference: d.reference ?? '',
      amount: fromMinor(d.amount), direction: s.direction, clearance: d.clearance,
    }))
  }))
  return rows.flat().sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number))
}

const ClearSchema = z.object({
  bankLedgerId: z.string().min(1),
  clearance: z.enum(['Pending', 'Cleared']),
  items: z.array(z.object({ type: z.enum(['bank_payment', 'receipt']), id: z.string().min(1) })).min(1).max(500),
})

/** All-or-nothing: every item must be a posted item of this company on this bank ledger, else nothing changes. */
export async function clearBookItems(companyId: string, input: z.infer<typeof ClearSchema>, actor: Actor) {
  await assertBankLedger(companyId, input.bankLedgerId)
  const items = [...new Map(input.items.map((i) => [`${i.type}:${i.id}`, i])).values()]
  return withTransaction(async (s) => {
    for (const { type, id } of items) {
      const src = SOURCES[type]
      const doc = await src.model.findOneAndUpdate({ _id: id, companyId, bankLedgerId: input.bankLedgerId, status: 'posted' }, { $set: { clearance: input.clearance } }, { session: s })
      if (!doc) throw new NotFoundError(`${type === 'receipt' ? 'Receipt' : 'Bank payment'} ${id} is not a posted item of this bank ledger`)
      await audit(s, companyId, actor.id, src.auditAction, id, { clearance: input.clearance, via: 'bank_reconciliation' }, type)
    }
    return { updated: items.length, clearance: input.clearance }
  })
}

const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next: NextFunction) => { fn(req, res).catch(next) }

bankReconciliationRouter.get('/companies/:companyId/bank-reconciliation/book-items', h(async (req, res) => {
  const q = z.object({ bankLedgerId: z.string().min(1), from: IsoDateSchema, to: IsoDateSchema }).parse(req.query)
  res.json(await listBookItems(req.params.companyId, q.bankLedgerId, q.from, q.to))
}))
bankReconciliationRouter.post('/companies/:companyId/bank-reconciliation/clear', allow('administrator', 'accountant', 'maker'), h(async (req, res) => {
  res.json(await clearBookItems(req.params.companyId, ClearSchema.parse(req.body), req.actor!))
}))
