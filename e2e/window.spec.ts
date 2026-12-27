import { expect, test } from '@playwright/test'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
test.beforeEach(() => {
  sandbox = createSandbox()
})
test.afterEach(() => sandbox.remove())

test('opens an isolated window', async () => {
  const app = await launchApp(sandbox.disk, sandbox.data)
  const page = await app.firstWindow()
  await expect(page).toHaveTitle('Місто з диска')
  expect(await page.evaluate(() => typeof window.cityApi)).toBe('object')
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')
  await app.close()
})
