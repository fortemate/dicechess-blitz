import { site, standalone } from './online.ts'

type InstallPrompt = Event & { prompt(): Promise<unknown> }
const hosted = !standalone && !!document.querySelector('link[rel=manifest]')
let prompt: InstallPrompt | undefined
let installed =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

const guide = document.createElement('details')
guide.id = 'installation'
guide.innerHTML = `
  <summary>Install &amp; play offline</summary>
  <div role="status">Preparing offline play…</div>
  <div id="installSteps"></div>
  <button type="button" hidden>Install Blitz</button>
  <div>Open the app online once. Daily Challenge and public scores need a connection.</div>`
const status = guide.querySelector<HTMLElement>('[role=status]')!
const steps = guide.querySelector<HTMLElement>('#installSteps')!
const install = guide.querySelector('button')!

function refresh() {
  install.hidden = installed || !prompt
  guide.querySelector('summary')!.textContent = installed
    ? 'Offline play'
    : 'Install & play offline'
  const mirror = location.origin === 'https://fortemate.github.io'
  steps.hidden = installed || (!!prompt && !mirror)
  steps.innerHTML = mirror
    ? `For Daily Challenge, install from <a href="${site}">blitz.fortemate.com</a>. Each site has its own profile.`
    : 'On iPhone, use <b>Share → Add to Home Screen</b> in Safari. Your existing records stay in Safari. The app can start with a new profile and settings. On Android, choose <b>Install app</b> in the browser menu.'
}

async function prepareOffline() {
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', {
      updateViaCache: 'none',
    })
    const worker = registration.active ?? registration.installing ?? registration.waiting
    if (!worker) throw new Error('Missing service worker')
    const update = () => {
      if (worker.state === 'activated') status.textContent = 'Ready to play offline.'
      if (worker.state === 'redundant')
        status.textContent = 'Reopen online to prepare offline play.'
    }
    worker.addEventListener('statechange', update)
    update()
  } catch {
    status.textContent = 'Offline setup unavailable. You can still play online.'
  }
}

export function setupInstall() {
  if (!hosted) return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    prompt = event as InstallPrompt
    refresh()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    prompt = undefined
    refresh()
  })
  install.onclick = async () => {
    const request = prompt
    prompt = undefined
    refresh()
    await request?.prompt().catch(() => refresh())
  }
  void prepareOffline()
}

export function addInstallGuide(container: HTMLElement) {
  if (!hosted) return
  refresh()
  guide.open = false
  container.prepend(guide)
}
