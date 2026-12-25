import dns from 'node:dns'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import type { Server } from 'node:http'

// Some Windows machines give Node a DNS server that refuses Atlas's SRV lookup; Sales and Inventory do the same.
dns.setServers(['8.8.8.8', '1.1.1.1'])

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env') })

const MONGO_URI = process.env.MONGO_URI?.trim()
if (!MONGO_URI) {
  console.error('[Accounts] Missing required MONGO_URI in accounts/backend/.env')
  process.exit(1)
}
if (!process.env.ACCOUNTS_AUTH_SECRET) {
  console.error('[Accounts] Missing required ACCOUNTS_AUTH_SECRET in accounts/backend/.env')
  process.exit(1)
}

const { createApp } = await import('./app.js')
const { initModels } = await import('./models.js')

const PORT = process.env.PORT || 5002
const RETRY_BASE_DELAY_MS = 1000
const RETRY_MAX_DELAY_MS = 30_000

let isShuttingDown = false
let httpServer: Server | null = null
let retryTimer: NodeJS.Timeout | null = null
let resolveRetry: (() => void) | null = null

const sanitizeMongoError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, '[MongoDB URI]')
    .replace(/(password|passwd|pwd)\s*[:=]\s*[^,\s;]+/gi, '$1=[REDACTED]')
}

mongoose.connection.on('disconnected', () => { if (!isShuttingDown) console.warn('[Accounts] MongoDB disconnected; waiting for driver reconnection.') })
mongoose.connection.on('reconnected', () => { if (!isShuttingDown) console.info('[Accounts] MongoDB reconnected.') })
mongoose.connection.on('error', (error) => { if (!isShuttingDown) console.error('[Accounts] MongoDB connection event:', sanitizeMongoError(error)) })

const waitForRetry = (delay: number) => new Promise<void>((resolve) => {
  retryTimer = setTimeout(() => { retryTimer = null; resolveRetry = null; resolve() }, delay)
  resolveRetry = () => { if (retryTimer) clearTimeout(retryTimer); retryTimer = null; resolveRetry = null; resolve() }
})

const retryUntilReady = async <T>(label: string, operation: () => Promise<T>): Promise<T | null> => {
  let attempt = 0
  while (!isShuttingDown) {
    attempt += 1
    console.info(`[Accounts] ${label} attempt ${attempt}.`)
    try {
      return await operation()
    } catch (error) {
      const delay = Math.min(RETRY_BASE_DELAY_MS * 2 ** Math.min(attempt - 1, 5), RETRY_MAX_DELAY_MS)
      console.error(`[Accounts] ${label} failed: ${sanitizeMongoError(error)}. Retrying in ${delay}ms.`)
      await waitForRetry(delay)
    }
  }
  return null
}

const shutdown = async (reason: string, exitCode = 0) => {
  if (isShuttingDown) return
  isShuttingDown = true
  process.exitCode = exitCode
  console.info(`[Accounts] Shutting down (${reason}).`)
  resolveRetry?.()
  try {
    if (httpServer?.listening) await new Promise<void>((resolve, reject) => httpServer!.close((error) => (error ? reject(error) : resolve())))
  } catch (error) {
    console.error('[Accounts] HTTP server shutdown error:', (error as Error).message)
    process.exitCode = 1
  }
  try {
    await mongoose.disconnect()
  } catch (error) {
    console.error('[Accounts] MongoDB shutdown error:', sanitizeMongoError(error))
    process.exitCode = 1
  }
  console.info('[Accounts] Shutdown complete.')
}

process.once('SIGINT', () => { void shutdown('SIGINT') })
process.once('SIGTERM', () => { void shutdown('SIGTERM') })

const start = async () => {
  await retryUntilReady('MongoDB startup connection', () => mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10_000, connectTimeoutMS: 10_000 }))
  if (isShuttingDown) return
  await initModels()
  console.info('[Accounts] MongoDB connection established.')

  httpServer = createApp().listen(PORT, () => console.log(`✓ Accounts API running on http://0.0.0.0:${PORT}`))
  httpServer.on('error', (error) => {
    console.error('[Accounts] HTTP server error:', error.message)
    void shutdown('HTTP server error', 1)
  })
}

void start().catch((error) => {
  console.error('[Accounts] Startup failed:', sanitizeMongoError(error))
  void shutdown('startup failure', 1)
})
