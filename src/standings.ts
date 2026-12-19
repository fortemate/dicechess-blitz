import type { Score } from './score.ts'

export type Place = Score & { rank: number; total?: number; name: string; mine: boolean }
export type Standings = { today: Place[]; all: Place[]; name: string | null }

export type DailyStandings = {
  day: string
  name: string | null
  rows: Place[]
  pending?: { id: string; score: number }
}

export function publicName(input: unknown) {
  if (typeof input !== 'string') return ''
  const value = input.normalize('NFKC').trim().replaceAll(/ +/g, ' ')
  return /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _-]{0,15}$/u.test(value) ? value : ''
}

const minimumPlayersForTopShare = 10

// Round the rank share up to the nearest tenth, including very small shares.
export function topShare({ rank, total }: Place) {
  if (!total || total < minimumPlayersForTopShare) return ''
  return 'Top ' + Math.ceil((1000 * rank) / total) / 10 + '%'
}
