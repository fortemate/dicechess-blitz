import type { Page } from '@playwright/test'
import { puzzles } from '../src/puzzles.ts'
import { cells, winningLines } from '../src/rules.ts'

const positions = new Map(puzzles.map((p) => [cells(p).join(''), p]))

export function readBoard(page: Page) {
  return page
    .locator('#board .cell')
    .evaluateAll((tiles) => tiles.map((t) => t.getAttribute('data-piece')).join(''))
}

// Read the actual board, then drive the same square buttons a player uses.
export async function solve(page: Page) {
  const board = await readBoard(page)
  const best = winningLines(positions.get(board)!).sort((a, b) => a.length - b.length)[0]
  await page.evaluate((line) => {
    for (const move of line) {
      for (const square of [move.slice(0, 2), move.slice(2, 4)]) {
        document.querySelector<HTMLButtonElement>('#board [data-square="' + square + '"]')!.click()
      }
    }
  }, best)
}
