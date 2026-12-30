import { expect, test, type Locator } from '@playwright/test'
import { useRookDraw } from './solve.ts'

// Automatic darkening can change painted SVGs without changing computed CSS colors.
// Exclude the rounded corners, where the surrounding page is allowed to change.
async function interior(element: Locator, kind: 'board' | 'die') {
  await element.scrollIntoViewIfNeeded()
  const box = await element.boundingBox()
  if (!box) throw new Error('Missing game artwork')
  // Allow two pixels for antialiasing at fractional CSS coordinates in WebKit.
  const inset = Math.ceil(box.width * (kind === 'board' ? 0.02 : 0.08)) + 2
  return element.page().screenshot({
    clip: {
      x: box.x + inset,
      y: box.y + inset,
      width: box.width - 2 * inset,
      height: box.height - 2 * inset,
    },
    animations: 'disabled',
  })
}

test.use({ colorScheme: 'light', reducedMotion: 'reduce' })

for (const scenario of [
  { name: 'home example', url: '/', die: '#exampleDice .current' },
  { name: 'active game', url: '/', die: '#dice [data-face=R]', play: true },
  { name: 'catalog puzzle', url: '/catalog/#2369', die: '#roll i' },
]) {
  test(`${scenario.name} keeps board and die colors when the browser darkens the page`, async ({
    page,
    browserName,
  }) => {
    if (scenario.play) await useRookDraw(page)
    await page.goto(scenario.url)
    if (scenario.play) {
      await page.locator('#verify').uncheck()
      await page.locator('#start').click()
    }
    const board = page.locator('#board')
    const die = page.locator(scenario.die).first()
    await expect(board.locator('.king .piece.black')).toBeVisible()
    await expect(die.locator('.piece.white')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const lightBoard = await interior(board, 'board')
    const lightDie = await interior(die, 'die')

    const catalog = scenario.url.startsWith('/catalog/')
    const surface = page.locator(catalog ? 'dialog[open]' : 'html')
    const light = catalog ? 'rgb(244, 239, 255)' : 'rgb(238, 234, 255)'
    const dark = catalog ? 'rgb(43, 37, 76)' : 'rgb(23, 20, 47)'
    await expect(surface).toHaveCSS('background-color', light)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(surface).toHaveCSS('background-color', dark)
    await expect(surface).toHaveCSS('color', 'rgb(255, 253, 246)')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(surface).toHaveCSS('background-color', light)

    await page.emulateMedia({ colorScheme: 'dark' })
    if (browserName === 'chromium') {
      const session = await page.context().newCDPSession(page)
      await session.send('Emulation.setAutoDarkModeOverride', { enabled: true })
    }
    expect
      .soft((await interior(board, 'board')).equals(lightBoard), 'Board colors changed')
      .toBe(true)
    expect.soft((await interior(die, 'die')).equals(lightDie), 'Die colors changed').toBe(true)
  })
}
