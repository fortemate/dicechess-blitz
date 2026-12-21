import { test, expect, type Page } from '@playwright/test'
import { replayVersion as version } from '../scripts/version.ts'
import { opening } from '../tests/draw-fixtures.ts'
import { playMoves } from './solve.ts'

const id = 'cdb39f63-a4e0-4bb3-9eb3-36de394acdb3'
const token = '9ce8590d-dcdd-4664-9f22-a453ea2ef075'
const score = { score: 3, kings: 1, perfect: 1, skipped: 0, missed: 0 }

async function expectPlayPeriods(page: Page) {
  await expect(page.locator('.periods button')).toHaveText(['Personal', 'Today', 'All time'])
  await expect(page.locator('#content')).not.toContainText('Daily')
}

async function finishPlay(page: Page) {
  await page.locator('#start').click()
  await playMoves(page, opening.capture)
  await page.clock.fastForward(60100)
  await expect(page.locator('#rankScore')).toBeVisible()
}

test('a verified score stays private until posting, with rename and confirmed withdrawal', async ({
  page,
}) => {
  const calls: unknown[] = []
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const data = req.postDataJSON()
    if (path === '/api/sessions')
      return route.fulfill({
        status: 201,
        json: { id, token, seed: opening.seed, alias: 'Rook-12345678', version: data.version },
      })
    if (path === '/api/sessions/finish') return route.fulfill({ json: score })
    calls.push([path, data, req.headers().authorization])
    const name = data.name
    if (name === 'Taken') return route.fulfill({ status: 409 })
    const row = { ...score, name, mine: true }
    return route.fulfill({
      json: {
        name,
        today: name ? [{ ...row, rank: 1, total: 9 }] : [],
        all: name ? [{ ...row, rank: 2, total: 100 }] : [],
      },
    })
  })
  await page.clock.install()
  await page.goto('/')
  await finishPlay(page)
  await page.clock.fastForward(15000)
  await page.locator('#rankScore').click()
  const input = page.locator('#publicName')
  const save = page.locator('#saveName')
  await expect(input).toHaveValue('Rook-12345678')
  await input.fill('!oops')
  await save.click()
  await expect(page.locator('#nameStatus')).toContainText('Start with')
  expect(calls).toEqual([])
  await input.fill('Taken')
  await save.click()
  await expect(page.locator('#nameStatus')).toContainText('different nickname')
  await input.fill(' Конь   7 ')
  await save.click()
  await expect(page.locator('.mine bdi')).toHaveText('Конь 7')
  await expectPlayPeriods(page)
  await expect(page.locator('.standing')).toHaveText('#1 of 9')
  await expect(page.locator('.standing strong')).toHaveCount(0)
  await page.getByRole('button', { name: 'All time', exact: true }).click()
  await expect(page.locator('.standing')).toContainText('#2 of 100')
  await expect(page.locator('.standing strong')).toHaveText('Top 2%')
  await page.locator('.boardNote button').click()
  await input.fill('Sage')
  await save.click()
  await expect(page.locator('.mine bdi')).toHaveText('Sage')
  await expect(page.locator('#summary')).toHaveText('Today #1 All time #2 · Top 2%')
  await page.locator('.boardNote button').click()
  await page.locator('#withdraw').click()
  await expect(save).toHaveText('Remove my entries')
  expect(calls).toHaveLength(3)
  await save.click()
  await expect(page.locator('#world')).toContainText('No scores yet')
  await expect(page.locator('.boardNote button')).toBeHidden()
  const auth = 'Bearer ' + token
  expect(calls).toEqual([
    ['/api/leaderboard/post', { id, name: 'Taken' }, auth],
    ['/api/leaderboard/post', { id, name: 'Конь 7' }, auth],
    ['/api/leaderboard/profile', { name: 'Sage' }, auth],
    ['/api/leaderboard/profile', { name: null }, auth],
  ])
  await page.locator('#close').click()
  await expect(page.locator('#rankScore')).toContainText('Post to leaderboard')
})

test('personal records stay local and the public board retries with a separate viewer row', async ({
  page,
}) => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    ...score,
    name: 'Player' + i,
    rank: i + 1,
    mine: false,
  }))
  let reads = 0
  await page.route('**/api/**', (route) => {
    if (++reads === 1) return route.abort()
    return route.fulfill({
      json: {
        name: 'Rook',
        today: [],
        all: [...rows, { ...score, name: 'Rook', rank: 57, total: 12450, mine: true }],
      },
    })
  })
  await page.goto('/')
  await page.locator('#scores').click()
  await expectPlayPeriods(page)
  expect(reads).toBe(0)
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.locator('.reloadScores').click()
  await expect(page.locator('#world')).toContainText('No scores yet')
  await page.getByRole('button', { name: 'All time', exact: true }).click()
  await expect(page.locator('#world tbody tr')).toHaveCount(21)
  await expect(page.locator('.standing')).toContainText('#57 of 12,450')
  await expect(page.locator('.standing strong')).toHaveText('Top 0.5%')
  await expect(page.locator('.outside.mine')).toContainText('57')
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(page.locator('#accept')).toBeInViewport({ ratio: 0.99 })
  await expect(page.locator('#close')).toBeInViewport({ ratio: 0.99 })
  await page.getByRole('button', { name: 'Personal', exact: true }).click()
  await expect(page.locator('#personal')).toBeVisible()
  expect(reads).toBe(2)
})

