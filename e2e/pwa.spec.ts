import { preview } from 'vite'
import { replayVersion as version } from '../scripts/version.ts'
import { test, expect } from '@playwright/test'
import { solve } from './solve.ts'

test('cold launch offline, play and keep scores and profile on reload', async ({
  context,
  page,
}) => {
  await page.clock.install()
  await page.goto('/')
  await page.locator('#help').click()
  await page.locator('#installation summary').click()
  await expect(page.locator('#installation [role=status]')).toHaveText('Ready to play offline.')
  const player = await page.evaluate(() => {
    const id = crypto.randomUUID()
    localStorage.setItem('fortemate.blitz.player-1', id)
    return id
  })
  await context.setOffline(true)
  await page.goto('/?launch=offline#blitz')
  await expect(page.locator('#privacy')).toContainText('Offline')
  await page.locator('#start').click()
  await solve(page)
  await page.clock.fastForward(60100)
  await expect(page.locator('#finalScore')).toHaveText('3')
  await page.reload()
  await expect(page.locator('#best')).toContainText('3 pts')
  expect(await page.evaluate(() => localStorage.getItem('fortemate.blitz.player-1'))).toBe(player)
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  for (const url of ['/api/standings', '/r/example', '/Dice-Chess-Blitz.html']) {
    expect(
      await page.evaluate(
        (path) =>
          fetch(path).then(
            () => true,
            () => false,
          ),
        url,
      ),
    ).toBe(false)
  }
})

test('installation help works with and without a native prompt', async ({ page }) => {
  await page.goto('/')
  await page.locator('#help').click()
  const guide = page.locator('#installation')
  await guide.locator('summary').click()
  await expect(guide).toContainText('Your existing records stay in Safari')
  await expect(guide).not.toContainText('Daily')
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      async prompt() {
        window.dispatchEvent(new Event('appinstalled'))
      },
    })
    window.dispatchEvent(event)
  })
  await guide.getByRole('button', { name: 'Install Blitz' }).click()
  await expect(guide.locator('summary')).toHaveText('Offline play')
  await expect(guide.locator('button')).toBeHidden()
  await expect(guide.locator('#installSteps')).toBeHidden()
})

test('manifest and game cache stay within the installation directory', async ({ page }) => {
  await page.goto('/')
  const url = await page
    .locator('link[rel=manifest]')
    .evaluate((link: HTMLLinkElement) => link.href)
  const manifest = await (await page.request.get(url)).json()
  expect(manifest).toMatchObject({ display: 'standalone', start_url: './', scope: './', id: './' })
  for (const icon of manifest.icons) {
    const size = await page.evaluate(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return img.naturalWidth + 'x' + img.naturalHeight
    }, new URL(icon.src, url).href)
    expect(size).toBe(icon.sizes)
  }
  const paths = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    const name = (await caches.keys()).find((key) =>
      key.startsWith('dicechess-blitz:' + registration.scope + ':'),
    )
    if (!name) return []
    return (await (await caches.open(name)).keys()).map((request) =>
      request.url.slice(registration.scope.length),
    )
  })
  expect(paths).toContain('')
  expect(paths).toContain('manifest.webmanifest')
  expect(paths.some((path) => path.endsWith('.js'))).toBe(true)
  for (const path of paths)
    expect(path).toMatch(
      /^(?:assets\/[\w.-]+|manifest\.webmanifest|notices\.txt|[\w-]+\.(?:png|svg))?$/,
    )
})

test('Pages path works offline and Daily status reaches the server after reload', async ({
  page,
  context,
}) => {
  const token = crypto.randomUUID()
  const calls: (string | undefined)[] = []
  const server = await preview({
    configFile: false,
    base: '/dicechess-blitz/',
    preview: { host: '127.0.0.1', port: 0 },
    plugins: [
      {
        name: 'daily-status-fixture',
        configurePreviewServer({ middlewares }) {
          middlewares.use('/api/daily/status', (req, res) => {
            if (req.method !== 'POST') return res.writeHead(405).end()
            calls.push(req.headers.authorization)
            const day = new Date().toISOString().slice(0, 10)
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ version, day, token, state: 'ready' }))
          })
        },
      },
    ],
  })
  try {
    const base = server.resolvedUrls!.local[0]
    await page.goto(base)
    await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
    for (let i = 0; i < 2; i++) {
      await page.reload()
      expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(
        base + 'sw.js',
      )
      await page.goto(base + '#daily')
      await expect(page.locator('#dailyAction')).toHaveText('Start challenge')
    }
    expect(calls).toEqual([undefined, 'Bearer ' + token])
    await context.setOffline(true)
    await page.goto(base + 'index.html')
    await expect(page.locator('#start')).toBeVisible()
  } finally {
    await server.close()
  }
})

test('offline status follows a replacement worker and stays ready while an update waits', async ({
  page,
}) => {
  const status = page.locator('#installation [role=status]')
  const showGuide = async () => {
    await page.locator('#help').click()
    await page.locator('#installation summary').click()
    await expect(status).toHaveText('Ready to play offline.')
  }
  await page.goto('/')
  await showGuide()
  // The first page is uncontrolled, so a replacement can activate without a reload.
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('./sw.js?v=2')
  })
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const active = (await navigator.serviceWorker.getRegistration())?.active
        return active?.state === 'activated' && active.scriptURL.endsWith('?v=2')
      }),
    )
    .toBe(true)
  await expect(status).toHaveText('Ready to play offline.')

  // Reloading registers the original script again, now behind a controlled page.
  await page.reload()
  await showGuide()
  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state),
    )
    .toBe('installed')
  await expect(status).toHaveText('Ready to play offline.')
})
