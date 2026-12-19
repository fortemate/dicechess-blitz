import { recordedGame } from './recorded.ts'
import type { DailyStandings, Standings } from './standings.ts'
import type { Score } from './score.ts'

declare const REPLAY_VERSION: string
export const site = 'https://blitz.fortemate.com'
const api = location.origin === 'https://fortemate.github.io' ? site : ''
export const standalone =
  location.protocol === 'file:' || document.body.dataset.standalone !== undefined
const preferenceKey = 'fortemate.blitz.verify-1'
const profileKey = 'fortemate.blitz.player-1'
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
let memory = ''

export function credential() {
  try {
    return localStorage.getItem(profileKey) ?? memory
  } catch {
    return memory
  }
}

export function remember(token: string) {
  memory = token
  try {
    localStorage.setItem(profileKey, token)
  } catch {
    // Private browsing can limit the profile to this page.
  }
}

export function post(path: string, data: unknown, token = '', signal = AbortSignal.timeout(8000)) {
  return fetch(api + '/api/' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'origin',
    signal,
    body: JSON.stringify(data),
  })
}

export async function standings(change?: {
  name: string | null
  proof?: Proof
}): Promise<Standings> {
  const proof = change?.proof
  const path = proof ? 'leaderboard/post' : 'leaderboard/profile'
  const response = change
    ? await post(path, { name: change.name, id: proof?.id }, proof?.token ?? credential())
    : await post('leaderboard', {}, credential())
  if (response.status === 409)
    throw new Error('Try a different nickname or play another verified round.')
  if (response.status === 429) throw new Error('Too many requests. Try again in a minute.')
  if (!response.ok) throw new Error('Leaderboard unavailable. Please try again.')
  return response.json()
}

export class DailyBoardClosed extends Error {}

export async function dailyStandings(
  day?: string,
  entry?: { id: string; name: string },
): Promise<DailyStandings> {
  const token = location.origin === 'https://fortemate.github.io' ? '' : credential()
  const response = await post(entry ? 'daily/post' : 'leaderboard/daily', { day, ...entry }, token)
  if (day && response.status === 400) {
    const reason = await response.json().catch(() => null)
    if (reason?.error === 'daily_closed') throw new DailyBoardClosed()
  }
  if (response.status === 409)
    throw new Error('Try a different nickname or check your Daily result.')
  if (response.status === 429) throw new Error('Too many requests. Try again in a minute.')
  if (!response.ok) throw new Error('Daily leaderboard unavailable. Please try again.')
  return response.json()
}

export type Proof = { id: string; token: string }

export async function publish({ score, kings, perfect, skipped, missed }: Score, proof?: Proof) {
  const response = proof
    ? await post('sessions/share', { id: proof.id }, proof.token)
    : await post('results', { score, kings, perfect, skipped, missed })
  if (!response.ok) throw new Error('Could not create link')
  const { id } = await response.json()
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid link')
  return site + '/r/' + id
}

// Only use for idempotent requests. A connection can fail after the headers
// arrive, so reading the body is part of each attempt.
export async function retryJson<T>(send: () => Promise<Response>): Promise<T | null> {
  async function read() {
    const response = await send()
    if (response.status >= 500 || response.status === 425) throw new Error('Temporary failure')
    return response.ok ? response.json() : null
  }
  return read().catch(read)
}

export async function submit(
  { id, token }: Proof,
  events: unknown,
  expected: Score,
  mode: 'sessions' | 'daily' = 'sessions',
) {
  const send = () => post(mode + '/finish', { id, events }, token, AbortSignal.timeout(2500))
  const result = await retryJson<Score>(send)
  if (!result) return false
  return (
    result.score === expected.score &&
    result.kings === expected.kings &&
    result.perfect === expected.perfect &&
    result.skipped === expected.skipped &&
    result.missed === expected.missed
  )
}

export type OnlineRun = ReturnType<typeof verifiedRun>

async function requestSession(signal: AbortSignal) {
  const previous = credential()
  const request = { version: REPLAY_VERSION }
  let response = await post('sessions', request, previous, signal)
  if (previous && response.status === 401) response = await post('sessions', request, '', signal)
  if (!response.ok) throw new Error('Could not start session')
  const session = await response.json()
  const token: string = session.token ?? previous
  const { id, seed, alias } = session
  if (
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    session.version !== REPLAY_VERSION ||
    !uuid.test(id) ||
    !uuid.test(token) ||
    typeof alias !== 'string'
  )
    throw new Error('Invalid session')
  return { id, seed, alias, token, previous }
}

function verifiedRun({ id, seed, alias, token }: Awaited<ReturnType<typeof requestSession>>) {
  const { game, actions } = recordedGame(performance.now(), seed)
  remember(token)
  return {
    game,
    alias,
    async finish(result: Score) {
      const proof = { id, token }
      const verified = await submit(proof, actions, result).catch(() => false)
      return verified ? proof : undefined
    },
  }
}

export function configureVerification(input: HTMLInputElement) {
  function describe() {
    const description = input.checked
      ? 'Moves sent at the end. Score saved privately.'
      : 'Local scores only. Moves stay on this device.'
    document.querySelector('#privacy')!.textContent = navigator.onLine
      ? description
      : 'Offline · Local scores only.'
  }
  try {
    input.checked = localStorage.getItem(preferenceKey) !== 'off'
  } catch {
    // The checkbox still works for this page when storage is disabled.
  }
  describe()
  window.addEventListener('online', describe)
  window.addEventListener('offline', describe)
  input.onchange = () => {
    describe()
    try {
      localStorage.setItem(preferenceKey, input.checked ? 'on' : 'off')
    } catch {
      // Keep using the current choice.
    }
  }
}

// The initial request and any stale-profile retry share one deadline.
// A late response must never replace a local game or save its credential.
export async function tryOnlineRun(): Promise<OnlineRun | undefined> {
  try {
    const signal = AbortSignal.timeout(800)
    let session = await requestSession(signal)
    // A second tab may have claimed the shared profile during this request.
    // Retry once under that profile within the original time budget.
    if (!signal.aborted && credential() !== session.previous) session = await requestSession(signal)
    if (!signal.aborted && credential() === session.previous) return verifiedRun(session)
  } catch {
    // Slow, offline, rate-limited and outdated clients can all play locally.
  }
}
