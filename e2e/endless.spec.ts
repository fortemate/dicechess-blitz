import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { puzzles } from '../src/puzzles.ts'
import { cells, winningLines } from '../src/rules.ts'

const positions = new Map(puzzles.map((p) => [cells(p).join(''), p]))

// Read the actual board, then drive the same square buttons a player uses.
async function solve(page: Page) {
  const board = await page
    .locator('#board .cell')
    .evaluateAll((tiles) => tiles.map((t) => t.getAttribute('data-piece')).join(''))
  const best = winningLines(positions.get(board)!).sort((a, b) => a.length - b.length)[0]
  await page.evaluate((line) => {
    for (const move of line) {
      for (const square of [move.slice(0, 2), move.slice(2, 4)]) {
        document.querySelector<HTMLButtonElement>('#board [data-square="' + square + '"]')!.click()
      }
    }
  }, best)
}

for (const booth of [false, true]) {
  test(
    'king 31 counts until time expires in ' + (booth ? 'Booth Mode' : 'solo'),
    async ({ page }) => {
      await page.clock.install({ time: new Date(2027, 0, 3, 12) })
      if (!booth) await page.context().setOffline(true)
      await page.goto(booth ? '/' : pathToFileURL('dist/Dice-Chess-Blitz.html').href)
      await page.locator('#sound').click()
      if (booth) {
        await page.locator('#booth').click()
        await page.locator('#accept').click()
      }
      await page.locator('#start').click()
      if (booth) {
        await page.locator('#nickname').fill('Blitz')
        await page.locator('#accept').click()
      }
      for (let i = 0; i < 30; i++) await solve(page)
      await expect(page.locator('#points')).toHaveText('90')
      await page.locator('#skip').click()
      await expect(page.locator('#hint')).toContainText('Same difficulty')
      await solve(page)
      await expect(page.locator('#points')).toHaveText('93')
      await expect(page.locator('#finish')).toBeHidden()
      await page.clock.fastForward(60100)
      await expect(page.locator('#share')).toBeHidden()
      await expect(page.locator('#finalScore')).toHaveText('93')
      await expect(page.locator('#summary')).toContainText('1 skipped')
      await page.reload()
      if (booth) {
        await page.locator('#booth').click()
        await page.locator('#accept').click()
      }
      await page.locator('#scores').click()
      await expect(page.locator('#verifiedStart')).toHaveCount(0)
      await expect(page.locator('.periods')).toHaveCount(0)
      await expect(page.locator(booth ? '#daily li' : '.rank td').first()).toContainText('93')
    },
  )
}
