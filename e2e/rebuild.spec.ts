import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { channels } from '../src/shared/api'
import type { CityStyle, Lot, ScanStatus } from '../src/shared/types'
import { createSandbox, launchApp, type Sandbox } from './launch'

interface Places {
  style: CityStyle
  /** Building id → its lot. */
  lots: Record<string, Omit<Lot, 'blockId'>>
}

let sandbox: Sandbox
let app: ElectronApplication | undefined
let page: Page
test.beforeEach(() => {
  sandbox = createSandbox()
  for (let i = 0; i < 12; i += 1) addFolder(`folder${i}`, 100 * (i + 1))
})
test.afterEach(async () => {
  await close()
  sandbox.remove()
})

function addFolder(name: string, bytes: number): void {
  mkdirSync(join(sandbox.disk, name))
  writeFileSync(join(sandbox.disk, name, 'a.txt'), 'x'.repeat(bytes))
}

/** Another seed proves that the places come from the saved design. */
async function open(seed: number): Promise<void> {
  app = await launchApp(sandbox.disk, sandbox.data, seed)
  page = await app.firstWindow()
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
}

async function close(): Promise<void> {
  await app?.close()
  app = undefined
}

function places(): Promise<Places> {
  return page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    if (!snapshot) throw new Error('The city is not ready')
    const { site, buildings } = snapshot.city
    return { style: site.style, lots: Object.fromEntries(buildings.map(({ id, lot }) => [id, lot])) }
  })
}

const rebuildButton = (): Locator => page.getByRole('button', { name: 'Перебудувати місто' })
const dialog = (): Locator => page.getByRole('dialog')

async function rebuild(): Promise<void> {
  const { style } = await places()
  await rebuildButton().click()
  await dialog().getByRole('button', { name: 'Перебудувати' }).click()
  await expect(dialog()).toBeHidden()
  await expect.poll(async () => (await places()).style).not.toBe(style)
  await expect(page.locator('#status')).toHaveText('')
}

test('nothing moves after a restart with new folders', async () => {
  await open(1)
  const before = await places()
  await close()
  addFolder('new1', 5000)
  addFolder('new2', 50)

  await open(2)
  const after = await places()
  expect(after.style).toBe(before.style)
  expect(after.lots).toMatchObject(before.lots)
  expect(Object.keys(after.lots)).toHaveLength(Object.keys(before.lots).length + 2)
})

test('nothing moves when only the design is left', async () => {
  await open(1)
  const before = await places()
  await close()
  rmSync(join(sandbox.data, 'city.json'))

  await open(2)
  expect(await places()).toEqual(before)
})

test('a rebuild gives another city and keeps it', async () => {
  await open(1)
  const before = await places()
  await rebuild()
  const after = await places()
  expect(Object.keys(after.lots).sort()).toEqual(Object.keys(before.lots).sort())
  for (const [id, lot] of Object.entries(after.lots)) expect(lot, id).not.toEqual(before.lots[id])
  await expect(rebuildButton()).toBeEnabled()
  await close()

  await open(2)
  expect(await places()).toEqual(after)
})

test('the new design wins when the app closed before the new city was saved', async () => {
  await open(1)
  const cityFile = join(sandbox.data, 'city.json')
  const oldCity = readFileSync(cityFile)
  await rebuild()
  const after = await places()
  await close()
  writeFileSync(cityFile, oldCity)

  await open(2)
  expect(await places()).toEqual(after)
})

test('explains the rebuild, and a refusal changes nothing', async () => {
  await open(1)
  const before = await places()
  const designFile = join(sandbox.data, 'design.json')
  const design = readFileSync(designFile, 'utf8')
  const refusals = [
    () => dialog().getByRole('button', { name: 'Скасувати' }).click(),
    () => page.keyboard.press('Escape')
  ]
  for (const refuse of refusals) {
    await rebuildButton().click()
    await expect(dialog()).toContainText(
      'Місто отримає новий характер, і всі райони змінять місця. Твої файли не зміняться.'
    )
    await page.screenshot({ path: 'test-results/rebuild.png' })
    await refuse()
    await expect(dialog()).toBeHidden()
    await expect(rebuildButton()).toBeEnabled()
  }
  expect(await places()).toEqual(before)
  expect(readFileSync(designFile, 'utf8')).toBe(design)
})

test('the button is disabled while scanning', async () => {
  await open(1)
  const send = (status: ScanStatus): Promise<void> | undefined =>
    app?.evaluate(
      ({ BrowserWindow }, message) => {
        BrowserWindow.getAllWindows()[0]?.webContents.send(message.channel, message.status)
      },
      { channel: channels.status, status }
    )
  await expect(rebuildButton()).toBeEnabled()
  await send({ state: 'scanning', progress: null })
  await expect(rebuildButton()).toBeDisabled()
  await send({ state: 'done' })
  await expect(rebuildButton()).toBeEnabled()
})

test('a second request during a rebuild is ignored', async () => {
  await open(1)
  await page.evaluate(async () => {
    const seen: string[] = []
    Object.assign(window, { seen })
    window.cityApi.onStatus((status) => {
      // Every scan begins without progress; the messages that follow do not matter here.
      if (status.state !== 'scanning' || !status.progress) seen.push(status.state)
    })
    await Promise.all([window.cityApi.rebuild(), window.cityApi.rebuild()])
  })
  // The last status may arrive after the answer. A second scan would add its own statuses.
  const states = (): Promise<string[]> => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  await expect.poll(states).toEqual(['scanning', 'done'])
})

test('shows the whole new city even if the camera was moved', async () => {
  await open(1)
  const visible = (): Promise<number> =>
    page.evaluate(async () => {
      const { snapshot } = await window.cityApi.getState()
      return snapshot?.city.buildings.filter(({ id }) => window.cityScene?.screenPointOf(id)).length ?? 0
    })
  const all = await visible()
  await page.mouse.move(300, 300)
  for (let i = 0; i < 8; i += 1) await page.mouse.wheel(0, -500)
  await expect.poll(visible).toBeLessThan(all)

  await rebuild()
  await expect.poll(visible).toBe(all)
})
