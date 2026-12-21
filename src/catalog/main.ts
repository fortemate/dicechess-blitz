import '@fontsource-variable/dm-sans'
import '@fontsource/anton/latin-400.css'
import './style.css'
import { icon, piece, pieceNames, spark } from '../art.ts'
import { puzzles } from '../puzzles.ts'
import { cells, squares } from '../rules.ts'
import { boardIndex, gameHistory, groups, queenIndex } from './boards.ts'

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!
const dialog = document.querySelector('dialog')!
const replay = document.querySelector<HTMLAnchorElement>('#replay')!
const boardNumber = document.querySelector<HTMLInputElement>('#number')!
const count = puzzles.length
let index = 0
let returningToMap = false

function renderMap(group: (typeof groups)[number]) {
  const { start, end, columns, label, color } = group
  const size = end - start
  const rows = Math.ceil(size / columns)
  const button = document.createElement('button')
  button.className = 'pool'
  button.style.setProperty('--color', color)
  button.style.flex = String(columns)
  button.innerHTML = `<canvas aria-hidden="true"></canvas>
    <span><strong>${size.toLocaleString('en-US')}</strong> <b>${label}</b></span>`
  const canvas = button.querySelector('canvas')!
  const tile = 20
  canvas.width = columns * tile
  canvas.height = rows * tile
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < size; i++) {
    const x = (i % columns) * tile + 2
    const y = Math.floor(i / columns) * tile + 2
    ctx.fillStyle = color
    ctx.fillRect(x, y, 16, 16)
    cells(puzzles[start + i]).forEach((c, j) => {
      if (c === ' ') return
      ctx.fillStyle = c === c.toLowerCase() ? '#201a42' : '#fffdf7'
      ctx.fillRect(x + (j % 8) * 2, y + Math.floor(j / 8) * 2, 2, 2)
    })
  }
  button.onclick = (event) => {
    if (event.target !== canvas) return openBoard(start)
    const rect = canvas.getBoundingClientRect()
    const col = Math.floor(((event.clientX - rect.left) * columns) / rect.width)
    const row = Math.floor(((event.clientY - rect.top) * rows) / rect.height)
    if (col < 0 || col >= columns || row < 0 || row >= rows) return
    const i = start + row * columns + col
    if (i < end) openBoard(i)
  }
  get('#map').append(button)
}

function pieceLabel(c: string) {
  return (c === c.toUpperCase() ? 'White ' : 'Black ') + pieceNames[c.toLowerCase()]
}

function renderBoard(i: number) {
  index = i
  const group = groups.find((g) => i < g.end)!
  const dfen = puzzles[i]
  const layout = cells(dfen)
  const dice = [...dfen.split(' ')[6]]
  get('#title').textContent = 'Board ' + (i + 1).toLocaleString('en-US') + ' · ' + group.label
  const board = get('#board')
  const description = ['White to move']
  board.innerHTML = layout
    .map((c, j) => {
      const square = squares[j]
      const rank = j % 8 === 0 ? '<b>' + square[1] + '</b>' : ''
      const file = j >= 56 ? '<em>' + square[0] + '</em>' : ''
      if (c !== ' ') description.push(pieceLabel(c) + ' on ' + square)
      const shade = (j + Math.floor(j / 8)) % 2 ? 'dark' : ''
      return `<div aria-hidden="true" data-square="${square}" class="${c === 'k' ? 'king' : shade}">${rank}${file}${c === ' ' ? '' : piece(c)}</div>`
    })
    .join('')
  board.setAttribute('aria-label', description.join(', '))
  get('#roll').innerHTML = dice.map((c) => '<i>' + piece(c) + '</i>').join('')
  get('#roll').setAttribute('aria-label', 'Roll: ' + dice.map(pieceLabel).join(', '))
  const { url, move, color } = gameHistory(i)
  replay.href = url
  get('#turn').textContent = 'Move ' + move + ' · ' + color
  get('#orientation').textContent =
    color === 'Black'
      ? 'White to move here. For Black’s turns in the replay, Blitz flips the ranks and swaps colors.'
      : 'White to move here and in the original game on DiceChess.com.'
  if (!dialog.open) dialog.showModal()
}

function openBoard(i: number) {
  const hash = '#' + (i + 1)
  if (dialog.open) history.replaceState(history.state, '', hash)
  else history.pushState({ fromMap: true }, '', hash)
  renderBoard(i)
}

function restore() {
  returningToMap = false
  const i = boardIndex(location.hash)
  if (i === undefined) dialog.close()
  else renderBoard(i)
}

function closeBoard() {
  if (returningToMap) return
  if (history.state?.fromMap) {
    // The board entry remains active until the browser completes the traversal.
    returningToMap = true
    history.back()
  } else {
    history.replaceState(null, '', location.pathname + location.search)
    dialog.close()
  }
}

function shift(offset: number) {
  openBoard((index + offset + count) % count)
}

get('h1').insertAdjacentHTML('beforeend', spark + spark)
get('.play').insertAdjacentHTML('afterbegin', icon('play'))
groups.forEach(renderMap)
get('#sample').onclick = () => openBoard(queenIndex)
get('#random').onclick = () => openBoard(Math.floor(Math.random() * count))
boardNumber.max = String(count)
document.querySelector('form')!.onsubmit = (event) => {
  event.preventDefault()
  openBoard(boardNumber.valueAsNumber - 1)
}
get('#prev').onclick = () => shift(-1)
get('#next').onclick = () => shift(1)
get('#close').innerHTML = icon('close')
get('#close').onclick = closeBoard
dialog.oncancel = (e) => {
  e.preventDefault()
  closeBoard()
}
dialog.onkeydown = (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const { columns, start, end } = groups.find((g) => index < g.end)!
  const steps: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowUp: index - columns < start ? end - start - columns : -columns,
    ArrowDown: index + columns >= end ? start - end + columns : columns,
  }
  if (Object.hasOwn(steps, event.key)) {
    event.preventDefault()
    shift(steps[event.key])
  }
}
globalThis.addEventListener('hashchange', restore)
restore()
