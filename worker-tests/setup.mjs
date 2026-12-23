import { readFile } from 'node:fs/promises'
import { Miniflare } from 'miniflare'

async function migrate(db, file) {
  const schema = await readFile('migrations/' + file + '.sql', 'utf8')
  // Blank lines separate statements, keeping trigger bodies intact.
  await db.batch(
    schema
      .trim()
      .replaceAll('\r\n', '\n')
      .split('\n\n')
      .map((sql) => db.prepare(sql)),
  )
}

export function applyDistribution(db) {
  return migrate(db, '0004_score_distribution')
}

export function applyMissed(db) {
  return migrate(db, '0005_missed')
}

export async function setup(t, { legacy = false, beforeMissed = false } = {}) {
  const dir = '.cloudflare/output/v1/workers/default'
  const config = JSON.parse(await readFile(dir + '/worker.config.json', 'utf8'))
  const { mainModule, modules } = config.manifest
  for (const [name, module] of Object.entries(modules)) {
    const contents = await readFile(dir + '/bundle/' + name)
    module.contents = module.type === 'data' ? contents : contents.toString('utf8')
  }
  config.manifest = { mainModule, modules }
  const mf = new Miniflare({ workers: [{ config }], telemetry: { enabled: false } })
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('RESULTS')
  for (const file of ['0001_shared_results', '0002_verified_runs', '0003_leaderboards']) {
    await migrate(db, file)
  }
  if (!legacy) await applyDistribution(db)
  if (!legacy && !beforeMissed) {
    await applyMissed(db)
    await migrate(db, '0006_daily_challenges')
    await migrate(db, '0007_campaign_metrics')
  }
  return { mf, db }
}
