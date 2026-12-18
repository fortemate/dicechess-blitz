import { readFile } from 'node:fs/promises'
import { Miniflare } from 'miniflare'

export async function setup(t) {
  const dir = '.cloudflare/output/v1/workers/default'
  const config = JSON.parse(await readFile(dir + '/worker.config.json', 'utf8'))
  const { mainModule, modules } = config.manifest
  config.manifest = {
    mainModule,
    modules: {
      [mainModule]: {
        ...modules[mainModule],
        contents: await readFile(dir + '/bundle/' + mainModule, 'utf8'),
      },
    },
  }
  const mf = new Miniflare({ workers: [{ config }], telemetry: { enabled: false } })
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('RESULTS')
  for (const file of ['0001_shared_results', '0002_verified_runs', '0003_leaderboards']) {
    const schema = await readFile('migrations/' + file + '.sql', 'utf8')
    await db.exec(schema.replaceAll(/\s+/g, ' ').replaceAll(';', ';\n').trim())
  }
  return { mf, db }
}
