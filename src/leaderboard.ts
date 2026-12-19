import './leaderboard.css'
import { efficiency } from './score.ts'
import { DailyBoardClosed, dailyStandings, standings, standalone, type Proof } from './online.ts'
import {
  publicName,
  topShare,
  type Place,
  type Standings,
  type DailyStandings,
} from './standings.ts'

// A challenge stays open through the UTC day after its start.
const closesAt = (day: string) => Date.parse(day) + 2 * 86_400_000

type Changed = (data: Standings) => void
type Period = 'today' | 'all' | 'daily'
const labels = { today: 'Today', all: 'All time', daily: 'Daily Challenge' }
const footnotes = {
  today: 'Best per player · Resets at midnight UTC',
  all: 'Best verified score per player',
  daily: 'Daily Challenge · First attempt only · Resets at midnight UTC',
}
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(id)!
const editor = $<HTMLDialogElement>('#nameDialog')
const field = $<HTMLInputElement>('#publicName')
const save = $<HTMLButtonElement>('#saveName')
const withdraw = $<HTMLButtonElement>('#withdraw')

export function editName(name: string, changed: Changed, entry?: { proof: Proof; score: number }) {
  nameDialog(name, changed, (value) => standings({ name: value, proof: entry?.proof }), entry)
}

function nameDialog<T>(
  name: string,
  changed: (data: T) => void,
  submit: (value: string | null) => Promise<T>,
  entry?: { score: number; day?: string; onClosed?: () => void },
) {
  let leaving = false
  const status = $('#nameStatus')
  const description = $('#nameInfo')
  const title = $('#nameTitle')
  const cancel = $<HTMLButtonElement>('#cancelName')
  title.textContent = entry ? 'Post score' : 'Edit nickname'
  const round = entry?.day ? ' Daily Challenge score for ' + entry.day : ' round'
  description.textContent = entry
    ? 'Post your ' +
      entry.score +
      '-point' +
      round +
      ' publicly. Changing your name updates all your entries.'
    : 'This name appears on all public leaderboards. Your shared links stay anonymous.'
  save.textContent = entry ? 'Post score' : 'Save name'
  withdraw.hidden = !!entry
  $('#nameField').hidden = false
  status.textContent = ''
  field.value = name
  function busy(value: boolean) {
    field.disabled = save.disabled = withdraw.disabled = cancel.disabled = value
  }
  busy(false)
  editor.oncancel = (e) => {
    if (save.disabled) e.preventDefault()
  }
  cancel.onclick = () => editor.close()
  withdraw.onclick = () => {
    leaving = true
    withdraw.hidden = $('#nameField').hidden = true
    title.textContent = 'Leave leaderboard?'
    description.textContent =
      'Remove your nickname and all public scores. Personal records and shared links stay available.'
    save.textContent = 'Remove my entries'
    status.textContent = ''
    cancel.focus()
  }
  $<HTMLFormElement>('#nameForm').onsubmit = async (event) => {
    event.preventDefault()
    const value = publicName(field.value)
    if (!leaving && !value) {
      status.textContent = 'Start with a letter or number and use up to 16 characters.'
      field.focus()
      return
    }
    busy(true)
    status.textContent = 'Saving…'
    try {
      const updated = await submit(leaving ? null : value)
      editor.close()
      changed(updated)
    } catch (error) {
      if (error instanceof DailyBoardClosed && entry?.onClosed) {
        editor.close()
        entry.onClosed()
        return
      }
      status.textContent = error instanceof Error ? error.message : 'Could not save. Try again.'
      busy(false)
      if (!leaving) field.focus()
    }
  }
  editor.showModal()
  field.select()
}

function appendPlace(body: HTMLTableSectionElement, row: Place) {
  const tr = body.insertRow()
  tr.classList.toggle('mine', row.mine)
  const rank = document.createElement('span')
  rank.textContent = String(row.rank)
  if (row.rank <= 3) rank.dataset.medal = String(row.rank)
  tr.insertCell().append(rank)
  const player = document.createElement('th')
  player.scope = 'row'
  const name = document.createElement('bdi')
  name.textContent = row.name
  player.append(name)
  if (row.mine) {
    const tag = document.createElement('small')
    tag.textContent = 'You'
    player.append(tag)
  }
  tr.append(player)
  tr.insertCell().textContent = String(row.kings)
  tr.insertCell().textContent = efficiency(row) + '%'
  tr.insertCell().textContent = String(row.score)
}

