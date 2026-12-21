import { test, expect, type Page } from '@playwright/test'
import { replayVersion as version } from '../scripts/version.ts'
import { opening } from '../tests/draw-fixtures.ts'
import { playMoves } from './solve.ts'

// WebKit can bypass page.route after a worker controls a reload.
// pwa.spec exercises the real Daily HTTP round trip with the worker active.
test.use({ serviceWorkers: 'block' })

const day = '2026-12-19'
const token = '9ce8590d-dcdd-4664-9f22-a453ea2ef075'
const id = 'cdb39f63-a4e0-4bb3-9eb3-36de394acdb3'
const ready = { day, version, state: 'ready' }
const attempt = { day, version, seed: opening.seed, id, elapsed: 0 }
const score = { score: 3, kings: 1, perfect: 1, skipped: 0, missed: 1 }

test('the Daily link never interrupts regular play or a booth session', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/api/**', (route) => {
    calls.push(route.request().url())
    return route.abort()
  })
  await page.goto('/?source=test')
  const home = page.url()
  await page.locator('#help').click()
  await page.goto(home + '#daily')
  await expect(page).toHaveURL(home)
  await expect(page.locator('#dailyDialog')).toBeHidden()
  await expect(page.locator('#modalTitle')).toHaveText('How to play')
  await page.locator('#close').click()
  await page.locator('#verify').uncheck()
  await page.locator('#start').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.goto(home + '#daily')
  await expect(page).toHaveURL(home)
  await expect(page.locator('#dailyDialog')).toBeHidden()
  await expect(page.locator('#run')).toBeVisible()
  await page.locator('#exit').click()
  await page.locator('#accept').click()
  await page.locator('#booth').click()
  await page.locator('#accept').click()
  await page.goto(home + '#daily')
  await expect(page).toHaveURL(home)
  await expect(page.locator('#dailyDialog')).toBeHidden()
  await expect(page.locator('#start')).toHaveText('Start game')
  expect(calls).toEqual([])
})

test('a failed Daily link preview can retry without consuming an attempt', async ({ page }) => {
  const errors: Error[] = []
  const calls: string[] = []
  page.on('pageerror', (error) => errors.push(error))
  await page.route('**/api/**', (route) => {
    calls.push(new URL(route.request().url()).pathname)
    if (calls.length === 1) return route.fulfill({ status: 503 })
    return route.fulfill({ json: { ...ready, token } })
  })
  await page.goto('/#daily')
  await expect(page.locator('#dailyInfo')).toContainText('Could not load')
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.locator('#dailyAction')).toHaveText('Start challenge')
  expect(calls).toEqual(['/api/daily/status', '/api/daily/status'])
  expect(errors).toEqual([])
})

test('Daily preview, lost start response, private finish, sharing and local practice', async ({
  page,
}) => {
  const calls: string[] = []
  const starts: unknown[] = []
  let finished = false
  await page.route('**/api/**', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const body = req.postDataJSON()
    expect(req.headers().authorization).toBe(calls.length ? 'Bearer ' + token : undefined)
    calls.push(path)
    if (path === '/api/leaderboard/daily') {
      expect(body).toEqual({ day })
      return route.fulfill({ json: { day, name: null, rows: [], pending: { id, score: 3 } } })
    }
    if (path === '/api/daily/status') {
      expect(body).toEqual({})
      return route.fulfill({
        json: finished
          ? { day, version, state: 'finished', id, ...score }
          : { ...ready, token: calls.length === 1 ? token : undefined },
      })
    }
    if (path === '/api/daily/start') {
      starts.push(body)
      if (starts.length === 1) return route.abort()
      return route.fulfill({ json: { ...attempt, elapsed: 12000 } })
    }
    expect(path).toBe('/api/daily/finish')
    expect(body).toEqual({
      id,
      events: [...opening.miss, opening.nextCapture].map((move) => [expect.any(Number), move]),
    })
    expect(body.events[0][0]).toBeGreaterThanOrEqual(12000)
    finished = true
    return route.fulfill({ json: score })
  })
  await page.clock.install({ time: new Date(day + 'T12:00Z') })
  await page.goto('/#daily')
  const action = page.locator('#dailyAction')
  await expect(action).toHaveText('Start challenge')
  await expect(page.locator('#dailyNote')).toContainText('Leaving')
  await page.locator('#dailyClose').click()
  await expect(action).toBeHidden()
  await page.goto('/#daily')
  await expect(action).toBeVisible()
  await expect(action).toHaveText('Start challenge')
  expect(calls).toEqual(['/api/daily/status', '/api/daily/status'])
  await action.click()
  await expect(page.locator('#run')).toBeVisible()
  expect(starts[0]).toEqual({ day, version, requestId: expect.stringMatching(/^[\da-f-]{36}$/) })
  expect(starts[1]).toEqual(starts[0])
  await playMoves(page, ...opening.miss, opening.nextCapture)
  expect(calls).toHaveLength(4)
  await page.clock.fastForward(48001)
  await expect(page.locator('#summary')).toContainText('Verified')
  await expect(page.locator('#rankScore')).toHaveText('Daily leaderboard')
  await page.locator('#rankScore').click()
  await expect(page.locator('#modalTitle')).toHaveText('Daily leaderboard')
  await expect(page.locator('.periods')).toHaveCount(0)
  await expect(page.locator('.postDaily')).toHaveText('Post 3 points to Daily')
  await page.locator('#close').click()
  await expect(page.locator('#accuracy')).toHaveText('50%')
  await page.locator('#share').click()
  await expect(page.locator('#dailyInfo')).toContainText('⬜🟩')
  await expect(page.locator('#dailyInfo')).toContainText('https://blitz.fortemate.com/#daily')
  await expect(page.locator('#dailyInfo')).not.toContainText(token)
  await page.locator('#dailyClose').click()
  await page.locator('#again').click()
  await expect(page.locator('#run h2')).toHaveText('Daily practice')
  await playMoves(page, opening.capture)
  await page.clock.fastForward(60100)
  await expect(page.locator('#finalScore')).toHaveText('3')
  await expect(page.locator('#rankScore')).toBeHidden()
  await expect(page.locator('#share')).toBeHidden()
  await page.locator('#back').click()
  await expect(page.locator('#best')).toContainText('0 pts')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect(page.locator('#home')).not.toContainText('Daily Challenge')
  expect(calls).toHaveLength(6)
  await page.reload()
  await page.goto('/#daily')
  await expect(action).toHaveText('Practice')
  await expect(page.locator('#dailyInfo')).toContainText('3 pts')
  await page.locator('#dailyBoard').click()
  await expect(page.locator('.postDaily')).toBeVisible()
  await page.locator('#close').click()
  await page.goto('/#daily')
  await expect(action).toHaveText('Practice')
  await action.click()
  await expect(page.locator('#run h2')).toHaveText('Daily practice')
  expect(calls).toHaveLength(9)
  expect(calls).not.toContain('/api/daily/post')
})

test('local preference and offline, stale, spent or incompatible challenges never auto-start', async ({
  page,
  context,
}) => {
  const calls: string[] = []
  let status: object = ready
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    calls.push(path)
    if (path === '/api/daily/start') return route.fulfill({ status: 409 })
    return route.fulfill({ json: { ...status, token } })
  })
  await page.goto('/')
  const action = page.locator('#dailyAction')
  await page.locator('#verify').uncheck()
  await page.goto('/#daily')
  await expect(action).toHaveText('Check challenge')
  expect(calls).toHaveLength(0)
  await context.setOffline(true)
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false)
  await action.click()
  await expect(page.locator('#dailyInfo')).toContainText('internet')
  expect(calls).toHaveLength(0)
  await context.setOffline(false)
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true)
  await action.click()
  await expect(action).toHaveText('Start challenge')
  await action.click()
  await expect(action).toHaveText('Check again')
  status = { ...ready, state: 'started' }
  await action.click()
  await expect(page.locator('#dailyInfo')).toContainText('already started')
  await action.click()
  await expect(page.locator('#verify')).not.toBeChecked()
  await page.locator('#verify').check()
  for (const [state, v, message] of [
    ['expired', version, 'ended'],
    ['ready', 'old', 'version'],
    ['unavailable', version, 'version'],
  ]) {
    status = { day, state, version: v }
    await page.goto('/#daily')
    await expect(page.locator('#dailyInfo')).toContainText(message)
    await action.click()
  }
  expect(calls.filter((p) => p.endsWith('/start'))).toHaveLength(1)
  await expect(page.locator('#home')).toBeVisible()
})

test('abandoning a Daily attempt warns first and never submits a score', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/api/**', (route) => {
    calls.push(new URL(route.request().url()).pathname)
    return route.fulfill({ json: calls.length === 1 ? { ...ready, token } : attempt })
  })
  await page.goto('/#daily')
  await page.locator('#dailyAction').click()
  await page.locator('#exit').click()
  await expect(page.locator('#content')).toContainText('only attempt')
  await page.locator('#accept').click()
  await expect(page.locator('#home')).toBeVisible()
  expect(calls).toEqual(['/api/daily/status', '/api/daily/start'])
  await page.locator('#verify').uncheck()
  await page.locator('#start').click()
  await expect(page.locator('#run h2')).toHaveText('Capture the king!')
})

test('a failed Daily verification offers practice and keeps the score private', async ({
  page,
}) => {
  const calls: string[] = []
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    calls.push(path)
    if (path.endsWith('/finish')) return route.fulfill({ status: 410 })
    return route.fulfill({ json: path.endsWith('/start') ? attempt : { ...ready, token } })
  })
  await page.clock.install()
  await page.goto('/#daily')
  await page.locator('#dailyAction').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Could not confirm')
  await expect(page.locator('#share')).toBeHidden()
  await expect(page.locator('#rankScore')).toBeHidden()
  await expect(page.locator('#again')).toHaveText('Practice')
  expect(calls).toEqual(['/api/daily/status', '/api/daily/start', '/api/daily/finish'])
})

test('Pages sends the player to the main site without forwarding its profile', async ({ page }) => {
  const pages = 'https://fortemate.github.io/dicechess-blitz/'
  const site = 'https://blitz.fortemate.com/'
  const calls: string[] = []
  await page.route('https://**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname.startsWith('/api/')) {
      calls.push(req.url())
      expect(req.headers().authorization).toBeUndefined()
      return route.fulfill({ json: { ...ready, token } })
    }
    const asset = url.pathname.replace('/dicechess-blitz/', '/')
    return route.fulfill({ path: 'dist' + (asset === '/' ? '/index.html' : asset) })
  })
  await page.goto(pages)
  await page.evaluate((old) => localStorage.setItem('fortemate.blitz.player-1', old), id)
  await expect(page.locator('#home')).not.toContainText('Daily Challenge')
  await page.locator('#help').click()
  await page.locator('#installation summary').click()
  await expect(page.locator('#installation')).not.toContainText('Daily')
  await expect(page.locator('#installation a[href$="#daily"]')).toHaveCount(0)
  await page.locator('#close').click()
  await page.goto(pages + '#daily')
  await expect(page.locator('#dailyAction')).toHaveText('Start challenge')
  await expect(page).toHaveURL(site)
  expect(calls).toEqual([site + 'api/daily/status'])
})

test('a truncated success response retries the same attempt and the same journal', async ({
  page,
}) => {
  const starts: unknown[] = []
  const finishes: unknown[] = []
  await page.route('**/api/**', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path.endsWith('/status')) return route.fulfill({ json: { ...ready, token } })
    const start = path.endsWith('/start')
    const requests = start ? starts : finishes
    requests.push(req.postDataJSON())
    if (requests.length === 1)
      return route.fulfill({
        status: start ? 201 : 200,
        contentType: 'application/json',
        body: '{"id":',
      })
    return route.fulfill({
      json: start
        ? { ...attempt, elapsed: 10000 }
        : { score: 0, kings: 0, perfect: 0, skipped: 0, missed: 0 },
    })
  })
  await page.clock.install()
  await page.goto('/#daily')
  await page.locator('#dailyAction').click()
  await expect(page.locator('#run')).toBeVisible()
  expect(starts).toHaveLength(2)
  expect(starts[1]).toEqual(starts[0])
  await page.clock.fastForward(50100)
  await expect(page.locator('#summary')).toContainText('Verified')
  expect(finishes).toEqual([
    { id, events: [] },
    { id, events: [] },
  ])
})

async function openReceipt(page: Page) {
  await page.route('**/api/daily/status', (route) =>
    route.fulfill({ json: { day, version, token, state: 'finished', id, ...score } }),
  )
  await page.goto('/#daily')
  await expect(page.locator('#dailyBoard')).toBeVisible()
}

