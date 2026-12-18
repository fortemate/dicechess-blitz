// Bundle the API separately so Pages and the standalone file only get the game.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { replayVersion } from './version.ts'
import { build } from 'vite'
import { loadAndParseConfig } from '@cloudflare/config'
import {
  cleanBuildOutputDir,
  getWorkerBundleDir,
  writeAssets,
  writeRootConfig,
  writeWorkerConfig,
} from '@cloudflare/build-output-utils'

const root = process.cwd()
const buildContext = { isPreview: false, mode: 'production' }
const { config } = await loadAndParseConfig(resolve('cloudflare.config.ts'), buildContext)
if (!config.worker?.entrypoint) throw new Error('Missing Worker entrypoint')
const html = await readFile('dist/index.html', 'utf8')
const style = html.match(/href="\.(\/assets\/[\w-]+\.css)"/)?.[1]
if (!style) throw new Error('Missing built game stylesheet')
await cleanBuildOutputDir(root)
const mainModule = 'worker.js'
await build({
  configFile: false,
  publicDir: false,
  define: {
    GAME_CSS: JSON.stringify(style),
    REPLAY_VERSION: JSON.stringify(replayVersion),
    REPLAY_JSON: JSON.stringify(await readFile('.cloudflare/replay/trees.json', 'utf8')),
  },
  build: {
    outDir: getWorkerBundleDir(root),
    lib: { entry: config.worker.entrypoint, formats: ['es'], fileName: () => mainModule },
  },
})
await writeRootConfig({ root, buildContext })
await writeWorkerConfig({
  root,
  config: config.worker,
  manifest: { type: 'complete', mainModule, modules: { [mainModule]: { type: 'esm' } } },
})
await writeAssets({ root, sourceDirectory: resolve('dist') })