test('switching back to Today refreshes Play scores once after midnight UTC', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-19T23:59:30Z') })
  let reads = 0
  await page.route('**/api/leaderboard', (route) => {
    const name = ++reads === 1 ? 'Saturday' : 'Sunday'
    const row = { ...score, name, rank: 1, mine: false }
    return route.fulfill({ json: { name: null, today: [row], all: [row] } })
  })
  await page.goto('/')
  await page.locator('#scores').click()
  const today = page.getByRole('button', { name: 'Today', exact: true })
  const all = page.getByRole('button', { name: 'All time', exact: true })
  const player = page.locator('#world bdi')
  await today.click()
  await expect(player).toHaveText('Saturday')
  await all.click()
  expect(reads).toBe(1)
  await page.clock.fastForward(31000)
  await today.click()
  await expect(player).toHaveText('Sunday')
  await all.click()
  await today.click()
  await expect(player).toHaveText('Sunday')
  expect(reads).toBe(2)
})

test('Daily results stay private until confirmed, with independent ranks and a shared nickname', async ({
  page,
}) => {
  const day = '2026-12-19'
  await page.clock.install({ time: new Date(day + 'T12:00Z') })
  const calls: string[] = []
  let name: string | null = 'Blitz'
  let published = false
  let total = 9
  const rows = () => (published ? [{ ...score, mine: true, name, rank: 7, total }] : [])
  const daily = () => ({
    day,
    name,
    rows: rows(),
    pending: published ? undefined : { id, score: 3 },
  })
  await page.route('**/api/**', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const body = req.postDataJSON()
    if (path === '/api/daily/status')
      return route.fulfill({ json: { day, version, token, state: 'finished', id, ...score } })
    if (path === '/api/sessions')
      return route.fulfill({
        status: 201,
        json: { id, token, seed: opening.seed, alias: name, version: body.version },
      })
    if (path === '/api/sessions/finish') return route.fulfill({ json: score })
    calls.push(path)
    expect(req.headers().authorization).toBe('Bearer ' + token)
    if (path === '/api/leaderboard/daily') return route.fulfill({ json: daily() })
    if (path === '/api/daily/post') {
      expect(body).toEqual({ day, id, name: 'Bishop' })
      name = body.name
      published = true
      return route.fulfill({ json: daily() })
    }
    if (path === '/api/leaderboard/profile') {
      name = body.name
      if (name === null) published = false
    }
    return route.fulfill({ json: { today: [], all: [], name } })
  })
  await page.goto('/#daily')
  await expect(page.locator('#dailyBoard')).toBeVisible()
  expect(calls).toEqual([])
  await page.locator('#dailyBoard').click()
  await expect(page.locator('#modalTitle')).toHaveText('Daily leaderboard')
  await expect(page.locator('.periods')).toHaveCount(0)
  await expect(page.locator('.boardNote span')).toContainText('19 Dec 2026')
  await page.locator('.postDaily').click()
  await expect(page.locator('#publicName')).toHaveValue('Blitz')
  await expect(page.locator('#nameInfo')).toContainText(day)
  await page.locator('#cancelName').click()
  expect(calls).toEqual(['/api/leaderboard/daily'])
  await page.locator('.postDaily').click()
  await page.locator('#publicName').fill('Bishop')
  await page.locator('#saveName').click()
  await expect(page.locator('.standing')).toHaveText('#7 of 9')
  await expect(page.locator('.standing strong')).toHaveCount(0)
  await expect(page.locator('.mine bdi')).toHaveText('Bishop')
  await expect(page.locator('.postDaily')).toHaveCount(0)
  await page.locator('#close').click()
  await page.locator('#best').click()
  await expectPlayPeriods(page)
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(page.locator('#world')).toContainText('No scores yet')
  await page.locator('#close').click()
  await finishPlay(page)
  await expect(page.locator('#summary')).toContainText('Verified · Bishop')
  await page.locator('#rankScore').click()
  await expect(page.locator('#publicName')).toHaveValue('Bishop')
  await page.locator('#cancelName').click()
  await page.locator('#scores').click()
  await expectPlayPeriods(page)
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.locator('.boardNote button').click()
  await page.locator('#publicName').fill('Rook')
  await page.locator('#saveName').click()
  await expect(page.locator('#summary')).toContainText('Verified · Rook')
  await page.locator('#close').click()
  await page.locator('#back').click()
  total = 10
  await page.goto('/#daily')
  await page.locator('#dailyBoard').click()
  await expect(page.locator('.mine bdi')).toHaveText('Rook')
  await expect(page.locator('.standing')).toContainText('#7 of 10')
  await expect(page.locator('.standing strong')).toHaveText('Top 70%')
  await page.locator('.boardNote button').click()
  await page.locator('#publicName').fill('Knight')
  await page.locator('#saveName').click()
  await expect(page.locator('.mine bdi')).toHaveText('Knight')
  await page.locator('.boardNote button').click()
  await page.locator('#withdraw').click()
  await page.locator('#saveName').click()
  await expect(page.locator('.postDaily')).toBeVisible()
  await expect(page.locator('.mine')).toHaveCount(0)
  expect(calls.filter((c) => c === '/api/daily/post')).toHaveLength(1)
})
