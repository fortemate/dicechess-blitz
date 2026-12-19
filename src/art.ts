const shapes: Record<string, string> = {
  p: '<path d="M20 50Q26 43 26 35C15 29 19 13 32 13S49 29 38 35Q38 43 44 50Z"/><path class="detail" d="M23 34Q32 37 41 34"/><path class="shine" d="M25 24Q26 19 31 19"/>',
  r: '<path d="M17 51Q23 39 21 25L15 21V10H23V16H28V10H36V16H41V10H49V21L43 25Q41 39 47 51Z"/><path class="detail" d="M21 25H43M20 29H44"/><path class="shine" d="M27 33L26 42"/>',
  n: '<path d="M17 51Q18 40 30 33L23 34L17 39Q10 38 11 31L20 19L19 12L27 14L33 8L34 14Q55 18 49 51Z"/><path class="detail" d="M30 33Q35 31 36 27M23 23L25 22M16 33L17 32"/><path class="shine" d="M37 20Q44 24 44 32"/>',
  b: '<path d="M17 51Q26 43 24 37Q8 26 31 11Q54 26 40 37Q37 43 47 51Z"/><path class="detail" d="M22 37H42M38 17L31 26"/><circle cx="31" cy="10" r="4"/><path class="shine" d="M25 24L24 28"/>',
  k: '<path d="M32 6V21M26 11H38" stroke-width="4"/><path d="M18 50L21 40Q8 27 16 21Q22 16 32 23Q42 16 48 21Q56 27 43 40L46 50Z"/><path d="M32 23V32M20 40Q32 36 44 40M20 45Q32 41 44 45"/><path class="shine" d="M19 26Q19 29 22 32"/>',
  q: '<path d="M17 51L21 40L12 17L25 28L32 10L39 28L52 17L43 40L47 51Z"/><circle cx="12" cy="16" r="4"/><circle cx="52" cy="16" r="4"/><circle cx="32" cy="10" r="4"/><path d="M20 39Q32 35 44 39M20 44Q32 40 44 44"/><path class="shine" d="M30 31L32 26"/>',
}
export const pieceNames: Record<string, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
}
export function piece(c: string) {
  const key = c.toLowerCase(),
    black = c === key
  return `<svg class="piece ${black ? 'black' : 'white'}" viewBox="0 0 64 64" aria-hidden="true">
 <g stroke="var(--line)" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" fill="var(--body)">
 ${shapes[key]}
 <path d="M16 50Q16 48 20 48H44Q48 48 48 50L51 55Q52 58 48 58H16Q12 58 13 55Z"/>
 <path d="M17 54H47" stroke="var(--shade)" stroke-width="3"/>
 </g></svg>`
}
const icons: Record<string, string> = {
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3" fill="#dfd7ff"/><path d="M7 3v4M17 3v4M3 10h18m6 5 2 2 4-4"/>',
  monitor:
    '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M13 6l-4 5h6l-4 4"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
  play: '<path stroke="none" fill="currentColor" d="M5 4c0-1.6 1.5-2.2 2.8-1.4l13 8c1 .6 1 2.2 0 2.8l-13 8C6.5 22.2 5 21.6 5 20Z"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 2.6M12 17h.01"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 5q6 7 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5"/>',
  share:
    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5 15.4 6.5M8.6 13.5 15.4 17.5"/>',
  trophy: '<path d="M6 4h12v5c0 10-12 10-12 0ZM6 6H2q0 7 6 7M18 6h4q0 7-6 7M12 16v4M8 21h8"/>',
  retry: '<path d="M4 10a8.2 8.2 0 1 1 1.2 7M4 4v6h6"/>',
  close: '<path d="M5 5l14 14m0-14L5 19"/>',
  timer: '<circle cx="12" cy="14" r="8"/><path d="M9 2h6m-3 0v4m0 8 3-4m3-2 2-2"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  flag: '<path d="M5 21V4q4-3 8-1t7 0v10q-3 2-7 0t-8 1"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8 10-13h-7Z" fill="currentColor"/>',
}
export function icon(name: string) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
}
export const spark =
  '<svg viewBox="0 0 44 48" class="spark" aria-hidden="true"><path d="M22 2Q24 22 42 24Q24 26 22 46Q19 26 2 24Q19 22 22 2Z" fill="#ffdb48" stroke="#211d42" stroke-linejoin="round" stroke-width="3.5"/></svg>'
