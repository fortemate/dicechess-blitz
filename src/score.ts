export const duration = 60_000
export const perfectPoints = 3
export function capturePoints(moves: number, shortest: number) {
  return Math.max(1, perfectPoints - (moves - shortest))
}

export type Score = {
  score: number
  kings: number
  perfect: number
  // Older records and shared cards can have skips. New games always report zero.
  skipped: number
}
export function efficiency({ score, kings }: Pick<Score, 'score' | 'kings'>) {
  return kings ? Math.round((100 * score) / (perfectPoints * kings)) : 0
}

export function validScore(v: Score) {
  return (
    Number.isSafeInteger(v.score) &&
    Number.isSafeInteger(v.kings) &&
    v.kings >= 0 &&
    Number.isSafeInteger(v.perfect) &&
    v.perfect >= 0 &&
    v.perfect <= v.kings &&
    v.score >= v.kings + 2 * v.perfect &&
    v.score <= 2 * v.kings + v.perfect &&
    Number.isSafeInteger(v.skipped) &&
    v.skipped >= 0 &&
    Number.isSafeInteger(v.kings + v.skipped)
  )
}
