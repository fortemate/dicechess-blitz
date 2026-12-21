// Fixed expectations for a real KKR opening. The rook can capture immediately
// or leave the h-file target out of reach after spending its only die.
export const opening = {
  seed: 592,
  board: '8/4P3/7k/p2N4/P2P2NR/5PK1/1PP5/8 w - - 0 1 KKR',
  capture: 'h4h6',
  miss: ['h4h1', 'g3f2', 'f2e1'],
  nextCapture: 'c4c3',
} as const

// Zero-based catalog indices at the opening, wave transitions and first repeat.
export const checkpoints = [0, 1, 2, 5, 8, 12, 14, 15, 18, 19, 20, 21, 25, 29, 30]
export const seed42Indices = [
  721, 537, 1967, 3242, 3784, 3592, 2159, 3199, 2406, 564, 1006, 2482, 2118, 2444, 205,
]