test('the full Daily leaderboard label fits the receipt button on small phones', async ({
  page,
}) => {
  await openReceipt(page)
  await page.evaluate(() => document.fonts.ready)
  const button = page.locator('#dailyBoard')
  for (const width of [320, 390, 800]) {
    await page.setViewportSize({ width, height: 640 })
    await expect(button).toBeInViewport({ ratio: 0.99 })
    const fits = await button.evaluate((el) => {
      const label = document.createRange()
      label.selectNodeContents(el)
      const text = label.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      return (
        text.left >= box.left &&
        text.right <= box.right &&
        text.top >= box.top &&
        text.bottom <= box.bottom
      )
    })
    expect(fits).toBe(true)
  }
})

test('an old Daily receipt opens the current board without requesting the expired day', async ({
  page,
}) => {
  const calls: unknown[] = []
  await page.clock.install({ time: new Date(day + 'T12:00Z') })
  await page.route('**/api/leaderboard/daily', (route) => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ json: { day: '2026-12-21', name: null, rows: [] } })
  })
  await openReceipt(page)
  await page.clock.fastForward(2 * 86400000)
  await page.locator('#dailyBoard').click()
  await expect(page.locator('.boardNote span')).toContainText('21 Dec 2026')
  expect(calls).toEqual([{}])
})

