import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { buildCity } from '../src/core/buildCity'
import { styleFor } from '../src/core/site'
import type { Place } from '../src/renderer/cityScene'
import { channels } from '../src/shared/api'
import { config } from '../src/shared/config'
import type { CitySnapshot, CityStyle, ScanStatus } from '../src/shared/types'
import { makeDisk, makeSystemDisk } from '../tests/helpers/fakeDisk'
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

/** The pixels of a screenshot, counted in the window: Node has no PNG decoder. */
function shareOfPixels(page: Page, images: Buffer[], what: 'water' | 'trees' | 'roofs'): Promise<number> {
  return page.evaluate(
    async ({ encoded, what }) => {
      const pictures = await Promise.all(
        encoded.map(async (image) => {
          const bytes = Uint8Array.from(atob(image), (char) => char.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
          context.drawImage(bitmap, 0, 0)
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data
        })
      )
      const [a] = pictures
      let count = 0
      for (let i = 0; i < a!.length; i += 4) {
        // Only water is much more blue than red; the sky is pale.
        if (what === 'water') count += a![i + 2]! - a![i]! > 45 ? 1 : 0
        // Trees are the only dark green: grass and parks are light.
        else if (what === 'trees') count += a![i + 1]! < 120 && a![i + 1]! - Math.max(a![i]!, a![i + 2]!) > 15 ? 1 : 0
        // Tiles are much more red than blue; walls, streets and sand are pale.
        else count += a![i]! - a![i + 2]! > 80 ? 1 : 0
      }
      return count / (a!.length / 4)
    },
    { encoded: images.map((image) => image.toString('base64')), what }
  )
}

/**
 * Highlights the first building or the first district and removes the highlight again.
 * Returns the share of the picture that the highlight changed, and how many pixels around it stayed changed.
 *
 * The pixels come from the canvas. A screenshot of the window between the frames is not exact: with the same
 * commands to the graphics card, the next frame sometimes had a few pixels of the ground brighter or darker by 1 of 255.
 */
async function highlightAndRemove(page: Page, what: 'building' | 'district'): Promise<{ changed: number; left: number }> {
  const { pictures, ...result } = await page.evaluate(async (type) => {
    const { snapshot } = await window.cityApi.getState()
    const building = snapshot?.city.buildings[0]
    const district = snapshot?.city.districts[0]
    const scene = window.cityScene
    if (!building || !district || !scene) throw new Error('The city is not ready')
    const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
    const { width, height } = canvas
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!

    async function pictureWith(place: Place | null): Promise<ImageData> {
      scene!.highlight(place)
      // The scene has asked for this frame first. After the frame the canvas is empty.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => {
          context.drawImage(canvas, 0, 0)
          resolve()
        })
      )
      return context.getImageData(0, 0, width, height)
    }
    const isChanged = (a: ImageData, b: ImageData, i: number): boolean =>
      [0, 1, 2].some((channel) => a.data[i + channel] !== b.data[i + channel])

    const before = await pictureWith(null)
    const highlighted = await pictureWith(type === 'building' ? { type, building } : { type, district })
    const after = await pictureWith(null)

    let changed = 0
    const area = { left: width, top: height, right: 0, bottom: 0 }
    for (let i = 0; i < before.data.length; i += 4) {
      if (!isChanged(before, highlighted, i)) continue
      changed += 1
      const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)]
      area.left = Math.min(area.left, x)
      area.right = Math.max(area.right, x)
      area.top = Math.min(area.top, y)
      area.bottom = Math.max(area.bottom, y)
    }

    let left = 0
    const around = 20
    const difference = new ImageData(width, height)
    for (let i = 0; i < before.data.length; i += 4) {
      const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)]
      const isNear =
        x >= area.left - around && x <= area.right + around && y >= area.top - around && y <= area.bottom + around
      const isLeft = isNear && isChanged(before, after, i)
      if (isLeft) left += 1
      // What stayed is red over a pale copy.
      const pale = [0, 1, 2].map((channel) => 200 + before.data[i + channel]! / 5)
      difference.data.set(isLeft ? [255, 0, 0, 255] : [...pale, 255], i)
    }

    const pictures: Record<string, string> = {}
    for (const [name, image] of Object.entries(left > 0 ? { before, after, difference } : {})) {
      context.putImageData(image, 0, 0)
      const blob = await context.canvas.convertToBlob()
      const bytes = new Uint8Array(await blob.arrayBuffer())
      pictures[name] = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    }
    return { changed: changed / (width * height), left, pictures }
  }, what)
  // Only after a failure: they show what stayed and where.
  for (const [name, picture] of Object.entries(pictures)) {
    writeFileSync(test.info().outputPath(`${name}.png`), Buffer.from(picture, 'base64'))
  }
  return result
}

