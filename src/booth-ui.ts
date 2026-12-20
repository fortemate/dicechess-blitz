import { icon } from './art.ts'
import { DailyBoard, localDay, nickname } from './booth.ts'
import { places, Spectator } from './spectator.ts'
import type { Game, Result } from './game.ts'

type Modal = (title: string, html: string, accept?: string, ok?: () => void) => void
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!

export class Booth {
  readonly screen = new Spectator()
  private readonly board = new DailyBoard()
  private player = ''
  private enabled = false
  private day = localDay(Date.now())
  private timer = 0
  private readonly modal: Modal
  private readonly home: () => void

  constructor(modal: Modal, home: () => void) {
    this.modal = modal
    this.home = home
    $('#booth').onclick = () => this.configure()
    window.addEventListener('pagehide', () => this.screen.close())
  }

  get active() {
    return this.enabled
  }

  private configure() {
    this.modal(
      'Booth mode',
      `
      <p>Each visitor gets 60 seconds. Keep today’s top five on this device, separate from personal scores.</p>
      <button id="openScreen" class="tool">${icon('monitor')}${this.screen.active ? 'Show' : 'Open'} spectator screen</button>
      <small id="screenInfo" role="status">Move the second window to the other monitor and select fullscreen. Both windows run on this computer.</small>`,
      this.active ? 'Exit booth mode' : 'Play on one screen',
      () => this.switchMode(!this.active),
    )
    $('#openScreen').onclick = () => {
      if (!this.screen.open()) {
        $('#screenInfo').textContent =
          'Pop-up blocked. Allow pop-ups and try again, or play on one screen.'
        return
      }
      $<HTMLDialogElement>('dialog').close()
      this.switchMode(true)
    }
  }

  private switchMode(enabled: boolean) {
    this.enabled = enabled
    $('#booth').setAttribute('aria-pressed', String(enabled))
    $('#booth span').textContent = enabled ? 'Booth on' : 'Booth mode'
    $('#again').innerHTML =
      icon(enabled ? 'arrow' : 'retry') + (enabled ? 'Next player' : 'Play again')
    clearInterval(this.timer)
    if (enabled) this.timer = window.setInterval(() => this.newDay(), 1000)
    else this.screen.close()
    this.home()
  }

  private newDay() {
    const next = localDay(Date.now())
    if (this.day === next) return
    this.day = next
    this.screen.standings(this.board.today())
    if (document.body.dataset.state === 'home') this.home()
    document.querySelector('#daily')?.replaceChildren(...places(this.board.today()))
  }

  welcome() {
    this.player = ''
    const top = this.board.today()[0]
    $('#best').innerHTML =
      icon('trophy') + 'Today’s best <strong>' + (top?.score ?? 0) + ' pts</strong>'
  }

  enter(start: () => void) {
    if (!this.active) return start()
    if (document.body.dataset.state === 'finish') this.home()
    const guest = this.board.guest()
    this.modal(
      'Next player',
      `
      <label for="nickname">Nickname <span>(optional)</span></label>
      <input id="nickname" maxlength="12" placeholder="${guest}" spellcheck="false" autocomplete="off" />
      <small>Use a nickname you’re happy to show on screen. Leave it blank to play as a guest.</small>`,
      'Start game',
      () => {
        this.player = nickname(field.value) || this.board.guest()
        field.value = ''
        start()
      },
    )
    const field = $<HTMLInputElement>('#nickname')
    field.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        $('#accept').click()
      }
    }
    const dialog = $<HTMLDialogElement>('dialog')
    const expire = () =>
      window.setTimeout(() => {
        if (field.isConnected && dialog.open) dialog.close()
      }, 30000)
    let idle = expire()
    field.oninput = () => {
      clearTimeout(idle)
      idle = expire()
    }
    dialog.addEventListener(
      'close',
      () => {
        clearTimeout(idle)
        field.value = ''
      },
      { once: true },
    )
    field.focus()
  }

  scores() {
    this.modal(
      'Today’s top 5',
      '<ol class="places" id="daily"></ol><small>One best run per nickname. Resets at local midnight.</small>',
    )
    $('#daily').replaceChildren(...places(this.board.today()))
    this.returnOnIdle(30000)
  }

  returnOnIdle(delayMs: number) {
    const dialog = $<HTMLDialogElement>('dialog[aria-labelledby="modalTitle"]')
    // A queued close event can arrive after the shared dialog has reopened.
    const view = $('#content > :first-child')
    const current = () => dialog.open && view.isConnected
    const events = new AbortController()
    const options = { signal: events.signal, passive: true, capture: true }
    let timer = 0
    const reset = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!current()) return
        dialog.close()
        this.home()
        $('#start').focus({ preventScroll: true })
      }, delayMs)
    }
    // When focus leaves the dialog, the next Tab can target the document body.
    document.addEventListener('keydown', reset, options)
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'scroll']) {
      dialog.addEventListener(type, reset, options)
    }
    dialog.addEventListener(
      'pointermove',
      (event) => {
        if (event.movementX || event.movementY) reset()
      },
      options,
    )
    dialog.addEventListener(
      'close',
      () => {
        if (current()) return
        clearTimeout(timer)
        events.abort()
      },
      options,
    )
    reset()
  }

  result(result: Result) {
    const rank = this.board.submit(this.player, result)
    return this.player + (rank ? ' · #' + rank + ' today' : '')
  }

  render(game?: Game) {
    if (this.screen.active) this.screen.update(this.board.today(), this.player, game)
  }
}
