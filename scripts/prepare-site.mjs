import { appendFileSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'

copyFileSync('docs/preview.png', 'dist/preview.png')

// Keep the notices in both builds in sync with dependency updates.
const engine = JSON.parse(
  readFileSync('node_modules/@fortemate/dicechess-engine/package.json', 'utf8'),
)
const notices = 'dist/notices.txt'
writeFileSync(
  notices,
  readFileSync(notices, 'utf8').replace(
    /Dice Chess Engine \S+ \|/,
    `Dice Chess Engine ${engine.version} |`,
  ),
)

const revision = process.env.GITHUB_SHA
if (revision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid build revision')
  const source = `https://github.com/fortemate/dicechess-blitz/tree/${revision}`
  const html = readFileSync('dist/index.html', 'utf8')
    .replace('preview.png"', `preview.png?v=${revision.slice(0, 8)}"`)
    .replace('</head>', `<link rel="alternate" href="${source}" title="Source code" />\n  </head>`)
  writeFileSync('dist/index.html', html)
  appendFileSync(notices, `\nSource for this build: ${source}\n`)
}
