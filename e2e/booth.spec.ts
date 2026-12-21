import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

// These flows depend on the exact f3–f7 opener.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0
  })
})

async function openScreen(page: Page) {
  await page.locator('#booth').click()
  const popup = page.waitForEvent('popup')
  await page.locator('#openScreen').click()
  const screen = await popup
  await screen.setViewportSize({ width: 1280, height: 720 })
  await expect(screen.locator('.places .vacant')).toHaveCount(5)
  return screen
}

async function takeKing(page: Page) {
  await page.locator('[data-square=f3]').click()
  await page.locator('[data-square=f7]').click()
}

for (const offline of [false, true]) {
  test(
    'live spectator view and next player ' + (offline ? 'from a local HTML file' : 'on the web'),
    async ({ page }) => {
      await page.clock.install({ time: new Date(2027, 0, 3, 12) })
      if (offline) await page.context().setOffline(true)
      await page.goto(offline ? pathToFileURL('dist/Dice-Chess-Blitz.html').href : '/')
      const screen = await openScreen(page)
      await expect(page.locator('#verification')).toBeHidden()
      await expect(page.locator('#start')).toHaveText('Start game')
      await expect(page.getByRole('button', { name: /Daily Challenge/ })).toHaveCount(0)
      await expect(screen.locator('.mirror .cell')).toHaveCount(64)
      await expect(screen.locator('.mirror')).toHaveAttribute('inert', '')
      await page.locator('#start').click()
      await page.locator('#nickname').fill('Blitz')
      await page.locator('#accept').click()
      await expect(screen.locator('.entrant')).toHaveText('Blitz')
      await expect(screen.locator('.roll .die')).toHaveCount(3)
      await page.locator('[data-square=f3]').click()
      await page.locator('[data-square=f4]').click()
      await expect(screen.locator('.roll .used')).toHaveCount(1)
      await expect(screen.locator('[data-square=f4]')).toHaveAttribute('data-piece', 'R')
      for (const sq of ['b3', 'b4', 'c2', 'a1', 'g3', 'c7'])
        await page.locator('[data-square=' + sq + ']').click()
      await page.clock.fastForward(11000)
      await expect
        .poll(
          async () =>
            (await screen.locator('.timer').innerText()) ===
            (await page.locator('#clock').innerText()),
        )
        .toBe(true)
      await expect(screen.locator('.timer')).not.toHaveText('1:00')
      await expect(screen.locator('.details')).toContainText('3 pts')
      await page.clock.fastForward(50000)
      await expect(screen.locator('.places li').first()).toContainText('Blitz')
      await expect(page.locator('#summary')).toContainText('#1 today')
      await expect(page.locator('#missed')).toHaveText('1')
      await expect(page.locator('#accuracy')).toHaveText('50%')
      await expect(screen.locator('.details')).toContainText('1 missed · 50% accuracy')
      await page.locator('#again').click()
      await expect(page.locator('#nickname')).toHaveValue('')
      await page.locator('#accept').click()
      await expect(screen.locator('.entrant')).toHaveText('Guest #1')
      await expect(page.locator('#points')).toHaveText('0')
      await page.clock.fastForward(61000)
      await expect(screen.locator('.phase')).toHaveText('Final score')
      await page.clock.fastForward(11000)
      await expect(screen.locator('.phase')).toHaveText('Up next')
      await expect(screen.locator('.places .vacant')).toHaveCount(4)
      await page.locator('#booth').click()
      await page.locator('#accept').click()
      await expect.poll(() => screen.isClosed()).toBe(true)
      await expect(page.locator('#verification')).toBeVisible({ visible: !offline })
      await expect(page.locator('#start')).toHaveText('Play')
      await expect(page.locator('#best')).toContainText('Personal best 0 pts')
    },
  )
}

test('one screen, named player, reload and daily rollover', async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 0, 3, 23, 58, 35) })
  await page.clock.pauseAt(new Date(2027, 0, 3, 23, 58, 45))
  await page.goto('/')
  await page.locator('#booth').click()
  await page.locator('#accept').click()
  await page.locator('#start').click()
  await page.locator('#nickname').fill('Anna')
  await page.locator('#nickname').press('Enter')
  await takeKing(page)
  await page.clock.fastForward(61000)
  await page.reload()
  await page.locator('#booth').click()
  await page.locator('#accept').click()
  await page.locator('#best').click()
  await expect(page.locator('#daily li').first()).toContainText('Anna')
  // Cross midnight while the visitor still has the leaderboard open.
  await page.clock.fastForward(20000)
  await expect(page.locator('#daily')).toBeVisible()
  await expect(page.locator('#daily .vacant')).toHaveCount(5)
  // Refreshing standings must neither cancel nor restart the visitor's countdown.
  await expectIdleReturn(page, 10000)
  await expect(page.locator('#best')).toContainText('0 pts')
})

test('blocked popups and unavailable storage still allow local booth play', async ({ page }) => {
  await page.addInitScript(() => {
    window.open = () => null
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Storage disabled')
      },
    })
  })
  await page.clock.install({ time: new Date(2027, 0, 3, 12) })
  await page.goto('/')
  await page.locator('#booth').click()
  await page.locator('#openScreen').click()
  await expect(page.locator('#screenInfo')).toContainText('blocked')
  await page.locator('#accept').click()
  await page.locator('#start').click()
  await page.locator('#accept').click()
  await takeKing(page)
  await page.clock.fastForward(61000)
  await page.locator('#scores').click()
  await expect(page.locator('#daily li').first()).toContainText('Guest #1')
})

