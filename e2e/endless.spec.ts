import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { solve } from './solve.ts'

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
