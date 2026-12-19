import type { D1Database } from '@cloudflare/workers-types'

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('')
}

export function bearerToken(authorization: string | null) {
  return authorization?.match(/^Bearer ([0-9a-f-]{36})$/)?.[1] ?? null
}

export function bearerHash(authorization: string | null) {
  const token = bearerToken(authorization)
  return token ? digest(token) : null
}

export function pruneProfiles(db: D1Database) {
  return db.prepare(`DELETE FROM players WHERE id IN (
    SELECT p.id FROM players p
    WHERE p.expires_at < unixepoch()
      AND NOT EXISTS (SELECT 1 FROM verified_runs WHERE player_id=p.id)
    ORDER BY p.expires_at LIMIT 50
  )`)
}
