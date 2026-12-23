import type { D1Database } from '@cloudflare/workers-types'
import { events, known } from '../src/campaign.ts'

export async function metrics(db: D1Database, body: Record<string, unknown>) {
  const { campaign, event } = body
  if (Object.keys(body).length !== 2 || !known(campaign) || !events.some((e) => e === event)) {
    return new Response(null, { status: 400 })
  }
  await db
    .prepare(
      `INSERT INTO campaign_metrics(day,campaign,event,total)
    VALUES(date('now'),?,?,1)
    ON CONFLICT(day,campaign,event) DO UPDATE SET total=total+1`,
    )
    .bind(campaign, event)
    .run()
  return new Response(null, { status: 204 })
}
