import positions from './positions.json' with { type: 'json' }

// The f3–f7 animation always shows the original rook example, outside the draw.
export const homeExample = 'r7/1p3k2/6p1/2n5/3P3b/1P3R2/2N3P1/1K6 w - - 0 1 RNP'

export const catalog = positions
export const puzzles = Object.values(catalog).flat()
