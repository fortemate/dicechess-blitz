// Finalize only the hosted build, after offline.mjs has made the portable file.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const index = 'dist/index.html'
const manifest = 'manifest.webmanifest'
const html = readFileSync(index, 'utf8').replace(
  '</head>',
  `<link rel="manifest" href="./${manifest}" />\n  </head>`,
)
writeFileSync(index, html)

const files = [
  'index.html',
  manifest,
  ...JSON.parse(readFileSync('dist/' + manifest, 'utf8')).icons.map((icon) => icon.src),
  'blitz.svg',
  'blitz-180.png',
  'dice.svg',
  'notices.txt',
  ...readdirSync('dist/assets')
    .sort()
    .map((name) => 'assets/' + name),
]
const entries = files.map((name) => {
  const digest = createHash('sha256')
    .update(readFileSync('dist/' + name))
    .digest('base64')
  return [name === 'index.html' ? './' : name, 'sha256-' + digest]
})
const worker = readFileSync('scripts/service-worker.js', 'utf8')
const assets = JSON.stringify(entries)
const version = createHash('sha256').update(assets).update(worker).digest('hex')
writeFileSync('dist/sw.js', `const version = '${version}'\nconst assets = ${assets}\n${worker}`)
