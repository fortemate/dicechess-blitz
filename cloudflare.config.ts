import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'dicechess-blitz',
    entrypoint: './worker/index.ts',
    compatibilityDate: '2026-10-01',
    domains: ['blitz.fortemate.com'],
    workersDev: false,
    previewUrls: false,
    env: {
      RESULTS: bindings.d1({
        id: process.env.BLITZ_RESULTS_DATABASE_ID || '00000000-0000-0000-0000-000000000000',
      }),
      SESSIONS: bindings.rateLimit({ namespace: '9019', simple: { limit: 20, period: 60 } }),
      SHARES: bindings.rateLimit({ namespace: '9017', simple: { limit: 20, period: 60 } }),
    },
  },
})
