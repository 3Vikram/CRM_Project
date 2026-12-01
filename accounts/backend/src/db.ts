import mongoose, { type ClientSession } from 'mongoose'

/** Runs `work` in a MongoDB transaction (needs a replica set). Retries transient errors; callers must keep `work` re-runnable. */
export async function withTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession()
  try {
    let result!: T
    await session.withTransaction(async () => { result = await work(session) })
    return result
  } finally {
    await session.endSession()
  }
}
