import { test, expect } from '@playwright/test'

test('campaign events survive an unavailable verification server without sharing a profile', async ({
  page,
}) => {
  const events: string[] = []
  await page.clock.install()
  await page.route('**/api/sessions', (route) => route.fulfill({ status: 503 }))
  await page.route('**/api/metrics', async (route) => {
    const req = route.request()
    expect(req.headers().authorization).toBeUndefined()
    const { event } = req.postDataJSON()
    expect(req.postDataJSON()).toEqual({ event, campaign: 'chessvariants' })
    events.push(event)
    await route.fulfill({ status: 503 })
  })
  await page.goto('/?utm_source=reddit&utm_campaign=chessvariants')
  await expect.poll(() => events.slice()).toEqual(['visit'])
  await page.locator('#start').click()
  await expect.poll(() => events.slice()).toEqual(['visit', 'start'])
  await page.clock.fastForward(60100)
  await expect.poll(() => events.slice()).toEqual(['visit', 'start', 'finish'])
  await page.locator('#again').click()
  await expect.poll(() => events.slice()).toEqual(['visit', 'start', 'finish', 'replay'])
})
