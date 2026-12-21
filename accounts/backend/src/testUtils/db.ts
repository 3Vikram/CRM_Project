// Shared setup for tests that hit a real MongoDB (a replica set — transactions need one).
import mongoose from 'mongoose'
import { signAccessToken, type AccountingRole } from '../auth/token.js'
import { Company, initModels, Ledger } from '../models.js'
import { seedBase } from '../seedData.js'

const TEST_URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27017/crm_accounts_test?replicaSet=rs0'

/** Connects to the test database, creates indexes and seeds the companies / financial years / chart of accounts. */
export async function useTestDb() {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 5000 })
  // resetBusinessData wipes collections, so refuse to run against anything that isn't clearly a test database.
  if (!mongoose.connection.name.endsWith('_test')) throw new Error(`Refusing to run tests against "${mongoose.connection.name}"`)
  await initModels()
  await seedBase()
}

export const closeTestDb = () => mongoose.disconnect()

/** Wipes everything except the seeded companies, financial years and ledgers. */
export async function resetBusinessData() {
  const db = mongoose.connection
  // audit events are insert-only through the model, so go to the raw collection
  await Promise.all(['vouchers', 'counters', 'auditevents', 'purchaseinvoices', 'bankpayments', 'receipts','creditnotes','salesinvoices', 'invoicedrafts', 'buyers', 'users', 'periodlocks'].map((name) => db.collection(name).deleteMany({})))
  await Company.updateMany({}, { requireMakerChecker: false })
}

export async function ledgerIds(companyId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await Ledger.find({ companyId }).lean()).map((l: any) => [l.name, l._id]))
}

export const authHeader = (role: AccountingRole, id = `test-${role}`) =>
  `Bearer ${signAccessToken({ id, role, exp: Math.floor(Date.now() / 1000) + 3600 }, process.env.ACCOUNTS_AUTH_SECRET!)}`
