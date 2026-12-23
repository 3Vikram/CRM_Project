import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { normalizeMatchText } from '../shared/index.js'
import { authHeader, closeTestDb, resetBusinessData, useTestDb } from '../testUtils/db.js'

describe('Saved buyers', () => {
  const app = createApp()
  const admin = authHeader('administrator')
  const buyer = { name: 'Acme Tech', address: 'Bengaluru', gstin: '29aaacf9405d1zs', stateName: 'Karnataka', stateCode: '29', matchKeys: ['Acme_Tech-', 'acme tech', ''] }

  beforeAll(useTestDb)
  afterAll(closeTestDb)
  beforeEach(resetBusinessData)

  it('creates, lists, updates and deletes; cleans match keys and GSTIN', async () => {
    const created = await request(app).post('/api/accounts/buyers').set('Authorization', admin).send(buyer).expect(201)
    expect(created.body).toMatchObject({ name: 'Acme Tech', gstin: '29AAACF9405D1ZS', matchKeys: ['ACME TECH'] })

    expect((await request(app).get('/api/accounts/buyers').set('Authorization', admin).expect(200)).body).toHaveLength(1)

    const updated = await request(app).put(`/api/accounts/buyers/${created.body.id}`).set('Authorization', admin).send({ ...buyer, matchKeys: ['ACME'] }).expect(200)
    expect(updated.body.matchKeys).toEqual(['ACME'])

    await request(app).delete(`/api/accounts/buyers/${created.body.id}`).set('Authorization', admin).expect(204)
    expect((await request(app).get('/api/accounts/buyers').set('Authorization', admin)).body).toHaveLength(0)
  })

  it('rejects a duplicate name (409), a blank name (400), and a read-only user writing (403)', async () => {
    await request(app).post('/api/accounts/buyers').set('Authorization', admin).send(buyer).expect(201)
    await request(app).post('/api/accounts/buyers').set('Authorization', admin).send({ ...buyer, name: 'ACME TECH' }).expect(409)
    await request(app).post('/api/accounts/buyers').set('Authorization', admin).send({ ...buyer, name: ' ' }).expect(400)
    await request(app).post('/api/accounts/buyers').set('Authorization', authHeader('auditor')).send({ ...buyer, name: 'Other' }).expect(403)
  })

  it('normalizes file names for matching', () => {
    expect(normalizeMatchText('Acme_Tech-Nov.xlsx')).toBe('ACME TECH NOV')
  })
})
