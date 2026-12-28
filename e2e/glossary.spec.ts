import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
let app: ElectronApplication
let page: Page
let button: Locator
let panel: Locator
test.beforeEach(async () => {
  sandbox = createSandbox()
  app = await launchApp(sandbox.disk, sandbox.data)
  page = await app.firstWindow()
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
  button = page.getByRole('button', { name: 'Глосарій' })
  panel = page.getByRole('region', { name: 'Глосарій' })
})
test.afterEach(async () => {
  await app.close()
  sandbox.remove()
})

async function resizeTo(width: number, height: number): Promise<void> {
  await app.evaluate(({ BrowserWindow }, size) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height)
  }, { width, height })
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([width, height])
}

/** Lets the search under the cursor, which runs once per frame, finish. */
function nextFrames(): Promise<void> {
  return page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  )
}

/** A point of the panel with a place of the city right under it. */
async function pointOverCity(): Promise<{ x: number; y: number }> {
  const box = await panel.boundingBox()
  if (!box) throw new Error('The glossary has no size')
  const point = await page.evaluate(({ x, y, width, height }) => {
    for (let top = y + 5; top < y + height - 5; top += 10) {
      for (let left = x + 5; left < x + width - 5; left += 10) {
        if (window.cityScene?.pick(left, top)) return { x: left, y: top }
      }
    }
    return null
  }, box)
  if (!point) throw new Error('The glossary does not cover the city')
  return point
}

test('explains all 27 names in two groups', async () => {
  await expect(panel).toBeHidden()
  await button.click()
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText(['Частини міста', 'Особливі місця'])
  await expect(panel.locator('dt')).toHaveText([
    "Місто · увесь комп'ютер",
    'Округ · диск',
    'Район · велика папка',
    'Квартал · папка в папці',
    'Будинок · папка',
    'Хмарочос · великий файл',
    'Гуртожиток · файли без папки',
    'Приватний сектор · багато малих папок',
    'Зачинений будинок · немає доступу',
    'Мерія · Windows',
    'Парк розваг · ігри',
    'Сад · фото',
    'Кінотеатр · відео',
    'Філармонія · музика',
    'Бібліотека · документи',
    'Майстерня · проєкт із git',
    'Панелька · node_modules',
    'Порт · завантаження',
    'Ринок · робочий стіл',
    'Пошта · листи й повідомлення',
    'Вокзал · браузер',
    'Склади · архіви',
    'Сортувальна · тимчасове й кеш',
    'Повітряний порт · хмарна папка',
    'Музей · найстаріша папка',
    'Фортеця · антивірус',
    'Завод · інструменти розробника'
  ])
  await expect(panel).toContainText('Один файл понад 5 ГБ.')
  await page.screenshot({ path: 'test-results/glossary.png' })
})

test('closes with Escape, the close button and a second click', async () => {
  const waysToClose = [
    () => page.keyboard.press('Escape'),
    () => panel.getByRole('button', { name: 'Закрити' }).click(),
    () => button.click()
  ]
  for (const close of waysToClose) {
    await button.click()
    await expect(panel).toBeVisible()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await close()
    await expect(panel).toBeHidden()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
  }
})

test('goes from the button into the panel with the keyboard and back', async () => {
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(panel).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: 'Закрити' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel).toBeHidden()
  await expect(button).toBeFocused()
})

test('scrolls in a low window', async () => {
  await resizeTo(500, 300)
  await button.click()
  const box = await panel.boundingBox()
  if (!box) throw new Error('The glossary has no size')
  expect(box.y + box.height).toBeLessThanOrEqual(300)

  const last = panel.getByText('Програми, якими створюють інші програми.')
  await expect(last).not.toBeInViewport()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20)
  await page.mouse.wheel(0, 3000)
  await expect(last).toBeInViewport()
})

test('scrolls to the special places with the keyboard', async () => {
  await resizeTo(500, 300)
  await button.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('group', { name: 'Глосарій' })).toBeFocused()
  const last = panel.getByText('Програми, якими створюють інші програми.')
  await expect(last).not.toBeInViewport()
  await page.keyboard.press('End')
  await expect(last).toBeInViewport()
})

test('covers the city: nothing under the panel is shown', async () => {
  await resizeTo(500, 600)
  await button.click()
  const { x, y } = await pointOverCity()
  await page.mouse.move(x, y, { steps: 5 })
  await nextFrames()
  await expect(page.locator('#info')).toBeHidden()
})

test('covers the city when a drag of the camera ends over the panel', async () => {
  await button.click()
  const box = await panel.boundingBox()
  if (!box) throw new Error('The glossary has no size')
  const start = await page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    return window.cityScene?.screenPointOf(snapshot?.city.buildings[0]?.id ?? '') ?? null
  })
  if (!start) throw new Error('The building is out of view')
  const end = { x: box.x + 60, y: start.y }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 5 })
  await nextFrames()
  // The map follows the cursor, so the city is now under the panel.
  expect(await page.evaluate(({ x, y }) => window.cityScene?.pick(x, y) !== null, end)).toBe(true)
  expect(end.y).toBeLessThan(box.y + box.height)
  // Even a short flash of the information counts.
  await page.evaluate(() => {
    const seen: boolean[] = []
    Object.assign(window, { seen })
    new MutationObserver(() => seen.push(!document.querySelector<HTMLElement>('#info')?.hidden)).observe(
      document.querySelector('#info')!,
      { attributes: true, attributeFilter: ['hidden'] }
    )
  })
  await page.mouse.up()
  await nextFrames()
  expect(await page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)).not.toContain(true)
})

test('hides the place it opens over', async () => {
  await resizeTo(500, 600)
  await button.click()
  const { x, y } = await pointOverCity()
  await page.keyboard.press('Escape')
  await page.mouse.move(x, y)
  await expect(page.locator('#info')).toBeVisible()
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(panel).toBeVisible()
  await expect(page.locator('#info')).toBeHidden()
})
