import { User } from '../models.js'
import type { AccountingRole } from './token.js'

export type UserRow = { id: string; email: string; name: string; role: AccountingRole; active: boolean; passwordHash: string }
export type PublicUser = Omit<UserRow, 'passwordHash'>

const toRow = (doc: any): UserRow | undefined => doc && ({ id: doc._id, email: doc.email, name: doc.name, role: doc.role, active: doc.active, passwordHash: doc.passwordHash })

export function toPublicUser({ passwordHash: _omit, ...user }: UserRow): PublicUser {
  return user
}

export const findUserByEmail = async (email: string) => toRow(await User.findOne({ email: email.trim().toLowerCase() }).lean())
export const findUserById = async (id: string) => toRow(await User.findById(id).lean())

export async function createUser(input: { email: string; name: string; passwordHash: string; role: AccountingRole }) {
  return toRow((await User.create(input)).toObject())!
}

export const touchLastLogin = (id: string) => User.updateOne({ _id: id }, { lastLoginAt: new Date() })
