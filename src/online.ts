import { recordedGame } from './recorded.ts'
import type { Standings } from './standings.ts'
import type { Score } from './score.ts'

declare const REPLAY_VERSION: string
const site = 'https://blitz.fortemate.com'
const api = location.origin === 'https://fortemate.github.io' ? site : ''
export const standalone =
  location.protocol === 'file:' || document.body.dataset.standalone !== undefined
class VersionMismatch extends Error {}
const profileKey = 'fortemate.blitz.player-1'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
let memory = ''

function credential() {
  try {
    return localStorage.getItem(profileKey) ?? memory
  } catch {
    return memory
  }
}

function remember(token: string) {
  memory = token
  try {
    localStorage.setItem(profileKey, token)
  } catch {
    // Private browsing can limit the profile to this page.
  }
}

function post(path: string, data: unknown, token = '', timeout = 8000) {
  return fetch(api + '/api/' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'origin',
    signal: AbortSignal.timeout(timeout),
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
    throw new Error('Try a different nickname or play another ranked round.')
  if (response.status === 429) throw new Error('Too many requests. Try again in a minute.')
  if (!response.ok) throw new Error('Leaderboard unavailable. Please try again.')
  return response.json()
}

export type Proof = { id: string; token: string }

export async function publish({ score, kings, perfect, skipped }: Score, proof?: Proof) {
  const response = proof
    ? await post('sessions/share', { id: proof.id }, proof.token)
    : await post('results', { score, kings, perfect, skipped })
  if (!response.ok) throw new Error('Could not create link')
  const { id } = await response.json()
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid link')
  return site + '/r/' + id
}

async function submit({ id, token }: Proof, events: unknown, expected: Score) {
  const send = () => post('sessions/finish', { id, events }, token, 2500)
  let response = await send().catch(() => null)
  if (!response || response.status >= 500 || response.status === 425) response = await send()
  if (!response.ok) return false
  const result = await response.json()
  return (
    result.score === expected.score &&
    result.kings === expected.kings &&
    result.perfect === expected.perfect &&
    result.skipped === expected.skipped
  )
}

export type OnlineRun = ReturnType<typeof verifiedRun>

async function requestSession() {
  const previous = credential()
  const request = { version: REPLAY_VERSION }
  let response = await post('sessions', request, previous)
  if (previous && response.status === 401) response = await post('sessions', request)
  if (response.status === 409)
    throw new VersionMismatch('Reload the game to get the latest puzzles.')
  if (!response.ok) throw new Error('Could not start session')
  const session = await response.json()
  const token: string = session.token ?? previous
  const { id, seed, alias } = session
  if (
    session.version !== REPLAY_VERSION ||
    !uuid.test(id) ||
    !uuid.test(token) ||
    typeof alias !== 'string'
  )
    throw new Error('Invalid session')
  return { id, seed, alias, token }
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

export function offerVerified(dialog: HTMLDialogElement, begin: (run: OnlineRun) => void) {
  if (standalone) return
  const info = document.createElement('section')
  info.id = 'verifyOffer'
  info.innerHTML = `
    <p>Play for the world leaderboard. The server checks your moves online and saves your score privately. You choose whether to post it after the round.</p>
    <button id="verifiedStart" class="primary">Play ranked</button>
    <output></output>`
  dialog.querySelector('#content')!.append(info)
  const button = info.querySelector('button')!
  const status = info.querySelector('output')!
  button.onclick = async () => {
    button.disabled = true
    button.textContent = 'Connecting…'
    status.textContent = ''
    try {
      const session = await requestSession()
      // A late reply must not start a round or replace the profile after dismissal.
      if (info.isConnected && dialog.open) begin(verifiedRun(session))
    } catch (error) {
      button.disabled = false
      button.textContent = 'Try again'
      status.textContent =
        error instanceof VersionMismatch
          ? error.message
          : 'Ranked is unavailable. Try again or choose Quick play from the home screen.'
    }
  }
}
