import express from 'express'
import { ZodError } from 'zod'
import { accountsRouter } from './accounting/routes.js'
import { adminRouter } from './accounting/adminRoutes.js'
import { AccountingError } from './accounting/errors.js'
import { receiptsRouter } from './accounting/receiptRoutes.js'
import { creditNotesRouter } from './accounting/creditNoteRoutes.js'
import { bankReconciliationRouter } from './accounting/bankReconciliation.js'
import { authRouter } from './auth/routes.js'
import { requireActor } from './auth/token.js'

export function createApp() {
  const app = express()
  app.use(express.json({ limit: '4mb' }))

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))

  // login is public; everything else under /api/accounts needs a bearer token
  app.use('/api/accounts/auth', authRouter)
  app.use('/api/accounts', requireActor, accountsRouter)
  app.use('/api/accounts', requireActor, adminRouter)
  app.use('/api/accounts', requireActor, receiptsRouter)
  app.use('/api/accounts', requireActor, creditNotesRouter)
  app.use('/api/accounts', requireActor, bankReconciliationRouter)

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ZodError) return res.status(400).json({ error: 'Invalid request', issues: err.issues })
    if (err instanceof AccountingError) return res.status(err.status).json({ error: err.message, code: err.code })
    // duplicate key from a unique index: the old Postgres 23505 mapping
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === 11000) return res.status(409).json({ error: 'A record with the same unique reference already exists', code: 'CONFLICT' })
    console.error('Unhandled error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  })

  return app
}
