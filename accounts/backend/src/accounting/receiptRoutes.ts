import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { CreateReceiptSchema } from '../shared/index.js'
import { allow } from '../auth/token.js'
import { cancelReceipt, createReceipt, getReceipt, listReceipts, postReceipt, setReceiptClearance, updateReceipt } from './receipts.js'

// mounted under /api/accounts behind requireActor in app.ts
export const receiptsRouter = Router()

const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next: NextFunction) => { fn(req, res).catch(next) }
const co = (req: Request) => req.params.companyId
const maker = allow('administrator', 'accountant', 'maker', 'migration_operator')
const poster = allow('administrator', 'accountant')

receiptsRouter.get('/companies/:companyId/receipts', h(async (req, res) => { res.json(await listReceipts(co(req))) }))
receiptsRouter.get('/companies/:companyId/receipts/:id', h(async (req, res) => { res.json(await getReceipt(co(req), req.params.id)) }))
receiptsRouter.post('/companies/:companyId/receipts', maker, h(async (req, res) => {
  res.status(201).json(await createReceipt(CreateReceiptSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
receiptsRouter.put('/companies/:companyId/receipts/:id', maker, h(async (req, res) => {
  res.json(await updateReceipt(co(req), req.params.id, CreateReceiptSchema.parse({ ...req.body, companyId: co(req) }), req.actor!))
}))
receiptsRouter.post('/companies/:companyId/receipts/:id/post', poster, h(async (req, res) => { res.json(await postReceipt(co(req), req.params.id, req.actor!)) }))
receiptsRouter.post('/companies/:companyId/receipts/:id/cancel', poster, h(async (req, res) => {
  res.json(await cancelReceipt(co(req), req.params.id, req.actor!, typeof req.body?.reason === 'string' ? req.body.reason : undefined))
}))
receiptsRouter.patch('/companies/:companyId/receipts/:id/clearance', allow('administrator', 'accountant', 'maker'), h(async (req, res) => {
  res.json(await setReceiptClearance(co(req), req.params.id, z.enum(['Pending', 'Cleared']).parse(req.body?.clearance), req.actor!))
}))
