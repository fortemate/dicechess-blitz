import { accuracy } from './score.ts'
import { icon } from './art.ts'
import type { Standing } from './booth.ts'
import type { Game } from './game.ts'

// Text nodes keep public nicknames separate from the game's markup.
export function places(rows: readonly Standing[]) {
  return Array.from({ length: 5 }, (_, i) => {
    const row = rows[i]
    const item = document.createElement('li')
    const rank = document.createElement('b')
    rank.textContent = String(i + 1)
    const player = document.createElement('span')
    player.dir = 'auto'
    player.textContent = row?.name ?? 'Open spot'
    const score = document.createElement('strong')
    score.textContent = row ? row.score + ' pts' : '–'
    item.classList.toggle('vacant', !row)
    item.append(rank, player, score)
    return item
  })
}

function setupFullscreen(doc: Document) {
  const button = doc.querySelector<HTMLButtonElement>('.expand')!
  button.hidden = !doc.fullscreenEnabled
  button.innerHTML = icon('expand')
  button.onclick = async () => {
    try {
      if (doc.fullscreenElement) await doc.exitFullscreen()
      else await doc.documentElement.requestFullscreen()
    } catch {
      button.title = 'Use your browser’s fullscreen control'
    }
  }
  doc.onfullscreenchange = () => {
    button.title = doc.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'
    button.setAttribute('aria-label', button.title)
  }
}

// A blank window inherits the opener's origin, even for the standalone HTML.
// Only the game runs a clock and writes scores. The second view has no game logic.
export class Spectator {
  private view?: Window
  private doc?: Document

  get active() {
    return (
      !!this.view &&
      !this.view.closed &&
      this.doc?.defaultView === this.view &&
      !!this.doc.body.isConnected
    )
  }
  open() {
    if (this.active) {
      this.view?.focus()
      return true
    }
    const view = window.open('', '_blank', 'popup,width=1280,height=800')
    if (!view) return false
    this.view = view
    view.opener = null
    const doc = view.document
    this.doc = doc
    doc.title = 'Live · Dice Chess Blitz'
    doc.documentElement.lang = 'en'
    for (const node of document.querySelectorAll('style, link[rel="stylesheet"], link[rel="icon"]'))
      doc.head.append(node.cloneNode(true))
    doc.body.append(
      document.querySelector<HTMLTemplateElement>('#spectator')!.content.cloneNode(true),
    )
    doc.querySelector('.leaders')!.prepend(document.querySelector('#scores svg')!.cloneNode(true))
    setupFullscreen(doc)
    view.addEventListener(
      'pagehide',
      () => {
        if (this.doc === doc) this.detach()
      },
      { once: true },
    )
    return true
  }
  private detach() {
    this.view = undefined
    this.doc = undefined
  }
  close() {
    if (this.active) this.view?.close()
    this.detach()
  }
  clock(label: string) {
    if (this.active) this.doc!.querySelector('.timer')!.textContent = label
  }
  standings(rows: readonly Standing[]) {
    if (!this.active) return
    this.doc!.querySelector('.eventDate')!.textContent = new Date().toLocaleDateString('en', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })
    this.doc!.querySelector('.places')!.replaceChildren(...places(rows))
  }
  private mirrorBoard(doc: Document, dice?: string) {
    doc.querySelector('.mirror')!.replaceChildren(document.querySelector('.frame')!.cloneNode(true))
    const roll = doc.querySelector('.roll')!
    roll.replaceChildren()
    if (dice) {
      for (const die of document.querySelectorAll(dice)) roll.append(die.cloneNode(true))
    }
  }
  example(step: string, message: string) {
    if (!this.active) return
    const doc = this.doc!
    // Copy the new position once per move. Both windows then animate the same frame.
    if (step === 'pick' || step === 'still') this.mirrorBoard(doc, '#exampleDice .die')
    doc.body.dataset.example = step
    doc.querySelector('.details')!.textContent = message
  }
  update(rows: readonly Standing[], name: string, game?: Game) {
    if (!this.active) return
    const doc = this.doc!
    const get = (s: string) => doc.querySelector<HTMLElement>(s)!
    delete doc.body.dataset.example
    doc.body.dataset.state = document.body.dataset.state
    if (!game || game.result) {
      this.standings(rows)
    }

    get('.entrant').textContent = game ? name : 'Beat the clock!'
    if (!game) {
      get('.phase').textContent = 'Up next'
      get('.timer').textContent = '1:00'
      return
    }
    this.mirrorBoard(doc, game.result ? undefined : '#dice .die')
    get('.phase').textContent = game.result ? 'Final score' : 'Now playing'
    get('.timer').textContent = game.result ? '✓' : document.querySelector('#clock')!.textContent
    get('.details').textContent =
      game.score +
      ' pts · ' +
      game.kings +
      (game.kings === 1 ? ' king' : ' kings') +
      ' · ' +
      game.perfect +
      ' perfect'
    if (game.result) {
      get('.details').textContent +=
        ' · ' + game.missed + ' missed · ' + accuracy(game.kings, game.missed) + '% accuracy'
    }
  }
}
