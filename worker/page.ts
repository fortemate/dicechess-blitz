import { type Score, accuracy, efficiency } from '../src/score.ts'
import { icon } from '../src/art.ts'

declare const GAME_CSS: string
const site = 'https://blitz.fortemate.com'

function unit(score: number) {
  return score === 1 ? 'point' : 'points'
}

function stats(r: Score) {
  const items = [
    [r.kings, 'Kings'],
    [r.perfect, 'Perfect'],
  ]
  if (typeof r.missed === 'number') {
    items.push([r.missed, 'Missed'], [accuracy(r.kings, r.missed) + '%', 'Accuracy'])
  }
  items.push([efficiency(r) + '%', 'Efficiency'])
  const details = items
    .map(([value, label]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`)
    .join('')
  return `<h1>Can you beat this?</h1>
 <div id="total">${icon('trophy')}${r.score}<span id="unit">${unit(r.score)}</span></div>
 <p id="summary">60 seconds${r.skipped ? ` · ${r.skipped} skipped` : ''}</p>
 <dl class="stats">${details}</dl>`
}

export function resultPage(id: string, r: (Score & { verified: number }) | null) {
  const badge = r?.verified ? 'Moves and score verified' : 'Player-shared score · Unverified'
  const title = r
    ? `${r.score} ${unit(r.score)} · Dice Chess Blitz`
    : 'Result unavailable · Dice Chess Blitz'
  const attempts =
    typeof r?.missed === 'number'
      ? ` · ${r.missed} missed · ${accuracy(r.kings, r.missed)}% accuracy`
      : ''
  const description = r
    ? `${r.kings} kings · ${r.perfect} perfect${attempts} · ${efficiency(r)}% efficiency. Can you beat this in 60 seconds?`
    : 'This link has expired or does not exist.'
  const content = r ? stats(r) : `<h1>Result unavailable</h1><p>${description}</p>`
  return new Response(
    `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="robots" content="noindex">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${site}/preview.png">
<meta property="og:url" content="${site}/r/${id}">
<meta property="og:type" content="website">
<link rel="icon" href="/blitz.svg"><link rel="stylesheet" href="${GAME_CSS}">
<link rel="stylesheet" href="/result.css"></head>
<body><main id="card">
<div class="brand"><img src="/blitz.svg" width="36" height="36" alt="">Dice Chess Blitz</div>
<section>${content}
<a class="primary" href="/">Play Dice Chess Blitz</a></section>
<footer>${r ? badge + '<br>' : ''}<a href="https://github.com/fortemate/dicechess-blitz">Fortemate · Source code</a></footer>
</main></body></html>`,
    {
      status: r ? 200 : 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  )
}