test('closing the display mid-game does not interrupt the game or block reopening', async ({
  page,
}) => {
  await page.goto('/')
  const screen = await openScreen(page)
  await page.locator('#start').click()
  await page.locator('#accept').click()
  await screen.evaluate(() => window.close())
  await expect.poll(() => screen.isClosed()).toBe(true)
  await takeKing(page)
  await expect(page.locator('#points')).toHaveText('3')
  await page.locator('#exit').click()
  await page.locator('#accept').click()
  const restored = await openScreen(page)
  await expect(restored.locator('.phase')).toHaveText('Up next')
  await expect(restored.locator('.entrant')).toHaveText('Beat the clock!')
})

async function pauseClock(page: Page) {
  await page.clock.install({ time: new Date(2027, 0, 3, 12) })
  await page.clock.pauseAt(new Date(2027, 0, 3, 12, 1))
}

async function openStation(page: Page) {
  await pauseClock(page)
  await page.goto('/')
  await page.locator('#booth').click()
  await page.locator('#accept').click()
}

async function expectIdleReturn(page: Page, timeout: number) {
  await page.clock.fastForward(timeout - 1)
  await expect(page.locator('#modalTitle')).toBeVisible()
  await page.clock.fastForward(1)
  await expect(page.locator('#modalTitle')).toBeHidden()
  await expect(page.locator('#home')).toBeVisible()
  await expect(page.locator('#start')).toHaveText('Start game')
  await expect(page.locator('#start')).toBeFocused()
}

test('abandoned scores return directly from results and keep the spectator and standings', async ({
  page,
}) => {
  await pauseClock(page)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/Dice-Chess-Blitz.html').href)
  const screen = await openScreen(page)
  await page.locator('#start').click()
  await page.locator('#accept').click()
  await takeKing(page)
  await page.clock.fastForward(61000)
  await expect(page.locator('#finish')).toBeVisible()
  await page.locator('#scores').click()
  await expectIdleReturn(page, 30000)
  await expect(screen.locator('.phase')).toHaveText('Up next')
  await expect(screen.locator('.places li').first()).toContainText('Guest #1')
  await expect(page.locator('#best')).toContainText('3 pts')
  await page.locator('#start').click()
  await expect(page.locator('#nickname')).toHaveAttribute('placeholder', 'Guest #2')
})

test('activity renews the leaderboard timeout, including scrolling inside the dialog', async ({
  page,
  isMobile,
}) => {
  await openStation(page)
  await page.locator('#best').click()
  const title = page.locator('#modalTitle')
  await page.clock.fastForward(20000)
  if (isMobile) await title.tap()
  else await title.click()
  await page.clock.fastForward(20000)
  await expect(title).toBeVisible()
  await page.keyboard.press('Tab')
  await page.clock.fastForward(20000)
  await expect(title).toBeVisible()
  await title.dispatchEvent('pointermove', { movementX: 4 })
  await page.clock.fastForward(20000)
  await expect(title).toBeVisible()
  await page.locator('#daily').dispatchEvent('wheel', { deltaY: 10 })
  await page.clock.fastForward(20000)
  await expect(title).toBeVisible()
  await page.locator('#daily').dispatchEvent('scroll', { bubbles: false })
  await expectIdleReturn(page, 30000)
})

test('help owns its full minute after closing scores and solo help never expires', async ({
  page,
}) => {
  await openStation(page)
  await page.locator('#scores').click()
  await page.clock.fastForward(29000)
  await page.keyboard.press('Escape')
  await page.locator('#help').click()
  await expectIdleReturn(page, 60000)
  await page.locator('#booth').click()
  await page.locator('#accept').click()
  await page.locator('#help').click()
  await page.clock.fastForward(61000)
  await expect(page.locator('#modalTitle')).toBeVisible()
})

test('closing help manually gives the result screen its normal ten seconds', async ({ page }) => {
  await openStation(page)
  await page.locator('#start').click()
  await page.locator('#accept').click()
  await page.clock.fastForward(61000)
  await page.locator('#help').click()
  await page.clock.fastForward(59000)
  // Wait for the browser's queued close event before advancing the result clock.
  await page.locator('#close').evaluate(
    (button: HTMLButtonElement) =>
      new Promise<void>((resolve) => {
        button.closest('dialog')!.addEventListener('close', () => resolve(), { once: true })
        button.click()
      }),
  )
  await page.clock.fastForward(9999)
  await expect(page.locator('#finish')).toBeVisible()
  await page.clock.fastForward(1)
  await expect(page.locator('#home')).toBeVisible()
})

test('repeated Tab keeps the leaderboard open across focus changes', async ({ page }) => {
  await openStation(page)
  await page.locator('#best').click()
  // Cycle beyond both buttons without assuming where each browser sends focus.
  for (let i = 0; i < 5; i++) {
    await page.clock.fastForward(20000)
    await expect(page.locator('#daily')).toBeVisible()
    await page.keyboard.press('Tab')
  }
  await expectIdleReturn(page, 30000)
})
