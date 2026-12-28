import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { channels } from '../src/shared/api'
import type { Lot, ScanProgress, ScanStatus } from '../src/shared/types'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
let app: ElectronApplication | undefined
let page: Page
test.beforeEach(() => {
  sandbox = createSandbox()
})
test.afterEach(async () => {
  await close()
  sandbox.remove()
})

async function open(root: string, seed = 1): Promise<void> {
  app = await launchApp(root, sandbox.data, seed)
  page = await app.firstWindow()
}

async function close(): Promise<void> {
  await app?.close()
  app = undefined
}

const screen = (): Locator => page.locator('#loading')
const retry = (): Locator => page.getByRole('button', { name: 'Спробувати ще раз' })
const button = (name: string): Locator => page.getByRole('button', { name })

async function cityIsReady(): Promise<void> {
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
}

/** Delivers a status to the window the same way the main process does. */
async function send(status: ScanStatus): Promise<void> {
  await app?.evaluate(
    ({ BrowserWindow }, message) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send(message.channel, message.status)
    },
    { channel: channels.status, status }
  )
}

function scanning(progress: Partial<ScanProgress>): ScanStatus {
  return { state: 'scanning', progress: { volumes: [], folders: 0, files: 0, share: 0, ...progress } }
}

/** Runs in the window: remembers the opacity of the loading screen in every frame in which it is visible. */
function watchScreen(): void {
  const opacities: number[] = []
  Object.assign(window, { opacities })
  const look = (): void => {
    const element = document.querySelector('#loading')
    if (element?.checkVisibility()) opacities.push(Number(getComputedStyle(element).opacity))
    requestAnimationFrame(look)
  }
  look()
}

function seenOpacities(): Promise<number[]> {
  return page.evaluate(() => (window as unknown as { opacities: number[] }).opacities)
}

/** The window without a city: nothing was found, and no scan is running. */
async function openWithoutCity(): Promise<void> {
  await open(sandbox.emptyDisk)
  await expect(retry()).toBeVisible()
}

const atForty: ScanStatus = scanning({
  volumes: [
    { label: 'Система (C:)', state: 'done' },
    { label: 'Ігри (D:)', state: 'scanning' },
    { label: 'Диск E:', state: 'waiting' }
  ],
  folders: 128_400,
  files: 1_204_000,
  share: 0.4
})

/** Waits until every house has risen and the crane has arrived. */
async function pictureIsStill(): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)))
}

test('the first start shows the screen, then the city fades in', async () => {
  await open(sandbox.disk)
  await cityIsReady()
  const { snapshot } = await page.evaluate(() => window.cityApi.getState())
  // The made-up disk is scanned before the window opens. So the window opens again in the middle of the first scan.
  await app!.evaluate(({ ipcMain }, channel) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, () => ({ snapshot: null, status: { state: 'scanning', progress: null } }))
  }, channels.state)
  await app!.context().addInitScript(watchScreen)
  await page.reload()
  await expect(screen()).toBeVisible()
  await expect(page.locator('#loading-percent')).toHaveText('0 %')
  await send(scanning({ share: 0.5 }))
  await expect(page.locator('#loading-percent')).toHaveText('50 %')

  await app!.evaluate(
    ({ BrowserWindow }, message) => {
      const { webContents } = BrowserWindow.getAllWindows()[0]!
      webContents.send(message.snapshotChannel, message.snapshot)
      webContents.send(message.statusChannel, { state: 'done' })
    },
    { snapshotChannel: channels.snapshot, statusChannel: channels.status, snapshot }
  )
  await cityIsReady()
  await expect(screen()).toBeHidden()
  const between = (await seenOpacities()).filter((opacity) => opacity > 0 && opacity < 1)
  expect(between.length).toBeGreaterThan(2)
  await expect(button('Перебудувати місто')).toBeEnabled()
  await expect(button('До центру')).toBeVisible()
})

test('the second start never shows the screen', async () => {
  await open(sandbox.disk)
  await cityIsReady()
  await close()

  await open(sandbox.disk)
  await page.evaluate(watchScreen)
  await cityIsReady()
  expect(await seenOpacities()).toEqual([])

  // Once more from the very first frame, which the test above may miss.
  await app!.context().addInitScript(watchScreen)
  await page.reload()
  await cityIsReady()
  expect(await seenOpacities()).toEqual([])
})

test('a rebuild never shows the screen', async () => {
  await open(sandbox.disk)
  await cityIsReady()
  await page.evaluate(watchScreen)
  await page.evaluate(() => window.cityApi.rebuild())
  await cityIsReady()
  await send(scanning({ share: 0.5 }))
  await expect(page.locator('#status')).toHaveText('Оновлюю місто…')
  expect(await seenOpacities()).toEqual([])
})

test('a missing disk shows the failure, and the button tries again', async () => {
  const missing = join(sandbox.disk, 'missing')
  await open(missing)
  await expect(page.getByRole('alert')).toContainText('Не вдалося знайти жодного диска')
  await expect(screen()).not.toContainText('Будуємо твоє місто', { useInnerText: true })
  await page.screenshot({ path: 'test-results/loading-failure.png' })

  mkdirSync(join(missing, 'photos'), { recursive: true })
  writeFileSync(join(missing, 'photos', 'a.jpg'), 'made up')
  await retry().click()
  await cityIsReady()
  await expect(screen()).toBeHidden()
})

