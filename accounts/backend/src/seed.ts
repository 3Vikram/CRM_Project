import dns from 'node:dns'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { hashPassword } from './auth/password.js'
import { createUser, findUserByEmail } from './auth/users.js'
import { initModels } from './models.js'
import { seedBase } from './seedData.js'

// Some Windows machines give Node a DNS server that refuses Atlas's SRV lookup; Sales and Inventory do the same.
dns.setServers(['8.8.8.8', '1.1.1.1'])

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env') })

const { MONGO_URI, SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: password } = process.env
if (!MONGO_URI) throw new Error('MONGO_URI must be set')
if (!email || !password) throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set')

try {
  await mongoose.connect(MONGO_URI)
  await initModels()
  await seedBase()
  console.log('Seeded companies, financial years and chart of accounts')
  if (await findUserByEmail(email)) console.log(`Admin user ${email} already exists`)
  else {
    await createUser({ email, name: 'Admin', passwordHash: await hashPassword(password), role: 'administrator' })
    console.log(`Created admin user ${email}`)
  }
} finally {
  await mongoose.disconnect()
}
