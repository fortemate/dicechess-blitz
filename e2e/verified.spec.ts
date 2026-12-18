import { test, expect } from '@playwright/test'

const id = 'cdb39f63-a4e0-4bb3-9eb3-36de394acdb3'
const token = '9ce8590d-dcdd-4664-9f22-a453ea2ef075'
const link = '7df5bf0b-285f-4be4-a181-96bc9b394972'
const session = { id, token, seed: 0, alias: 'Rook-12345678' }

test('one opted-in round sends actions, verifies a retry and shares only on request', async ({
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
      return route.fulfill({ json: { score: 3, kings: 1, perfect: 1, skipped: 1 } })
    }
    return route.fulfill({ status: 201, json: { id: link } })
  })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Ranked', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Ranked' })).toContainText('privately')
  await expect(page.locator('#personal')).toHaveCount(0)
  expect(events).toHaveLength(0)
  await page.getByRole('button', { name: 'Play ranked' }).click()
  await page.locator('#skip').click()
  await page.locator('#retry').click()
  for (const sq of ['f3', 'f7']) await page.locator('[data-square=' + sq + ']').click()
  expect(events).toEqual(['/api/sessions'])
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Verified · Rook-12345678')
  await expect(page.locator('#summary')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('#again')).toBeFocused()
  expect(events).toEqual(['/api/sessions', '/api/sessions/finish', '/api/sessions/finish'])
  expect(bodies[1]).toEqual({
    id,
    events: ['skip', 'reset', 'f3f7'].map((move) => [expect.any(Number), move]),
  })
  expect(bodies[2]).toEqual(bodies[1])
  await page.locator('#again').click()
  await expect(page.getByRole('dialog', { name: 'Ranked' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to results' }).click()
  await expect(page.locator('#finalScore')).toHaveText('3')
  await page.locator('#share').click()
  expect(events).toHaveLength(3)
  await page.locator('#createLink').click()
  await expect(page.locator('#resultUrl')).toHaveValue('https://blitz.fortemate.com/r/' + link)
  expect(events[3]).toBe('/api/sessions/share')
  expect(bodies[3]).toEqual({ id })
  await page.reload()
  await page.locator('#scores').click()
  await page.locator('#verifiedStart').click()
  await expect(page.locator('#run')).toBeVisible()
  expect(headers).toEqual([undefined, ...Array(4).fill('Bearer ' + token)])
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
  await page.locator('#best').click()
  await page.locator('#verifiedStart').click()
  await expect(page.locator('#verifyOffer output')).toContainText('Reload')
  await page.locator('#verifiedStart').click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Unverified')
  await expect(page.locator('#summary')).toHaveAttribute('aria-live', 'polite')
  await expect(page.locator('#again')).toBeFocused()
  await page.locator('#back').click()
  await page.locator('#start').click()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Personal best')
  expect(starts).toBe(2)
})

test('dismissing a pending ranked start leaves Quick play and the profile alone', async ({
  page,
}) => {
  const pending = page.waitForRequest('**/api/sessions')
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/sessions', async (route) => {
    await gate
    await route.fulfill({
      status: 201,
      json: { ...session, version: route.request().postDataJSON().version },
    })
  })
  await page.goto('/')
  await page.locator('#ranked').click()
  await page.locator('#verifiedStart').click()
  await pending
  await expect(page.locator('#verifiedStart')).toBeDisabled()
  await page.getByRole('button', { name: 'Back to menu' }).click()
  await page.getByRole('button', { name: 'Quick play' }).click()
  await expect(page.locator('#run')).toBeVisible()
  const reply = page.waitForResponse('**/api/sessions')
  release()
  await (await reply).finished()
  await page.locator('#skip').click()
  await expect(page.locator('#hint')).toContainText('Skipped')
  expect(await page.evaluate(() => localStorage.getItem('fortemate.blitz.player-1'))).toBeNull()
})

test('offline failure offers a retry and keeps Quick play available', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/api/**', (route) => {
    requests.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await page.clock.install()
  await page.goto('/')
  await page.locator('#ranked').click()
  await page.locator('#verifiedStart').click()
  await expect(page.locator('#verifyOffer output')).toContainText('Quick play')
  await expect(page.locator('#verifiedStart')).toHaveText('Try again')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Quick play' }).click()
  await expect(page.locator('#run')).toBeVisible()
  await page.clock.fastForward(60100)
  await expect(page.locator('#summary')).toContainText('Personal best')
  expect(requests).toEqual(['/api/sessions'])
})