test('yesterday stays available until the second UTC midnight, then offers today', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-20T23:59:30Z') })
  const calls: unknown[] = []
  await page.route('**/api/leaderboard/daily', (route) => {
    const body = route.request().postDataJSON()
    calls.push(body)
    return route.fulfill({ json: { day: body.day ?? '2026-12-21', name: null, rows: [] } })
  })
  await openReceipt(page)
  await page.locator('#dailyBoard').click()
  await expect(page.locator('.boardNote span')).toContainText('19 Dec 2026')
  await page.clock.fastForward(31000)
  await expect(page.locator('#world')).toContainText('closed')
  await page.locator('.reloadScores').click()
  await expect(page.locator('.boardNote span')).toContainText('21 Dec 2026')
  expect(calls).toEqual([{ day }, {}])
})

test('a late Play session in another tab preserves the Daily profile and post', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  const otherToken = '2de6be5f-e46d-4183-992a-eb7e70e84ba3'
  await page.clock.install({ time: new Date(day + 'T12:00Z') })
  await page.route('**/api/daily/status', (route) =>
    route.fulfill({ json: { day, version, token, state: 'finished', id, ...score } }),
  )
  const owners: (string | undefined)[] = []
  await page.route('**/api/leaderboard/daily', (route) => {
    owners.push(route.request().headers().authorization)
    return route.fulfill({ json: { day, name: null, rows: [], pending: { id, score: 3 } } })
  })
  await page.route('**/api/daily/post', (route) => {
    owners.push(route.request().headers().authorization)
    return route.fulfill({
      json: {
        day,
        name: 'Knight',
        rows: [{ ...score, rank: 1, total: 1, name: 'Knight', mine: true }],
      },
    })
  })
  await Promise.all([page.goto('/'), other.goto('/')])
  const sessions: (string | undefined)[] = []
  await other.route('**/api/sessions', async (route) => {
    const auth = route.request().headers().authorization
    sessions.push(auth)
    if (!auth) {
      await page.goto('/#daily')
      await expect(page.locator('#dailyBoard')).toBeVisible()
    }
    await route.fulfill({
      status: 201,
      json: {
        id,
        seed: opening.seed,
        version,
        alias: 'Knight',
        token: auth ? undefined : otherToken,
      },
    })
  })
  await other.locator('#start').click()
  await expect(other.locator('#run')).toBeVisible()
  await page.locator('#dailyBoard').click()
  await page.locator('.postDaily').click()
  await page.locator('#publicName').fill('Knight')
  await page.locator('#saveName').click()
  await expect(page.locator('.mine bdi')).toHaveText('Knight')
  expect(owners).toEqual(['Bearer ' + token, 'Bearer ' + token])
  expect(sessions).toEqual([undefined, 'Bearer ' + token])
})

