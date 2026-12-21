// Fixed expectations for a real KKR opening. The rook can capture immediately
// or leave the g-file target out of reach after spending its only die.
export const opening = {
  seed: 592,
  board: 'r1b1r3/pp4k1/3N3p/5PR1/5P2/8/PP2p2P/2K2B2 w - - 0 1 KKR',
  capture: 'g5g7',
  miss: ['g5g1', 'c1b1', 'b1a1'],
  nextCapture: 'e5e7',
} as const

// Zero-based catalog indices at the opening, wave transitions and first repeat.
export const checkpoints = [0, 1, 2, 5, 8, 12, 14, 15, 18, 19, 20, 21, 25, 29, 30]
export const seed42Indices = [
  721, 537, 1967, 3242, 3784, 3592, 2159, 3199, 2406, 564, 1006, 2482, 2118, 2444, 205,
]
