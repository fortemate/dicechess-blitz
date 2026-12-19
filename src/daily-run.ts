import { createDailySequence, utcDayKey, type DailyDescriptor } from './daily.ts'
import { Game, duration, type Action } from './game.ts'
import { credential, post, remember, submit, uuid, type Proof } from './online.ts'
import { catalog } from './puzzles.ts'
import { position } from './rules.ts'
import { validScore, type Score } from './score.ts'

declare const REPLAY_VERSION: string

export type Preview = Omit<DailyDescriptor, 'seed'> & { token: string } & (
    | { state: 'ready' | 'started' | 'expired' | 'unavailable' }
    | ({ state: 'finished'; id: string } & Score)
  )

async function preview(signal: AbortSignal): Promise<Preview> {
  const previous = credential()
  let response = await post('daily/status', {}, previous, signal)
  if (previous && response.status === 401) response = await post('daily/status', {}, '', signal)
  if (!response.ok) throw new Error('Daily unavailable')
  const data = await response.json()
  const token = data.token ?? previous
  if (!uuid.test(token) || utcDayKey(Date.parse(data.day)) !== data.day)
    throw new Error('Invalid Daily profile')
  if (data.state === 'finished' && (!validScore(data) || !uuid.test(data.id)))
    throw new Error('Invalid Daily result')
  signal.throwIfAborted()
  if (credential() !== previous) throw new Error('Profile changed')
  remember(token)
  if (data.version !== REPLAY_VERSION && data.state !== 'finished') data.state = 'unavailable'
  return { ...data, token }
}

// Two first-time visitors in tabs of the same browser should share one profile.
export function dailyPreview(cancel: AbortSignal) {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(5000)])
  const check = () => preview(signal)
  return navigator.locks
    ? navigator.locks.request('blitz-daily-profile', { signal }, check)
    : check()
}

type PuzzleSet = DailyDescriptor & { id: string }
const practiceKey = 'fortemate.blitz.practice-1'
let recent: PuzzleSet | undefined

function validSet(set: PuzzleSet, day: string) {
  return (
    set.day === day &&
    set.version === REPLAY_VERSION &&
    uuid.test(set.id) &&
    Number.isInteger(set.seed) &&
    set.seed >= 0 &&
    set.seed <= 0xffffffff
  )
}

export function practiceSet(info: Preview): PuzzleSet | undefined {
  if (info.state !== 'finished' && info.state !== 'expired') return
  let set = recent
  try {
    set = JSON.parse(localStorage.getItem(practiceKey) ?? 'null') ?? recent
  } catch {
    // Practice is still available in memory without persistent storage.
  }
  if (
    set &&
    validSet(set, info.day) &&
    info.version === set.version &&
    (info.state !== 'finished' || info.id === set.id)
  )
    return set
}

export function dailyRound(set: PuzzleSet, proof?: Proof, elapsed = 0) {
  const sequence = createDailySequence(set, catalog, REPLAY_VERSION)
  const actions: Action[] = []
  const game = new Game(
    performance.now() - elapsed,
    position(sequence.next()),
    sequence.next,
    proof ? actions : undefined,
  )
  return {
    game,
    set,
    practice: !proof,
    points: [] as number[],
    finish: (score: Score) => proof && submit(proof, actions, score, 'daily').catch(() => false),
  }
}

export type DailyRound = ReturnType<typeof dailyRound>

export async function startChallenge({ day, version, token }: Preview) {
  const body = { day, version, requestId: crypto.randomUUID() }
  const send = () => post('daily/start', body, token, AbortSignal.timeout(3000))
  let response = await send().catch(() => null)
  if (!response || response.status >= 500) response = await send()
  if (!response.ok) throw new Error('Check challenge status')
  const data = await response.json()
  const { elapsed, id, seed } = data
  if (!validSet(data, day) || !Number.isSafeInteger(elapsed) || elapsed < 0 || elapsed >= duration)
    throw new Error('Invalid Daily attempt')
  const set = { id, day, version, seed }
  recent = set
  try {
    localStorage.setItem(practiceKey, JSON.stringify(set))
  } catch {
    // Storage is optional. Only cache the puzzle set, never the move journal.
  }
  return dailyRound(set, { id, token }, elapsed)
}
