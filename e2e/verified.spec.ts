import { test, expect } from '@playwright/test'
import { opening } from '../tests/draw-fixtures.ts'
import { playMoves } from './solve.ts'

const id = 'cdb39f63-a4e0-4bb3-9eb3-36de394acdb3'
const token = '9ce8590d-dcdd-4664-9f22-a453ea2ef075'
const link = '7df5bf0b-285f-4be4-a181-96bc9b394972'
const session = { id, token, seed: opening.seed, alias: 'Rook-12345678' }

test('one tap starts play and the buzzer sends actions, verifies a retry and shares only on request', async ({
  page,
}) => {
  const events: string[] = []
  const bodies: unknown[] = []
  const headers: (string | undefined)[] = []
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const data = req.postDataJSON()
    events.push(path)
    bodies.push(data)
    headers.push(req.headers().authorization)
    if (path === '/api/sessions')
      return route.fulfill({ status: 201, json: { ...session, version: data.version } })
    if (path === '/api/sessions/finish') {
      if (events.length === 2) return route.abort()
      return route.fulfill({ json: { score: 3, kings: 1, perfect: 1, skipped: 0, missed: 1 } })
    }
    return route.fulfill({ status: 201, json: { id: link } })
  })
  await page.clock.install()
  await page.goto('/')
  await expect(page.locator('#verify')).toBeChecked()
  await expect(page.locator('#privacy')).toContainText('privately')
  expect(events).toHaveLength(0)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await playMoves(page, ...opening.miss, opening.nextCapture)
  expect(events).toEqual(['/api/sessions'])
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toHaveText('Verified · Rook-12345678')
  await expect(page.locator('#accuracy')).toHaveText('50%')
  await expect(page.locator('#summary')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('#again')).toBeFocused()
  expect(events).toEqual(['/api/sessions', '/api/sessions/finish', '/api/sessions/finish'])
  expect(bodies[1]).toEqual({
    id,
    events: [...opening.miss, opening.nextCapture].map((move) => [expect.any(Number), move]),
  })
  expect(bodies[2]).toEqual(bodies[1])
  await page.locator('#share').click()
  expect(events).toHaveLength(3)
  await page.locator('#createLink').click()
  await expect(page.locator('#resultUrl')).toHaveValue('https://blitz.fortemate.com/r/' + link)
  expect(events[3]).toBe('/api/sessions/share')
  expect(bodies[3]).toEqual({ id })
  await page.locator('#closeShare').click()
  await page.locator('#again').click()
  await expect(page.locator('#run')).toBeVisible()
  expect(headers).toEqual([undefined, ...Array(4).fill('Bearer ' + token)])
})

test('the whole board and verified results fit small phones in both orientations', async ({
  page,
}) => {
  await page.route('**/api/sessions', (route) =>
    route.fulfill({
      status: 201,
      json: { ...session, version: route.request().postDataJSON().version },
    }),
  )
  await page.route('**/api/sessions/finish', (route) =>
    route.fulfill({
      json: { score: 3, kings: 1, perfect: 1, skipped: 0, missed: 0 },
    }),
  )
  await page.clock.install()
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  await page.locator('#start').click()
  const sizes = [
    [320, 568],
    [568, 320],
    [390, 844],
    [800, 600],
  ]
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#stage')).toBeInViewport({ ratio: 0.99 })
    await expect(page.locator('#clock')).toBeInViewport({ ratio: 0.99 })
  }
  await playMoves(page, opening.capture)
  await page.clock.fastForward(60100)
  await expect(page.locator('#rankScore')).toBeVisible()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#finish')).toBeInViewport({ ratio: 0.99 })
    await expect(page.locator('#accuracy')).toHaveText('100%')
    await expect(page.locator('#missed')).toHaveText('0')
  }
})

test('an old client or a rejected journal never blocks local play or claims verification', async ({
  page,
}) => {
  let starts = 0
  await page.route('**/api/sessions', async (route) => {
    if (++starts === 1) return route.fulfill({ status: 409 })
    return route.fulfill({
      status: 201,
      json: { ...session, version: route.request().postDataJSON().version },
    })
  })
  await page.route('**/api/sessions/finish', (route) => route.fulfill({ status: 410 }))
  await page.clock.install()
  await page.goto('/')
  await page.locator('#start').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Local')
  await page.locator('#again').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Unverified')
  await expect(page.locator('#rankScore')).toBeHidden()
  await expect(page.locator('#again')).toBeFocused()
  expect(starts).toBe(2)
})

