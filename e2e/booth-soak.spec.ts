import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { monitorBooth } from './booth-performance.ts'
import { readBoard, solve } from './solve.ts'

const realTime = process.env.BOOTH_REALTIME === '1'
const rounds = Number(process.env.BOOTH_ROUNDS ?? 12)

async function openBooth(page: Page) {
  await page.context().setOffline(true)
  if (!realTime) await page.clock.install({ time: new Date(2027, 0, 3, 12) })
  await page.goto(pathToFileURL('dist/Dice-Chess-Blitz.html').href)
  await page.locator('#booth').click()
  const popup = page.waitForEvent('popup')
  await page.locator('#openScreen').click()
  const screen = await popup
  await expect(screen.locator('.places .vacant')).toHaveCount(5)
  return screen
}

async function waitForClock(page: Page, remaining: number) {
  await page.waitForFunction(
    (limit) => {
      const label = document.querySelector('#clock')!.textContent!
      return label.startsWith('0:') && Number(label.slice(2)) <= limit
    },
    remaining,
    { timeout: 60_000 },
  )
}

// Pace the captures throughout the minute. In real time the game drives every
// transition, including expiry and the automatic return to the welcome screen.
async function play(page: Page, screen: Page, kings: number) {
  await expect(page.locator('#points')).toHaveText('0')
  await expect(screen.locator('.phase')).toHaveText('Now playing')
  await expect(screen.locator('.timer')).toHaveText('1:00')
  await expect(screen.locator('.roll .die')).toHaveCount(3)
  await expect(page.locator('#retry')).toHaveCount(0)
  for (let i = 0; i < kings; i++) {
    if (realTime && i > 0) await waitForClock(page, 60 - Math.floor((50 * i) / (kings - 1)))
    await solve(page)
  }
  if (realTime) await waitForClock(page, 5)
  else await page.clock.fastForward(55_000)
  await expect(page.locator('#run')).toBeVisible()
  await expect(screen.locator('.timer')).toHaveText(/^0:0[1-5]$/)
  await expect(screen.locator('.details')).toHaveText(
    `${kings * 3} pts · ${kings} ${kings === 1 ? 'king' : 'kings'} · ${kings} perfect`,
  )
  await expect(screen.locator('.mirror .cell')).toHaveCount(64)
  expect(await readBoard(screen)).toBe(await readBoard(page))
  if (!realTime) await page.clock.fastForward(6000)
  await expect(page.locator('#finish')).toBeVisible({ timeout: 8000 })
  await expect(page.locator('#finalScore')).toHaveText(String(kings * 3))
  await expect(page.locator('#summary')).not.toContainText('skipped')
  await expect(screen.locator('.phase')).toHaveText('Final score')
}

type Row = { name: string; score: number }

// Everyone plays perfectly, so equal scores keep arrival order.
function recordBest(leaders: Row[], name: string, score: number) {
  const prior = leaders.find((row) => row.name === name)
  if (prior) prior.score = Math.max(prior.score, score)
  else if (score) leaders.push({ name, score })
  leaders.sort((a, b) => b.score - a.score)
  leaders.splice(5)
}

async function checkStandings(screen: Page, rows: Row[]) {
  const filled = screen.locator('.places li:not(.vacant)')
  await expect(filled.locator('span')).toHaveText(rows.map((row) => row.name))
  await expect(filled.locator('strong')).toHaveText(rows.map((row) => row.score + ' pts'))
  await expect(screen.locator('.places li')).toHaveCount(5)
}

test('offline booth serves consecutive visitors without reloading either window', async ({
  page,
  context,
  browserName,
}, info) => {
  if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 1000)
    throw new Error('BOOTH_ROUNDS must be an integer from 1 to 1000')
  test.setTimeout(30_000 + rounds * (realTime ? 80_000 : 5000))
  const errors: string[] = []
  context.on('weberror', (event) => errors.push(event.error().message))
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url())
  })
  const screen = await openBooth(page)
  const monitor =
    browserName === 'chromium' ? await monitorBooth(page, screen, realTime, info) : undefined
  const leaders: Row[] = []
  let day = await screen.locator('.eventDate').innerText()
  let captures = 0
  for (let i = 0; i < rounds; i++) {
    await test.step('Visitor ' + (i + 1), async () => {
      // Alternate the staff shortcut and the unattended handoff.
      const automatic = i % 2 === 1 || i === rounds - 1
      const kings = [5, 6, 0, 2, 4, 1, 3, 7][i % 8]
      const name = kings ? 'Player ' + (i % 7) : 'Guest #1'
      await page.locator(i % 2 ? '#again' : '#start').click()
      await expect(page.locator('#nickname')).toHaveValue('')
      if (kings) await page.locator('#nickname').fill(name)
      await page.locator('#accept').click()
      await expect(screen.locator('.entrant')).toHaveText(name)
      await play(page, screen, kings)
      captures += kings
      const date = await screen.locator('.eventDate').innerText()
      if (date !== day) {
        leaders.length = 0
        day = date
      }
      recordBest(leaders, name, kings * 3)
      await checkStandings(screen, leaders)
      if (automatic) {
        if (!realTime) await page.clock.fastForward(11_000)
        await expect(page.locator('#start')).toBeVisible({ timeout: 15_000 })
        await expect(screen.locator('.phase')).toHaveText('Up next')
        await expect(screen.locator('.entrant')).toHaveText('Beat the clock!')
      }
      expect(context.pages()).toHaveLength(2)
      expect(errors).toEqual([])
    })
    await monitor?.record(i + 1, i === rounds - 1)
    if (realTime || (i + 1) % 50 === 0) console.log(`Completed ${i + 1}/${rounds} rounds`)
  }
  await page.locator('#booth').click()
  await page.locator('#accept').click()
  await expect.poll(() => screen.isClosed()).toBe(true)
  await expect(page.locator('#best')).toContainText('Personal best 0 pts')
  expect(errors).toEqual([])
  console.log({ realTime, rounds, captures })
})
