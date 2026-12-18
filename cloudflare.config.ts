import { defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'dicechess-blitz',
    compatibilityDate: '2026-10-01',
    domains: ['blitz.fortemate.com'],
    workersDev: false,
    previewUrls: false,
  },
})
