import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { channels } from '../src/shared/api'
import type { CitySnapshot, ScanStatus } from '../src/shared/types'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
let app: ElectronApplication | undefined
test.beforeEach(() => {
  sandbox = createSandbox()
})
test.afterEach(async () => {
  await app?.close()
  app = undefined
  sandbox.remove()
})

async function open(root: string): Promise<Page> {
  app = await launchApp(root, sandbox.data)
  return app.firstWindow()
}

/** Opens the made-up disk and waits until its city is drawn and the scan is over. */
async function openCity(): Promise<Page> {
  const page = await open(sandbox.disk)
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
  return page
}

/** Delivers a message to the window the same way the main process does. */
async function send(channel: string, data: ScanStatus | CitySnapshot): Promise<void> {
  await app?.evaluate(
    ({ BrowserWindow }, message) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send(message.channel, message.data)
    },
    { channel, data }
  )
}

function screenPointOf(page: Page, id: string): Promise<{ x: number; y: number } | null> {
  return page.evaluate((placeId) => window.cityScene?.screenPointOf(placeId) ?? null, id)
}

const scanning: ScanStatus = {
  state: 'scanning',
  progress: { volumeLabel: 'Система (C:)', folders: 12_000, files: 90_000 }
}

test('shows the city, and zooming in changes the picture', async () => {
  const page = await openCity()
  const far = await page.screenshot({ path: 'test-results/city-far.png' })
  await page.mouse.move(700, 450)
  await page.mouse.wheel(0, -1500)
  await page.waitForTimeout(500)
  const near = await page.screenshot({ path: 'test-results/city-near.png' })
  expect(near.equals(far)).toBe(false)
})

test('explains what happened when there are no disks', async () => {
  const page = await open(join(sandbox.disk, 'missing'))
  await expect(page.locator('#status')).toHaveText('Не вдалося знайти жодного диска')
})

test('shows scan progress while there is no city yet', async () => {
  const page = await open(sandbox.emptyDisk)
  await expect(page.locator('#status')).toHaveText('Не вдалося знайти жодного диска')
  await send(channels.status, scanning)
  await expect(page.locator('#status')).toHaveText('Досліджую Система (C:): 12 000 папок')
})

test('says that the visible city is being updated', async () => {
  const page = await openCity()
  await send(channels.status, scanning)
  await expect(page.locator('#status')).toHaveText('Оновлюю місто…')
})

test('keeps showing the saved city when the update fails', async () => {
  await openCity()
  await app?.close()

  const page = await open(sandbox.emptyDisk)
  await expect(page.locator('#status')).toHaveText('Не вдалося оновити. Показую попереднє місто')
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
})

test('finds the building, the district, or nothing under the cursor', async () => {
  const page = await openCity()
  const found = await page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    const scene = window.cityScene
    if (!snapshot || !scene) throw new Error('The city is not ready')
    const idAt = (x: number, y: number): string | null => {
      const place = scene.pick(x, y)
      if (!place) return null
      return place.type === 'building' ? place.building.id : place.district.id
    }
    const { buildings, districts } = snapshot.city
    return {
      expected: buildings.map(({ id }) => id),
      buildings: buildings.map(({ id }) => {
        const point = scene.screenPointOf(id)
        return point && idAt(point.x, point.y)
      }),
      // The street between the two buildings crosses the middle of the only district.
      expectedDistrict: districts[0]?.id,
      district: idAt(innerWidth / 2, innerHeight / 2),
      corner: idAt(2, 2),
      unknown: scene.screenPointOf('no such place')
    }
  })
  expect(found.buildings).toEqual(found.expected)
  expect(found.district).toBe(found.expectedDistrict)
  expect(found.corner).toBeNull()
  expect(found.unknown).toBeNull()
})

test('highlights a place and removes the highlight', async () => {
  const page = await openCity()
  const highlightFirst = (on: boolean): Promise<void> =>
    page.evaluate(async (enabled) => {
      const { snapshot } = await window.cityApi.getState()
      const building = snapshot?.city.buildings[0]
      if (!building) throw new Error('The city is not ready')
      window.cityScene?.highlight(enabled ? { type: 'building', building } : null)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, on)

  const plain = await page.screenshot()
  await highlightFirst(true)
  expect((await page.screenshot()).equals(plain)).toBe(false)
  await highlightFirst(false)
  expect((await page.screenshot()).equals(plain)).toBe(true)
})

test('an updated city does not move the camera the user has moved', async () => {
  const page = await openCity()
  const snapshot = await page.evaluate(async () => (await window.cityApi.getState()).snapshot)
  const id = snapshot?.city.buildings[0]?.id
  if (!snapshot || !id) throw new Error('The city is not ready')

  const start = await screenPointOf(page, id)
  await page.mouse.move(700, 450)
  await page.mouse.wheel(0, -300)
  await expect.poll(() => screenPointOf(page, id)).not.toEqual(start)
  const moved = await screenPointOf(page, id)

  // The extra building proves that the new city has really been shown.
  const added = { ...snapshot.city.buildings[0]!, id: 'added' }
  const city = { ...snapshot.city, buildings: [...snapshot.city.buildings, added] }
  await send(channels.snapshot, { ...snapshot, city })
  await expect.poll(() => screenPointOf(page, 'added')).toEqual(moved)
  expect(await screenPointOf(page, id)).toEqual(moved)
})
