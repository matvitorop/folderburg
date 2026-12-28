import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
let app: ElectronApplication | undefined
let page: Page
test.beforeEach(async () => {
  sandbox = createSandbox()
  await open()
})
test.afterEach(async () => {
  await close()
  sandbox.remove()
})

async function open(): Promise<void> {
  app = await launchApp(sandbox.disk, sandbox.data)
  page = await app.firstWindow()
  await cityIsReady()
}

async function close(): Promise<void> {
  await app?.close()
  app = undefined
}

async function cityIsReady(): Promise<void> {
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
}

const button = (): Locator => page.getByRole('button', { name: 'Вигляд' })
const panel = (): Locator => page.getByRole('region', { name: 'Вигляд' })
const shadows = (): Locator => panel().getByRole('switch', { name: 'Тіні' })

/**
 * Draws the city once more and returns a hash of its pixels. They come from the canvas, so a panel over the city
 * does not matter: in a small window it covers a large part of a screenshot.
 */
function cityPicture(): Promise<string> {
  return page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
    const context = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')!
    window.cityScene!.highlight(null)
    // The scene has asked for this frame first. After the frame the canvas is empty.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        context.drawImage(canvas, 0, 0)
        resolve()
      })
    )
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
  })
}

test('the switch of the shadows is on by default and changes the picture', async () => {
  await expect(panel()).toBeHidden()
  await button().click()
  await expect(shadows()).toBeChecked()
  await page.screenshot({ path: 'test-results/view.png' })
  const withShadows = await cityPicture()

  await shadows().click()
  await expect(shadows()).not.toBeChecked()
  expect(await cityPicture()).not.toBe(withShadows)

  await shadows().click()
  await expect(shadows()).toBeChecked()
  expect(await cityPicture()).toBe(withShadows)
})

test('the choice is kept after a restart', async () => {
  await button().click()
  await shadows().click()
  const without = await cityPicture()
  await close()

  await open()
  expect(await cityPicture()).toBe(without)
  await button().click()
  await expect(shadows()).not.toBeChecked()
})

test('a damaged saved choice means shadows', async () => {
  await button().click()
  await shadows().click()
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) localStorage.setItem(key, '{broken')
  })
  await page.reload()
  await cityIsReady()
  await button().click()
  await expect(shadows()).toBeChecked()
})

test('closes with Escape, the close button and a second click', async () => {
  const waysToClose = [
    () => page.keyboard.press('Escape'),
    () => panel().getByRole('button', { name: 'Закрити' }).click(),
    () => button().click()
  ]
  for (const closePanel of waysToClose) {
    await button().click()
    await expect(panel()).toBeVisible()
    await expect(button()).toHaveAttribute('aria-expanded', 'true')
    await closePanel()
    await expect(panel()).toBeHidden()
    await expect(button()).toHaveAttribute('aria-expanded', 'false')
  }
})

test('only one panel is open at a time', async () => {
  const glossaryButton = page.getByRole('button', { name: 'Глосарій' })
  const glossary = page.getByRole('region', { name: 'Глосарій' })
  await button().click()
  await glossaryButton.click()
  await expect(glossary).toBeVisible()
  await expect(panel()).toBeHidden()
  await button().click()
  await expect(panel()).toBeVisible()
  await expect(glossary).toBeHidden()
})

test('shadows are drawn once, not while the camera moves', async () => {
  // Only the shadow map is drawn into a buffer of its own; the city goes straight to the canvas.
  await page.evaluate(() => {
    const counter = { shadowMaps: 0 }
    Object.assign(window, { counter })
    const { bindFramebuffer } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.bindFramebuffer = function (target, buffer) {
      if (buffer) counter.shadowMaps += 1
      bindFramebuffer.call(this, target, buffer)
    }
  })
  const shadowMaps = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { counter: { shadowMaps: number } }).counter.shadowMaps)

  const before = await cityPicture()
  await page.mouse.move(600, 450)
  await page.mouse.wheel(0, -300)
  await expect.poll(cityPicture).not.toBe(before)
  expect(await shadowMaps()).toBe(0)

  await button().click()
  await shadows().click()
  await shadows().click()
  await expect.poll(shadowMaps).toBeGreaterThan(0)
})

test('all buttons fit into a narrow window', async () => {
  await app?.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(500, 600))
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(500)
  for (const name of ['До центру', 'Перебудувати місто', 'Вигляд', 'Глосарій']) {
    await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
  }
})
