import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { AccountingError } from '../accounting/errors.js'
import { requireActor, signAccessToken } from './token.js'

const SECRET = 'integration-test-secret' // set for every test in vitest.config.ts
const inOneMinute = () => Math.floor(Date.now() / 1000) + 60

// requireActor on its own, so no database is involved
const guarded = express()
guarded.get('/me', requireActor, (req, res) => res.json(req.actor))
guarded.use((err: AccountingError, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(err.status).json({ code: err.code }))

describe('accounts authentication', () => {
  it('rejects access without a signed token', async () => {
    const response = await request(createApp()).get('/api/accounts/companies')
    expect(response.status).toBe(401)
    expect(response.body.code).toBe('UNAUTHENTICATED')
  })

  it('accepts a valid signed identity', async () => {
    const token = signAccessToken({ id: 'user-1', role: 'auditor', exp: inOneMinute() }, SECRET)
    const response = await request(guarded).get('/me').set('Authorization', `Bearer ${token}`)
    expect(response.body).toEqual({ id: 'user-1', role: 'auditor' })
  })

  it('rejects a token signed with another secret, an expired token and an unknown role', async () => {
    const bad = [
      signAccessToken({ id: 'u', role: 'administrator', exp: inOneMinute() }, 'someone-elses-secret'),
      signAccessToken({ id: 'u', role: 'administrator', exp: Math.floor(Date.now() / 1000) - 5 }, SECRET),
      signAccessToken({ id: 'u', role: 'root' as any, exp: inOneMinute() }, SECRET),
    ]
    for (const token of bad) await request(guarded).get('/me').set('Authorization', `Bearer ${token}`).expect(401)
  })
})