test('slow start falls back once, ignores late credentials and leaves a full minute', async ({
  page,
}) => {
  const requests: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/**', async (route) => {
    requests.push(new URL(route.request().url()).pathname)
    await gate
    await route.fulfill({
      status: 201,
      json: { ...session, version: route.request().postDataJSON().version },
    })
  })
  await page.goto('/')
  const play = page.locator('#start')
  const pending = page.waitForRequest('**/api/sessions')
  await play.click()
  await pending
  await expect(play).toHaveAttribute('aria-busy', 'true')
  await play.dispatchEvent('click')
  await expect(page.locator('#run')).toBeVisible({ timeout: 3000 })
  release()
  await expect(page.locator('#clock')).toHaveText('1:00')
  await expect(page.locator('#retry')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('fortemate.blitz.player-1'))).toBeNull()
  expect(requests).toEqual(['/api/sessions'])
})

test('a failed connection immediately starts local play and never submits moves', async ({
  page,
}) => {
  const requests: string[] = []
  await page.route('**/api/**', (route) => {
    requests.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await page.clock.install()
  await page.goto('/')
  await page.locator('#start').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Local')
  await expect(page.locator('#rankScore')).toBeHidden()
  expect(requests).toEqual(['/api/sessions'])
})

test('offline and remembered opt-out skip sessions even on replay', async ({ page, context }) => {
  const calls: string[] = []
  await page.route('**/api/**', (route) => {
    calls.push(route.request().url())
    return route.abort()
  })
  await page.clock.install()
  await page.goto('/')
  await context.setOffline(true)
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false)
  await page.locator('#start').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await page.locator('#back').click()
  await context.setOffline(false)
  await page.locator('#verify').uncheck()
  await page.reload()
  await expect(page.locator('#verify')).not.toBeChecked()
  await expect(page.locator('#privacy')).toContainText('Local')
  await page.locator('#start').click()
  await page.clock.fastForward(60100)
  await page.locator('#again').click()
  await expect(page.locator('#run')).toBeVisible()
  expect(calls).toEqual([])
})

test('a stale profile retries once with a fresh credential', async ({ page }) => {
  const calls: (string | undefined)[] = []
  await page.route('**/api/sessions', (route) => {
    calls.push(route.request().headers().authorization)
    if (calls.length === 1) return route.fulfill({ status: 401 })
    return route.fulfill({
      status: 201,
      json: { ...session, version: route.request().postDataJSON().version },
    })
  })
  await page.goto('/')
  await page.evaluate((old) => localStorage.setItem('fortemate.blitz.player-1', old), link)
  await page.locator('#start').click()
  await expect(page.locator('#run')).toBeVisible()
  expect(calls).toEqual(['Bearer ' + link, undefined])
  expect(await page.evaluate(() => localStorage.getItem('fortemate.blitz.player-1'))).toBe(token)
})

test('two king dice let the player move the same king twice', async ({ page }, info) => {
  // Seed 33 reaches board 1,759 on the third roll. Kf4–g5–h6 wins.
  await page.route('**/api/sessions', (route) =>
    route.fulfill({
      status: 201,
      json: { ...session, seed: 33, version: route.request().postDataJSON().version },
    }),
  )
  await page.goto('/')
  await page.locator('#start').click()
  await playMoves(page, 'd5c6', 'c5c8')
  const dice = page.locator('[data-face=K]:enabled')
  await expect(dice).toHaveCount(2)
  for (const square of ['g5', 'h6']) {
    const target = page.locator(`[data-square=${square}]`)
    if (info.project.use.hasTouch) {
      await dice.first().tap()
      await target.tap()
    } else {
      await dice.first().click()
      await target.click()
    }
  }
  await expect(page.locator('#points')).toHaveText('9')
  await expect(page.locator('#kings')).toHaveText('3')
})