for (const stage of ['read', 'post']) {
  test(
    'server closes a Daily board during ' + stage + ' before the device clock rolls over',
    async ({ page }) => {
      await page.clock.install({ time: new Date('2026-12-20T23:59:30Z') })
      const expired = { status: 400, json: { error: 'daily_closed' } }
      const calls: unknown[] = []
      await page.route('**/api/leaderboard/daily', (route) => {
        const body = route.request().postDataJSON()
        calls.push(body)
        if (!body.day) return route.fulfill({ json: { day: '2026-12-21', name: null, rows: [] } })
        return route.fulfill(
          stage === 'read'
            ? expired
            : { json: { day, name: null, rows: [], pending: { id, score: 3 } } },
        )
      })
      await page.route('**/api/daily/post', (route) => route.fulfill(expired))
      await openReceipt(page)
      await page.locator('#dailyBoard').click()
      if (stage === 'post') {
        await page.locator('.postDaily').click()
        await page.locator('#saveName').click()
        await expect(page.locator('#nameDialog')).toBeHidden()
      }
      await expect(page.locator('#world')).toContainText('closed')
      await page.locator('.reloadScores').click()
      await expect(page.locator('.boardNote span')).toContainText('21 Dec 2026')
      expect(calls).toEqual([{ day }, {}])
    },
  )
}
