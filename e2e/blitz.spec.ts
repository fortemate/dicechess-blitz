import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { puzzles } from '../src/puzzles.ts'
import { cells } from '../src/rules.ts'

const diceByBoard = new Map(puzzles.map((dfen) => [cells(dfen).join(''), dfen.split(' ')[6]]))

// Pin the first draw only for tests that exercise specific move sequences.
async function useFirstDraw(page: Page) {
  await page.addInitScript(() => {
    Math.random = () => 0
  })
}
test('capture, reset, skip, expiry, leaderboard and replay', async ({ page }, info) => {
  await useFirstDraw(page)
  await page.clock.install()
  await page.goto('/')
  const press = async (selector: string) =>
    info.project.use.hasTouch ? page.locator(selector).tap() : page.locator(selector).click()
  await press('#start')
  await press('[data-square=f3]')
  await press('[data-square=f4]')
  await expect(page.locator('.used')).toHaveCount(1)
  await press('#retry')
  await expect(page.locator('.used')).toHaveCount(0)
  await press('[data-face=R]')
  await press('[data-square=f7]')
  await expect(page.locator('#points')).toHaveText('3')
  await press('[data-square=g3]')
  await press('[data-square=c7]')
  await expect(page.locator('#points')).toHaveText('6')
  await press('#skip')
  await page.clock.fastForward(60001)
  await expect(page.locator('#summary')).toContainText('1 skipped')
  await expect(page.locator('#finalScore')).toHaveText('6')
  await expect(page.locator('.stats dd')).toHaveText(['2', '2', '100%'])
  await press('#again')
  await expect(page.locator('#points')).toHaveText('0')
  await press('#exit')
  await press('#accept')
  await page.reload()
  await press('#scores')
  await expect(page.locator('.rank')).toHaveCount(1)
  await expect(page.locator('.rank td')).toHaveText(['6', '2', '2', '100%'])
})
test('keyboard and automatic reset after a round', async ({ page }) => {
  await useFirstDraw(page)
  await page.clock.install()
  await page.goto('/')
  await page.locator('#start').click()
  await page.locator('[data-square=f3]').focus()
  await page.keyboard.press('Enter')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.locator('#points')).toHaveText('3')
  await page.clock.fastForward(60100)
  await expect(page.locator('#finish')).toBeVisible()
  await page.clock.fastForward(10100)
  await expect(page.locator('#start')).toBeVisible()
})
test('standalone file plays without network, including help and licenses', async ({ page }) => {
  await useFirstDraw(page)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/Dice-Chess-Blitz.html').href)
  await expect(page.locator('.cell')).toHaveCount(64)
  const die = page.locator('.brand img')
  await expect(die).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/)
  const dieUrl = await die.evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    return img.src
  })
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', dieUrl)
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    /^data:image\/png;base64,/,
  )
  await page.locator('#help').click()
  await page.getByText('Licenses', { exact: true }).click()
  await expect(page.locator('#licenses')).toContainText('SIL OPEN FONT LICENSE')
  await page.keyboard.press('Escape')
  await page.locator('#accept').click()
  await page.locator('[data-square=f3]').click()
  await page.locator('[data-square=f7]').click()
  await expect(page.locator('#points')).toHaveText('3')
})
test('20 fresh openers remain playable from the home screen', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.locator('#sound').click()
  const recent: string[] = []
  for (let turn = 0; turn < 20; turn++) {
    const before = await page
      .locator('#board .cell')
      .evaluateAll((cells) => cells.map((c) => c.getAttribute('data-piece')).join(''))
    expect(recent.slice(-3)).not.toContain(before)
    recent.push(before)
    await page.locator('.cell.origin').click()
    await expect(page.locator('#points')).toHaveText('0')
    await page.locator('.cell.king.take').click()
    await page.clock.fastForward(60100)
    await expect(page.locator('#captured')).toHaveText('1')
    await expect(page.locator('#finalScore')).toHaveText('3')
    await page.locator('#back').click()
  }
  await page.locator('#scores').click()
  await expect(page.locator('.rank')).toHaveCount(5)
})
test('mixed captures, points and original kings-only records stay distinct after reload', async ({
  page,
}) => {
  await useFirstDraw(page)
  await page.clock.install()
  await page.goto('/')
  await page.evaluate(() =>
    localStorage.setItem(
      'fortemate.blitz.sprint-1',
      JSON.stringify([{ score: 17, date: Date.now(), elapsed: 60000, skipped: 1 }]),
    ),
  )
  await page.reload()
  await expect(page.locator('#best')).toContainText('0 pts')
  await page.locator('#start').click()
  for (const [squares, award] of [
    ['b3 b4 c2 a1 f3 f7', '+1'],
    ['b3 a1 g3 c7', '+2'],
    ['e5 g6', '+3'],
  ]) {
    for (const sq of squares.split(' ')) await page.locator('[data-square=' + sq + ']').click()
    await expect(page.locator('#flash')).toHaveText(award)
  }
  await expect(page.locator('#points')).toHaveText('6')
  await expect(page.locator('#kings')).toHaveText('3')
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('New personal best!')
  await expect(page.locator('.stats dd')).toHaveText(['3', '1', '67%'])
  await page.reload()
  await expect(page.locator('#best')).toContainText('6 pts')
  await page.locator('#best').click()
  await expect(page.locator('.rank td')).toHaveText(['6', '3', '1', '67%'])
  await page.locator('summary').click()
  await expect(page.locator('details li')).toContainText('17 kings')
})

test('board, move hints and headings stay accessible throughout a run', async ({ page }) => {
  await useFirstDraw(page)
  await page.clock.install()
  await page.goto('/')
  const board = page.getByRole('group', { name: 'White to move' })
  await expect(board.getByRole('button')).toHaveCount(64)
  await page.getByRole('button', { name: 'How to play' }).click()
  await expect(page.getByRole('dialog', { name: 'How to play' })).toBeVisible()
  await page.locator('#accept').click()
  const rook = board.getByRole('button', { name: 'f3, white rook, playable' })
  await rook.click()
  await expect(rook).toHaveAccessibleName('f3, white rook, playable, selected')
  await expect(page.getByRole('status')).toHaveText('Choose a highlighted square.')
  await board.getByRole('button', { name: 'f7, black king, move here' }).click()
  await expect(page.getByRole('status')).toHaveText('Perfect! +3 points')
  await expect(board.getByRole('button', { name: /selected|move here/ })).toHaveCount(0)
  await page.clock.fastForward(60100)
  await expect(page.getByRole('heading', { name: 'Time’s up!' })).toBeVisible()
})

test('random dice follow the actual deck on replay and reload', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  const layout = () =>
    page
      .locator('#board .cell')
      .evaluateAll((cells) => cells.map((c) => c.getAttribute('data-piece')).join(''))
  const first = await layout()
  await page.locator('#start').click()
  expect(await layout()).toBe(first)
  const readDice = () =>
    page
      .locator('#dice .die')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-face')).join(''))
  const dice = await readDice()
  expect(dice).toBe(diceByBoard.get(first))
  await page.locator('#retry').click()
  expect(await readDice()).toEqual(dice)
  await page.clock.fastForward(60100)
  await page.locator('#again').click()
  const second = await layout()
  expect(second).not.toBe(first)
  expect(await readDice()).toBe(diceByBoard.get(second))
  await page.locator('#skip').click()
  expect(await readDice()).toBe(diceByBoard.get(await layout()))
  await page.reload()
  expect([first, second]).not.toContain(await layout())
})