function render(
  panel: HTMLElement,
  rows: Place[],
  name: string | null,
  period: Period,
  edit: () => void,
) {
  panel.innerHTML = `
    <div class="boardNote"><span></span><button type="button">Edit nickname</button></div>
    <div class="leadersList" tabindex="0">
      <table><thead><tr><th scope="col" aria-label="Rank">#</th><th scope="col">Player</th><th scope="col">Kings</th><th scope="col" aria-label="Efficiency">Eff.</th><th scope="col">Pts</th></tr></thead><tbody></tbody></table>
    </div>`
  const own = rows.find((row) => row.mine)
  const noteText = panel.querySelector('span')!
  noteText.textContent = own ? 'Your best · ' + own.score + ' pts' : 'Top 20'
  if (own) {
    const standing = document.createElement('div')
    standing.className = 'standing'
    standing.textContent = '#' + own.rank.toLocaleString('en-US')
    if (own.total) standing.append(' of ' + own.total.toLocaleString('en-US'))
    const share = topShare(own)
    if (share) {
      const badge = document.createElement('strong')
      badge.textContent = share
      standing.append(badge)
    }
    panel.querySelector('.boardNote')!.after(standing)
  }
  const button = panel.querySelector('button')!
  button.hidden = !name
  button.onclick = edit
  const list = panel.querySelector<HTMLElement>('.leadersList')!
  const label = labels[period]
  list.querySelector('table')!.setAttribute('aria-label', label + ' leaderboard')
  if (rows.length) {
    const body = list.querySelector('tbody')!
    for (const row of rows) appendPlace(body, row)
    if (rows.length > 20) body.rows[20].classList.add('outside')
  } else {
    list.innerHTML =
      period === 'daily'
        ? '<p>No public scores yet. Only verified Daily scores count.</p>'
        : '<p>No scores yet. Verify your moves online to post the first one!</p>'
  }
  const note = document.createElement('small')
  note.textContent = footnotes[period]
  panel.append(note)
}

function renderDaily(
  panel: HTMLElement,
  data: DailyStandings,
  edit: () => void,
  posted: (next: DailyStandings) => void,
  onClosed: () => void,
) {
  const { day, rows, name, pending } = data
  render(panel, rows, name, 'daily', edit)
  const date = new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' })
  panel.querySelector('.boardNote span')!.textContent = date + ' · UTC'
  if (!pending) return
  const empty = panel.querySelector('.leadersList p')
  if (empty) empty.textContent = 'Your score is private. Be the first to post for this challenge!'
  const post = document.createElement('button')
  post.className = 'postDaily'
  post.textContent =
    'Post ' + pending.score + (pending.score === 1 ? ' point' : ' points') + ' to Daily'
  post.onclick = () =>
    nameDialog(
      name ?? 'Rook-' + crypto.randomUUID().slice(0, 8),
      posted,
      (value) => dailyStandings(day, { id: pending.id, name: value! }),
      { day, score: pending.score, onClosed },
    )
  panel.querySelector('.leadersList')!.before(post)
}

export function addBoards(
  personal: HTMLElement,
  changed: (data: Standings | DailyStandings) => void,
  global: boolean,
  initial?: Standings,
  day?: string,
) {
  if (standalone) return
  const choices = document.createElement('div')
  choices.className = 'periods'
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-label', 'Leaderboard period')
  choices.innerHTML =
    '<button>Personal</button><button>Today</button><button>All time</button><button>Daily</button>'
  personal.before(choices)
  const panel = document.createElement('div')
  panel.id = 'world'
  panel.setAttribute('aria-live', 'polite')
  personal.after(panel)
  let current: 'personal' | Period = 'personal'
  const now = Date.now()
  let selectedDay = day && Date.parse(day) <= now && now < closesAt(day) ? day : undefined
  let request = 0
  let expiry = 0
  personal.closest('dialog')?.addEventListener(
    'close',
    () => {
      clearTimeout(expiry)
      request++
    },
    { once: true },
  )
  let snapshot = initial
  const buttons = choices.querySelectorAll('button')
  const periods = ['personal', 'today', 'all', 'daily'] as const
  function edit(name: string | null) {
    if (!name) return
    editName(name, (updated) => {
      snapshot = updated
      changed(updated)
      void load()
    })
  }
  function closed() {
    clearTimeout(expiry)
    selectedDay = undefined
    panel.innerHTML =
      '<p>This Daily leaderboard has closed.</p><button class="reloadScores">Open today’s Daily leaderboard</button>'
    panel.querySelector('button')!.onclick = load
  }
  function displayDaily(data: DailyStandings) {
    clearTimeout(expiry)
    const remaining = closesAt(data.day) - Date.now()
    if (selectedDay && remaining <= 0) return closed()
    if (remaining > 0 && remaining <= 2 * 86_400_000) expiry = window.setTimeout(closed, remaining)
    renderDaily(
      panel,
      data,
      () => edit(data.name),
      (next) => {
        snapshot = undefined
        changed(next)
        displayDaily(next)
      },
      closed,
    )
  }
  async function load() {
    clearTimeout(expiry)
    const revision = ++request
    const period = current
    if (period === 'personal') return
    panel.textContent = 'Loading scores…'
    try {
      if (period === 'daily') {
        if (selectedDay && Date.now() >= closesAt(selectedDay)) return closed()
        const data = await dailyStandings(selectedDay)
        if (revision === request) displayDaily(data)
        return
      }
      const data = snapshot ?? (await standings())
      if (revision !== request) return
      snapshot = data
      render(panel, data[period], data.name, period, () => edit(data.name))
    } catch (error) {
      if (revision !== request) return
      if (error instanceof DailyBoardClosed) return closed()
      panel.innerHTML =
        '<p>Could not load scores.</p><button class="reloadScores">Try again</button>'
      panel.querySelector('button')!.onclick = load
    }
  }
  function select(period: typeof current) {
    current = period
    for (const [i, button] of buttons.entries())
      button.setAttribute('aria-pressed', String(periods[i] === current))
    personal.hidden = current !== 'personal'
    panel.hidden = !personal.hidden
    void load()
  }
  buttons.forEach((button, i) => {
    button.onclick = () => select(periods[i])
  })
  const preferred = initial && !initial.today.some((row) => row.mine) ? 'all' : 'today'
  if (day) select('daily')
  else select(global ? preferred : 'personal')
}
