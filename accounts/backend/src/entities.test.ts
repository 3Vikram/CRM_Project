import { describe, it, expect } from 'vitest'
import { COMPANIES } from './seedData.js'

describe('seeded company profiles', () => {
  it('exposes the two known sellers with full header fields', () => {
    expect(COMPANIES.map((c) => c._id).sort()).toEqual(['3vikram', 'synov'])
    for (const c of COMPANIES) {
      expect(c.profile.name).toBeTruthy()
      expect(c.profile.address).toBeTruthy()
      expect(c.gstin).toMatch(/^\d{2}[A-Z0-9]/)
      expect(c.pan).toMatch(/[A-Z]{5}\d{4}[A-Z]/)
      expect(c.profile.stateCode).toBe('29')
      expect(c.profile.stateName).toBe('Karnataka')
      expect(c.profile.bank.holderName).toBeTruthy()
      expect(c.profile.bank.ifsc).toMatch(/^[A-Z]{4}0[A-Z0-9]{6}$/)
      expect(c.profile.invoicePrefix).toMatch(/\/$/)
    }
  })

  it('defaults e-Invoice on for 3Vikram and off for SYNOV', () => {
    expect(COMPANIES.find((c) => c._id === '3vikram')!.profile.eInvoiceDefault).toBe(true)
    expect(COMPANIES.find((c) => c._id === 'synov')!.profile.eInvoiceDefault).toBe(false)
  })
})