const scanning: ScanStatus = {
  state: 'scanning',
  progress: { volumes: [{ label: 'Система (C:)', state: 'scanning' }], folders: 12_000, files: 90_000, share: 0.3 }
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

for (const style of ['old', 'port', 'avenues'] satisfies CityStyle[]) {
  test(`shows a large made-up city: ${style}`, async () => {
    // Without a graphics card, as in CI, every frame of this city takes about a second or more.
    test.slow()
    const page = await openCity()
    let seed = 1
    while (styleFor(seed) !== style) seed += 1
    // Few long chains of folders, as on a real computer.
    const disks = [makeSystemDisk('C1', 4000, 0.1), makeDisk('D1', 'D', 2000, 0.1)]
    const { city } = buildCity(disks, config, { seed })
    expect(city.buildings.length).toBeGreaterThan(2000)
    await send(channels.snapshot, { version: 4, scannedAtMs: 0, city })

    const largest = city.buildings.reduce((a, b) => (b.info.size > a.info.size ? b : a))
    await expect.poll(() => screenPointOf(page, largest.id)).not.toBeNull()
    // A building that hangs in the air or drowns is not found where its roof should be.
    const seen = await page.evaluate((ids) => {
      const found = ids.filter((id) => {
        const point = window.cityScene?.screenPointOf(id)
        const place = point && window.cityScene?.pick(point.x, point.y)
        return place?.type === 'building'
      })
      return found.length
    }, city.buildings.map(({ id }) => id))
    expect(seen).toBeGreaterThan(city.buildings.length * 0.95)
    const far = await page.screenshot({ path: `test-results/city-${style}-far.png` })
    expect(await shareOfPixels(page, [far], 'water')).toBeGreaterThan(0.003)
    expect(await shareOfPixels(page, [far], 'trees')).toBeGreaterThan(0.01)

    await page.mouse.move(700, 450)
    for (let i = 0; i < 8; i += 1) await page.mouse.wheel(0, -500)
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(760, 330, { steps: 3 })
    await page.mouse.up({ button: 'right' })
    await page.mouse.move(2, 2)
    const near = await page.screenshot({ path: `test-results/city-${style}-near.png` })
    expect(await shareOfPixels(page, [near], 'roofs')).toBeGreaterThan(0.005)
  })
}

test('explains what happened when there are no disks', async () => {
  const page = await open(join(sandbox.disk, 'missing'))
  await expect(page.locator('#loading')).toContainText('Не вдалося знайти жодного диска', { useInnerText: true })
  await expect(page.locator('#status')).toHaveText('')
})

test('shows scan progress while there is no city yet', async () => {
  const page = await open(sandbox.emptyDisk)
  await expect(page.locator('#loading')).toContainText('Не вдалося знайти жодного диска', { useInnerText: true })
  await send(channels.status, scanning)
  await expect(page.locator('#loading')).toContainText('12 000 папок · 90 000 файлів')
  await expect(page.locator('#loading')).not.toContainText('Не вдалося', { useInnerText: true })
  await expect(page.locator('#status')).toHaveText('')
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
  const { changed, left } = await highlightAndRemove(page, 'building')
  expect(changed).toBeGreaterThan(0)
  expect(left).toBe(0)
})

test('highlights a district with an outline on the ground and removes it', async () => {
  const page = await openCity()
  const { changed, left } = await highlightAndRemove(page, 'district')
  // An outline is thin: it does not fill the district.
  expect(changed).toBeGreaterThan(0.001)
  expect(changed).toBeLessThan(0.1)
  expect(left).toBe(0)

  await page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    window.cityScene?.highlight({ type: 'district', district: snapshot!.city.districts[0]! })
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await page.screenshot({ path: 'test-results/district.png' })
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
