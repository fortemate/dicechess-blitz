// Bundle the static Vite build for a double-clickable, offline booth demo.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const read = (path) => readFileSync(join('dist', path), 'utf8')
function dataUrl(path, type) {
  return 'data:' + type + ';base64,' + readFileSync(join('dist', path)).toString('base64')
}
const html = read('index.html')
  .replace('<body>', '<body data-standalone>')
  .replace(/<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/, (_, path) => {
    const css = read(path).replace(
      /url\(["']?(?:\.\/)?([^"')]+\.woff2?)["']?\)/g,
      (_, name) => 'url(' + dataUrl('assets/' + name, 'font/' + name.split('.').pop()) + ')',
    )
    return '<style>' + css + '</style>'
  })
  .replace(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/, (_, path) => {
    const script = read(path)
      .replace(/<\/script/gi, String.raw`<\/script`)
      .replace('./notices.txt', '#licenses')
    return '<script type="module">' + script + '</script>'
  })
  .replaceAll('./blitz.svg', dataUrl('blitz.svg', 'image/svg+xml'))
  .replaceAll('./blitz-180.png', dataUrl('blitz-180.png', 'image/png'))
  .replaceAll('./dice.svg', dataUrl('dice.svg', 'image/svg+xml'))
  .replace(
    '</body>',
    () =>
      '<dialog id="licenses"><form method="dialog"><button>Close licenses</button></form><pre style="white-space:pre-wrap">' +
      read('notices.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</pre></dialog><script>document.addEventListener("click",e=>{if(e.target.getAttribute("href")==="#licenses"){e.preventDefault();document.getElementById("licenses").showModal()}})</script></body>',
  )
if (/(?:href|src)="\.\/assets/.test(html)) throw new Error('Unbundled asset')
writeFileSync('dist/Dice-Chess-Blitz.html', html)
