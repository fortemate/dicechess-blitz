import { test, expect } from '@playwright/test'
import { preview } from 'vite'

test('the queen example shows the dice and links to the original black turn only on request', async ({
  page,
  context,
}) => {
  const historyUrl = 'https://dicechess.com/game-history/61e88188-c26c-11f1-a770-150ad769038f'
  const visits: string[] = []
  await context.route('https://dicechess.com/**', (route) => {
    visits.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: 'Public replay' })
  })
  await page.goto('/catalog/')
  await page.getByRole('button', { name: 'Two queen dice' }).click()
  await expect(page).toHaveURL(/\/catalog\/#2369$/)
  const dialog = page.getByRole('dialog', { name: 'Board 2,369 · 2 moves' })
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('figure', { name: /White to move.*Black king on g8.*White queen on d3/ }),
  ).toBeVisible()
  await expect(dialog.locator('[data-square]')).toHaveCount(64)
  await expect(dialog.locator('[data-square=d3] .piece.white')).toBeVisible()
  await expect(dialog.locator('[data-square=g8] .piece.black')).toBeVisible()
  await expect(
    dialog.getByRole('figure', { name: 'Roll: White bishop, White queen, White queen' }),
  ).toBeVisible()
  await expect(dialog.locator('#turn')).toHaveText('Move 15 · Black')
  await expect(dialog.locator('#orientation')).toContainText('swaps colors')
  expect(visits).toEqual([])
  const opened = page.waitForEvent('popup')
  await dialog.getByRole('link', { name: /Game history/ }).click()
  const popup = await opened
  await expect(popup).toHaveURL(historyUrl)
  await expect(popup.locator('body')).toHaveText('Public replay')
  expect(visits).toEqual([historyUrl])
  await popup.close()
  await dialog.getByRole('button', { name: 'Next board' }).click()
  await expect(page).toHaveURL(/#2370$/)
  await page.keyboard.press('ArrowLeft')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page).toHaveURL(/\/catalog\/$/)
})

test('tap a specific tile, return to the map and find another board by number', async ({
  page,
  isMobile,
}) => {
  await page.goto('/catalog/')
  const canvas = page.locator('canvas').nth(2)
  const position = await canvas.evaluate((el) => ({
    x: (el.clientWidth * 1.5) / 40,
    y: (el.clientHeight * 1.5) / 40,
  }))
  if (isMobile) await canvas.tap({ position })
  else await canvas.click({ position })
  await expect(page).toHaveURL(/#2442$/)
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Board 2,442 · 3 moves')
  await page.keyboard.press('ArrowUp')
  await expect(page).toHaveURL(/#2402$/)
  await page.keyboard.press('ArrowUp')
  await expect(page).toHaveURL(/#3962$/)
  await page.keyboard.press('ArrowDown')
  await expect(page).toHaveURL(/#2402$/)
  await page.goBack()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.getByRole('spinbutton').fill('4000')
  await page.getByRole('button', { name: 'Go', exact: true }).click()
  await expect(page).toHaveURL(/#4000$/)
  await page.getByRole('button', { name: 'Next board' }).click()
  await expect(page.locator('#turn')).toHaveText('Move 16 · White')
  await expect(page).toHaveURL(/#1$/)
  await page.getByRole('button', { name: 'Previous board' }).click()
  await expect(page).toHaveURL(/#4000$/)
  await page.reload()
  await expect(page.locator('#turn')).toHaveText('Move 8 · White')
  await page.getByRole('button', { name: 'Close board' }).click()
  await expect(page).toHaveURL(/\/catalog\/$/)
})

test('two close requests before navigation completes go back only once', async ({ page }) => {
  await page.goto('/')
  await page.goto('/catalog/')
  const sample = page.getByRole('button', { name: 'Two queen dice' })
  const dialog = page.getByRole('dialog')
  await sample.click()
  await expect(dialog).toBeVisible()

  // Dispatch both clicks in one task. WebKit can coalesce duplicate traversals,
  // so check the calls as well as the final URL.
  const calls = await page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>('#close')!
    const back = history.back
    let count = 0
    history.back = () => {
      count++
      back.call(history)
    }
    button.click()
    button.click()
    history.back = back
    return count
  })
  expect(calls).toBe(1)
  await expect(dialog).not.toBeVisible()
  await expect(page).toHaveURL(/\/catalog\/$/)

  // A later close must still work once the map has been restored.
  await sample.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(page).toHaveURL(/\/catalog\/$/)
})

test('the catalog works under a Pages path and returns to the original game', async ({ page }) => {
  const server = await preview({
    configFile: false,
    base: '/dicechess-blitz/',
    preview: { host: '127.0.0.1', port: 0 },
  })
  try {
    const base = server.resolvedUrls!.local[0]
    await page.goto(base + 'catalog/#2369')
    await expect(page.locator('#turn')).toHaveText('Move 15 · Black')
    await page.getByRole('button', { name: 'Close board' }).click()
    await page.getByRole('link', { name: 'Play Blitz' }).click()
    await expect(page).toHaveURL(base)
    await expect(page.locator('#start')).toBeVisible()
    await expect(page.locator('a[href*="catalog/"]')).toHaveCount(0)
  } finally {
    await server.close()
  }
})
