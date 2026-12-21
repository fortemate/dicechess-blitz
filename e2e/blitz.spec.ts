import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { homeExample, puzzles } from '../src/puzzles.ts'
import { solve } from './solve.ts'
import { cells, winningLines } from '../src/rules.ts'

const puzzleByBoard = new Map(puzzles.map((dfen) => [cells(dfen).join(''), dfen]))
const diceFor = (board: string) => puzzleByBoard.get(board)!.split(' ')[6]

// Pin the first draw only for tests that exercise specific move sequences.
async function useFirstDraw(page: Page) {
  await page.addInitScript(() => {
    Math.random = () => 0
  })
}
test('miss, capture, expiry, leaderboard and replay', async ({ page }, info) => {
  await useFirstDraw(page)
  await page.clock.install()
  await page.goto('/')
  const press = async (selector: string) =>
    info.project.use.hasTouch ? page.locator(selector).tap() : page.locator(selector).click()
  await press('#start')
  await press('[data-square=f3]')
  await press('[data-square=f4]')
  await expect(page.locator('.used')).toHaveCount(1)
  await expect(page.locator('#retry')).toHaveCount(0)
  for (const sq of ['b3', 'b4', 'c2', 'a1']) await press('[data-square=' + sq + ']')
  await expect(page.locator('#flash')).toHaveText('+0')
  await expect(page.locator('#hint')).toContainText('Miss!')
  await expect(page.locator('.used')).toHaveCount(0)
  await expect(page.locator('#points')).toHaveText('0')
  await press('[data-square=g3]')
  await press('[data-square=c7]')
  await expect(page.locator('#points')).toHaveText('3')
  await solve(page)
  await expect(page.locator('#points')).toHaveText('6')
  await expect(page.locator('#skip')).toHaveCount(0)
  await page.clock.fastForward(60001)
  await expect(page.locator('#summary')).not.toContainText('skipped')
  await expect(page.locator('#finalScore')).toHaveText('6')
  await expect(page.locator('.stats dd')).toHaveText(['2', '2', '1', '67%', '100%'])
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
  await expect(page.locator('#run')).toBeVisible()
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
test('Play, verification and the example board fit small screens', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await expect(page.locator('#home').getByText('Daily Challenge')).toHaveCount(0)
  await play.hover()
  await expect(play).toHaveCSS('transform', 'none')
  await expect(play).toHaveCSS('transition-duration', '0s')
  for (const [width, height] of [
    [320, 568],
    [640, 320],
    [390, 844],
    [800, 600],
  ]) {
    await page.setViewportSize({ width, height })
    for (const selector of ['#start', '#verification', '#best', '#example', '#stage']) {
      await expect(page.locator(selector)).toBeInViewport({ ratio: 0.99 })
    }
    const board = await page.locator('#stage').boundingBox()
    expect(board!.width).toBeCloseTo(board!.height, 0)
  }
})

test('standalone file plays without network, including help and licenses', async ({ page }) => {
  await useFirstDraw(page)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('dist/Dice-Chess-Blitz.html').href)
  await expect(page.locator('#verification')).toBeHidden()
  await expect(page.getByRole('button', { name: /Daily Challenge/ })).toHaveCount(0)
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
  await expect(page.locator('link[rel=manifest], #installation')).toHaveCount(0)
  await page.getByText('Licenses', { exact: true }).click()
  await expect(page.locator('#licenses')).toContainText('SIL OPEN FONT LICENSE')
  await page.keyboard.press('Escape')
  await page.locator('#accept').click()
  await page.locator('#start').click()
  await page.locator('[data-square=f3]').click()
  await page.locator('[data-square=f7]').click()
  await expect(page.locator('#points')).toHaveText('3')
})
test('the standalone build also stays local when served over HTTP', async ({ page }) => {
  await page.clock.install()
  const calls: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) calls.push(request.url())
  })
  await page.goto('/Dice-Chess-Blitz.html#daily')
  await expect(page.locator('#dailyDialog')).toBeHidden()
  await expect(page.locator('link[rel=manifest]')).toHaveCount(0)
  expect(
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)),
  ).toBe(0)
  await expect(page.locator('#verification')).toBeHidden()
  await expect(page.getByRole('button', { name: /Daily Challenge/ })).toHaveCount(0)
  await page.locator('#scores').click()
  await expect(page.locator('.periods')).toHaveCount(0)
  await page.locator('#close').click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.clock.fastForward(60100)
  await expect(page.locator('#finish')).toBeVisible()
  await expect(page.locator('#share')).toBeHidden()
  expect(calls).toEqual([])
})

async function layout(page: Page) {
  return page
    .locator('#board .cell')
    .evaluateAll((cells) => cells.map((c) => c.getAttribute('data-piece')).join(''))
}

async function expectExample(page: Page) {
  await expect(page.locator('.route')).toBeVisible()
  expect(await layout(page)).toBe(cells(homeExample).join(''))
  await expect(page.locator('.origin')).toHaveAttribute('data-square', 'f3')
  await expect(page.locator('.origin')).toHaveAttribute('data-piece', 'R')
  await expect(page.locator('.king')).toHaveAttribute('data-square', 'f7')
}

test('the same rook illustration returns between 20 fresh playable openings', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.locator('#sound').click()
  const recent: string[] = []
  for (let turn = 0; turn < 20; turn++) {
    await expectExample(page)
    await page.locator('#start').click()
    await expect(page.locator('.route')).toBeHidden()
    const before = await layout(page)
    expect(recent.slice(-3)).not.toContain(before)
    recent.push(before)
    const puzzle = puzzleByBoard.get(before)!
    const [move] = winningLines(puzzle).find((line) => line.length === 1)!
    await page.locator('[data-square=' + move.slice(0, 2) + ']').click()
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
    ['e5 c4 e2 e7', '+3'],
  ]) {
    for (const sq of squares.split(' ')) await page.locator('[data-square=' + sq + ']').click()
    await expect(page.locator('#flash')).toHaveText(award)
  }
  await expect(page.locator('#points')).toHaveText('6')
  await expect(page.locator('#kings')).toHaveText('3')
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('New personal best!')
  await expect(page.locator('.stats dd')).toHaveText(['3', '1', '0', '100%', '67%'])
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
  await expect(page.getByRole('region', { name: /Example: white rook/ })).toBeVisible()
  const board = page.getByRole('group', { name: 'White to move' })
  await expect(board).toHaveCount(0)
  await expect(page.locator('#board')).toHaveAttribute('inert', '')
  await page.getByRole('button', { name: 'How to play' }).click()
  await expect(page.getByRole('dialog', { name: 'How to play' })).toBeVisible()
  await page.locator('#accept').click()
  await page.locator('#start').click()
  await expect(board.getByRole('button')).toHaveCount(64)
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
  await expectExample(page)
  await page.locator('#verify').uncheck()
  await page.locator('#start').click()
  const first = await layout(page)
  const readDice = () =>
    page
      .locator('#dice .die')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-face')).join(''))
  const dice = await readDice()
  expect(dice).toBe(diceFor(first))
  await expect(page.locator('#retry')).toHaveCount(0)
  await page.clock.fastForward(60100)
  await page.locator('#again').click()
  const second = await layout(page)
  expect(second).not.toBe(first)
  expect(await readDice()).toBe(diceFor(second))
  await solve(page)
  expect(await layout(page)).not.toBe(second)
  expect(await readDice()).toBe(diceFor(await layout(page)))
  await page.reload()
  await expectExample(page)
  await page.locator('#start').click()
  expect([first, second]).not.toContain(await layout(page))
})
