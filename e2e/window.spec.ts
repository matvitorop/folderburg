import { _electron, expect, test } from '@playwright/test'

test('відкривається ізольоване вікно', async () => {
  const app = await _electron.launch({ args: ['.'] })
  const page = await app.firstWindow()
  await expect(page).toHaveTitle('Місто з диска')
  expect(await page.evaluate(() => typeof window.cityApi)).toBe('object')
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')
  await app.close()
})
