import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: { ACCOUNTS_AUTH_SECRET: 'integration-test-secret' },
    // Integration files share one real MongoDB database (crm_accounts_test) and reset it in beforeEach.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
})
