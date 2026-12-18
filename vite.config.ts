import { defineConfig } from 'vite'
import { replayVersion } from './scripts/version.ts'
export default defineConfig({
  define: { REPLAY_VERSION: JSON.stringify(replayVersion) },
  base: './',
  build: { target: 'es2022' },
})
