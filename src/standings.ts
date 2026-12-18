import type { Score } from './score.ts'

export type Place = Score & { rank: number; name: string; mine: boolean }
export type Standings = { today: Place[]; all: Place[]; name: string | null }

export function publicName(input: unknown) {
  if (typeof input !== 'string') return ''
  const value = input.normalize('NFKC').trim().replaceAll(/ +/g, ' ')
  return /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _-]{0,15}$/u.test(value) ? value : ''
}