test('a scan that crashed is not a missing disk, and the button scans again', async () => {
  // The app accepts this design, but no city can be built from it, so the background thread really dies.
  const land = { site: { river: [] }, districts: [null], blocks: [], seats: {} }
  writeFileSync(join(sandbox.data, 'design.json'), JSON.stringify({ version: 1, lots: {}, land }))
  await open(sandbox.disk)
  await expect(page.getByRole('alert')).toContainText("Не вдалося дослідити комп'ютер")
  await expect(page.getByRole('alert')).not.toContainText('диска')

  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    window.cityApi.onStatus(({ state }) => seen.push(state))
  })
  await retry().click()
  await expect
    .poll(() => page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)]))
    .toEqual(['scanning', 'failed'])
  await expect(page.getByRole('alert')).toContainText("Не вдалося дослідити комп'ютер")
})

test('trying again keeps the places of a saved design', async () => {
  const lots = (): Promise<Record<string, Lot>> =>
    page.evaluate(async () => {
      const { snapshot } = await window.cityApi.getState()
      return Object.fromEntries(snapshot!.city.buildings.map(({ id, lot }) => [id, lot as Lot]))
    })
  await open(sandbox.disk)
  await cityIsReady()
  const before = await lots()
  await close()
  rmSync(join(sandbox.data, 'city.json'))
  const away = `${sandbox.disk}-away`
  renameSync(sandbox.disk, away)

  await open(sandbox.disk, 2)
  await expect(retry()).toBeVisible()
  renameSync(away, sandbox.disk)
  await retry().click()
  await cityIsReady()
  expect(await lots()).toEqual(before)
})

test('shows how much is done', async () => {
  await openWithoutCity()
  await send(atForty)
  await expect(screen().getByRole('heading')).toHaveText('Будуємо твоє місто')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
  await expect(page.locator('#loading-percent')).toHaveText('40 %')
  await expect(page.locator('#loading-picture .house')).toHaveCount(24)
  await expect(page.locator('#loading-picture .house.risen')).toHaveCount(10)
  await expect(page.locator('#loading-drives li')).toHaveText([
    /^Система \(C:\)\s*✓$/,
    /^Ігри \(D:\)\s*досліджую…$/,
    /^Диск E:\s*чекає$/
  ])
  await expect(page.locator('#loading-counter')).toHaveText('128 400 папок · 1 204 000 файлів')
  await expect(screen()).toContainText(
    "Перший раз це може тривати кілька хвилин. Далі місто з'являтиметься одразу."
  )
  await expect(screen()).toContainText('Читаю лише назви, розміри й дати. Вміст файлів не відкриваю.')
  await expect(retry()).toBeHidden()
  for (const name of ['До центру', 'Перебудувати місто', 'Вигляд']) await expect(button(name)).toBeHidden()
  await expect(button('Глосарій')).toBeVisible()

  // The crane stands at the eleventh house.
  await pictureIsStill()
  const crane = await page.locator('#loading-crane').boundingBox()
  const next = await page.locator('#loading-picture .place').nth(10).boundingBox()
  expect(crane!.x + crane!.width / 2).toBeCloseTo(next!.x + next!.width / 2, 0)
  await page.screenshot({ path: 'test-results/loading-40.png' })
})

test('a house rises for every four percent', async () => {
  await openWithoutCity()
  // 0.28 / 0.04 and 0.29 * 100 are not whole numbers in a computer.
  for (const [share, houses] of [[0, 0], [0.0399, 0], [0.04, 1], [0.28, 7], [0.29, 7], [0.56, 14], [0.99, 24]] as const) {
    await send(scanning({ share }))
    await expect(page.locator('#loading-percent')).toHaveText(`${share === 0.0399 ? 3 : Math.round(share * 100)} %`)
    await expect(page.locator('#loading-picture .house.risen')).toHaveCount(houses)
  }
  await expect(page.locator('#loading-crane')).toBeHidden()
})

test('fits into a small window', async () => {
  await openWithoutCity()
  await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(800, 600))
  await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(800)
  await send(atForty)
  await expect(page.locator('#loading-percent')).toHaveText('40 %')
  await pictureIsStill()
  await page.screenshot({ path: 'test-results/loading-small.png' })
  const hidden = await screen().evaluate((element) => [
    element.scrollWidth - element.clientWidth,
    element.scrollHeight - element.clientHeight
  ])
  expect(hidden).toEqual([0, 0])
})

test('the counter is announced at most every 10 seconds', async () => {
  await openWithoutCity()
  await page.clock.install()
  // On a slow computer the window also sees the real scan of the empty disk, and announces it.
  await page.clock.fastForward(60_000)
  const announced = page.locator('#loading-announcement')
  await expect(announced).toHaveAttribute('role', 'status')
  await expect(page.locator('#loading-counter')).not.toHaveAttribute('aria-live')

  await send(scanning({ folders: 1000, files: 5000 }))
  await expect(announced).toHaveText('1 000 папок · 5 000 файлів')
  await send(scanning({ folders: 2000, files: 6000 }))
  await expect(page.locator('#loading-counter')).toHaveText('2 000 папок · 6 000 файлів')
  await expect(announced).toHaveText('1 000 папок · 5 000 файлів')
  await page.clock.fastForward(10_000)
  await send(scanning({ folders: 3000, files: 7000 }))
  await expect(announced).toHaveText('3 000 папок · 7 000 файлів')
})

test('with reduced motion houses do not rise and the city does not fade', async () => {
  await openWithoutCity()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await send(atForty)
  await expect(page.locator('#loading-picture .house.risen')).toHaveCount(10)
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)

  await page.evaluate(watchScreen)
  mkdirSync(join(sandbox.emptyDisk, 'photos'))
  writeFileSync(join(sandbox.emptyDisk, 'photos', 'a.jpg'), 'made up')
  await page.evaluate(() => window.cityApi.rebuild())
  await cityIsReady()
  expect((await seenOpacities()).every((opacity) => opacity === 1)).toBe(true)
})
