import { describe, expect, it } from 'vitest'
import { currentFy } from './GstSummaryPage'

describe('currentFy', () => {
  it('rolls over on 1 April', () => {
    expect(currentFy('2026-03-31')).toEqual({ from: '2025-04-01', to: '2026-03-31' })
    expect(currentFy('2026-04-01')).toEqual({ from: '2026-04-01', to: '2027-03-31' })
    expect(currentFy('2026-12-21')).toEqual({ from: '2026-04-01', to: '2027-03-31' })
  })
})
