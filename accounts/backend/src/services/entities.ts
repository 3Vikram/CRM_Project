import type { Entity } from '../shared/index.js'
import { Company } from '../models.js'

/** A company row + its `profile` blob is the seller preset the invoice screens use (profile.name overrides legalName for display). */
export function companyToEntity(company: any): Entity {
  return { id: company._id, name: company.legalName, gstin: company.gstin ?? '', pan: company.pan ?? '', ...company.profile } as Entity
}

export const loadEntity = async (id: string) => {
  const company = await Company.findById(id).lean()
  return company ? companyToEntity(company) : undefined
}

export async function listEntities() {
  return (await Company.find().sort({ legalName: 1 }).lean()).map(companyToEntity)
}
