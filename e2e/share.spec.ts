import { test, expect } from '@playwright/test'

test('only explicit sharing publishes a solo result and reuses its link', async ({ page }) => {
  const posts: unknown[] = []
  const id = '12345678-1234-4000-8000-0123456789ab'
  await page.addInitScript(() => {
    Math.random = () => 0
  })
  await page.route('**/api/results', async (route) => {
    posts.push(route.request().postDataJSON())
    if (posts.length === 1) return route.fulfill({ status: 503 })
    await route.fulfill({ status: 201, json: { id } })
  })
  await page.clock.install()
  await page.goto('/')
  await page.locator('#verify').uncheck()
  await page.locator('#start').click()
  await page.locator('[data-square=f3]').click()
  await page.locator('[data-square=f7]').click()
  await page.clock.fastForward(60100)
  await page.locator('#share').click()
  await page.clock.fastForward(11000)
  await expect(page.locator('#shareDialog')).toBeVisible()
  expect(posts).toHaveLength(0)
  await page.locator('#createLink').click()
  await expect(page.locator('#shareStatus')).toContainText('Could not')
  await page.locator('#createLink').click()
  const url = page.locator('#resultUrl')
  await expect(url).toHaveValue('https://blitz.fortemate.com/r/' + id)
  const expected = { score: 3, kings: 1, perfect: 1, skipped: 0, missed: 0 }
  expect(posts).toEqual([expected, expected])
  await page.locator('#closeShare').click()
  await page.locator('#share').click()
  await expect(url).toBeVisible()
  await expect(page.locator('#createLink')).toBeHidden()
  expect(posts).toHaveLength(2)
  await page.locator('#closeShare').click()
  await page.locator('#again').click()
  await page.clock.fastForward(60100)
  await page.locator('#share').click()
  await expect(url).toBeHidden()
  await expect(page.locator('#createLink')).toBeEnabled()
})
