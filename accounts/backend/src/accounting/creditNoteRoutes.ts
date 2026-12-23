import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { CreateCreditNoteSchema } from '../shared/index.js'
import { allow } from '../auth/token.js'
import { cancelCreditNote, createCreditNote, getCreditNote, listCreditNotes, postCreditNote, updateCreditNote } from './creditNotes.js'

// mounted under /api/accounts behind requireActor in app.ts
export const creditNotesRouter = Router()

const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next: NextFunction) => { fn(req, res).catch(next) }
const co = (req: Request) => req.params.companyId
const maker = allow('administrator', 'accountant', 'maker', 'migration_operator')
const poster = allow('administrator', 'accountant')
const parse = (req: Request) => CreateCreditNoteSchema.parse({ ...req.body, companyId: co(req) })

creditNotesRouter.get('/companies/:companyId/credit-notes', h(async (req, res) => { res.json(await listCreditNotes(co(req))) }))
creditNotesRouter.get('/companies/:companyId/credit-notes/:id', h(async (req, res) => { res.json(await getCreditNote(co(req), req.params.id)) }))
creditNotesRouter.post('/companies/:companyId/credit-notes', maker, h(async (req, res) => { res.status(201).json(await createCreditNote(parse(req), req.actor!)) }))
creditNotesRouter.put('/companies/:companyId/credit-notes/:id', maker, h(async (req, res) => { res.json(await updateCreditNote(co(req), req.params.id, parse(req), req.actor!)) }))
creditNotesRouter.post('/companies/:companyId/credit-notes/:id/post', poster, h(async (req, res) => { res.json(await postCreditNote(co(req), req.params.id, req.actor!)) }))
creditNotesRouter.post('/companies/:companyId/credit-notes/:id/cancel', poster, h(async (req, res) => {
  res.json(await cancelCreditNote(co(req), req.params.id, req.actor!, typeof req.body?.reason === 'string' ? req.body.reason : undefined))
}))
