import type { Score } from './score.ts'

import { publish, type Proof } from './online.ts'

const share = document.querySelector<HTMLButtonElement>('#share')!
const dialog = document.querySelector<HTMLDialogElement>('#shareDialog')!
const create = document.querySelector<HTMLButtonElement>('#createLink')!
const send = document.querySelector<HTMLButtonElement>('#sendLink')!
const copy = document.querySelector<HTMLButtonElement>('#copyLink')!
const input = document.querySelector<HTMLInputElement>('#resultUrl')!
const status = document.querySelector('#shareStatus')!

copy.onclick = async () => {
  input.select()
  try {
    await navigator.clipboard.writeText(input.value)
    status.textContent = 'Link copied!'
  } catch {
    status.textContent = 'Select the link and copy it manually.'
  }
}

send.onclick = async () => {
  try {
    await navigator.share({ title: 'Dice Chess Blitz', url: input.value })
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError'))
      status.textContent = 'Try copying the link instead.'
  }
}

export function offerShare(
  result: Score,
  booth: boolean,
  pause: () => void,
  resume: () => void,
  proof?: Proof,
) {
  share.hidden = booth || location.protocol === 'file:'
  if (share.hidden) return
  let url = ''
  let pending = false
  let message = ''
  function refresh() {
    input.value = url
    input.hidden = copy.hidden = !url
    send.hidden = !url || !navigator.share
    create.hidden = !!url
    create.disabled = pending
    status.textContent = message
  }
  dialog.onclose = resume
  function openShare() {
    pause()
    refresh()
    dialog.showModal()
  }
  share.onclick = openShare
  create.onclick = async () => {
    if (pending || url) return
    pending = true
    message = 'Creating link…'
    refresh()
    try {
      url = await publish(result, proof)
      message = 'Your link is ready.'
    } catch {
      message = 'Could not create a link. Check your connection and try again.'
    } finally {
      pending = false
      // An earlier attempt may finish while another round is on screen.
      if (dialog.open && share.onclick === openShare) refresh()
    }
  }
}
