import { describe, expect, it } from 'vitest'
import type { Buyer } from '@accounts-shared'
import { fileKey, matchBuyer } from './matchBuyer'

const b = (id: string, name: string, matchKeys: string[] = []): Buyer => ({ id, name, matchKeys, address: '', gstin: '', stateName: '', stateCode: '' })
const buyers = [b('1', 'Acme', ['ACME TECH']), b('2', 'Acme Tech Labs'), b('3', 'Globex', ['GLX'])]

describe('matchBuyer', () => {
  it('matches a name found anywhere in a dated file name', () => {
    expect(matchBuyer('Globex_Nov-2026.xlsx', buyers)).toMatchObject({ status: 'matched', buyer: { id: '3' } })
    expect(matchBuyer('glx rental dec.xlsx', buyers)).toMatchObject({ status: 'matched', buyer: { id: '3' } })
  })
  it('longest match wins; whole words only', () => {
    expect(matchBuyer('Acme Tech Labs Nov.xlsx', buyers)).toMatchObject({ buyer: { id: '2' } })
    expect(matchBuyer('Acme_Nov.xlsx', buyers)).toMatchObject({ buyer: { id: '1' } })
    expect(matchBuyer('AcmeX.xlsx', buyers)).toEqual({ status: 'none' })
  })
  it('reports ambiguous on a tie and none on no hit', () => {
    expect(matchBuyer('Acme Tech.xlsx', [b('1', 'Acme Tech'), b('2', 'Other', ['ACME TECH'])]).status).toBe('ambiguous')
    expect(matchBuyer('Unknown.xlsx', buyers)).toEqual({ status: 'none' })
  })
  it('fileKey drops dates and months', () => {
    expect(fileKey('Acme_Tech-Nov-2026.xlsx')).toBe('ACME TECH')
  })
})
