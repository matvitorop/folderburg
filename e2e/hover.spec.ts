import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { channels } from '../src/shared/api'
import type { Building, BuildingKind, CitySnapshot, District, PlaceInfo } from '../src/shared/types'
import { createSandbox, launchApp, type Sandbox } from './launch'

// Windows does not allow angle brackets in names.
const folderName = process.platform === 'win32' ? 'docs & b' : 'docs & <b>'

let sandbox: Sandbox
let app: ElectronApplication
let page: Page
test.beforeEach(async () => {
  sandbox = createSandbox()
  mkdirSync(join(sandbox.disk, folderName))
  writeFileSync(join(sandbox.disk, folderName, 'c.txt'), 'x'.repeat(1536))
  app = await launchApp(sandbox.disk, sandbox.data)
  page = await app.firstWindow()
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')
})
test.afterEach(async () => {
  await app.close()
  sandbox.remove()
})

async function hover(id: string): Promise<{ x: number; y: number }> {
  const point = await page.evaluate((placeId) => window.cityScene?.screenPointOf(placeId) ?? null, id)
  if (!point) throw new Error(`${id} is out of view`)
  await page.mouse.move(point.x, point.y)
  return point
}

function hoverFolder(): Promise<{ x: number; y: number }> {
  return hover(`TEST|${sandbox.disk}\\${folderName}`)
}

test('shows information about the place under the cursor and hides it over the sky', async () => {
  const info = page.locator('#info')
  await hoverFolder()
  await expect(info).toBeVisible()
  await expect(info.getByText(folderName, { exact: true })).toBeVisible()
  for (const text of ['Будинок · папка', 'Розмір', '1,5 КБ', 'Файлів', 'Створено', 'Змінено']) {
    await expect(info).toContainText(text)
  }

  await page.mouse.move(2, 2)
  await expect(info).toBeHidden()
})

test('hides the information while the camera is dragged', async () => {
  const info = page.locator('#info')
  const { x, y } = await hoverFolder()
  await expect(info).toBeVisible()

  await page.mouse.down()
  await expect(info).toBeHidden()
  // The map follows the cursor, so the same folder stays under it.
  await page.mouse.move(x + 40, y + 20, { steps: 5 })
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await expect(info).toBeHidden()

  await page.mouse.up()
  await expect(info).toBeVisible()
})

test('keeps the information inside a small window', async () => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(500, 420))
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(500)
  await hoverFolder()
  await expect(page.locator('#info')).toBeVisible()

  const box = await page.locator('#info').boundingBox()
  if (!box) throw new Error('The information has no size')
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(500)
  expect(box.y + box.height).toBeLessThanOrEqual(420)
})

test('names every type of place', async () => {
  const infoOf = (name: string, denied = false): PlaceInfo => ({
    name,
    path: `X:\\${name}`,
    size: 1,
    fileCount: 1,
    createdMs: 0,
    modifiedMs: 0,
    denied
  })
  // The sea begins near z = 0, so the city stands north of it.
  const north = -150
  const district = (id: string, level: number, corner: number, side: number): District => ({
    id,
    level,
    outline: [
      { x: corner, z: north + corner },
      { x: corner + side, z: north + corner },
      { x: corner + side, z: north + corner + side },
      { x: corner, z: north + corner + side }
    ],
    info: infoOf(id)
  })
  const building = (
    id: string,
    kind: BuildingKind,
    x: number,
    z: number,
    denied = false,
    more: Partial<Building> = {}
  ): Building => ({
    id,
    kind,
    lot: { x: x + 3, z: north + z + 3, width: 6, depth: 6, turn: 0 },
    // Towards the camera, so that the picture shows the doors.
    front: Math.PI / 2,
    height: 3,
    info: infoOf(id, denied),
    special: null,
    windows: 1,
    projects: 0,
    ...more
  })
  // The middle of every district is left empty, so that the cursor can reach it.
  const snapshot: CitySnapshot = {
    version: 4,
    scannedAtMs: 0,
    city: {
      site: { seed: 1, style: 'old', river: [], riverHalfWidth: 15, center: { x: 50, z: north + 50 }, plazaRadius: 5 },
      bounds: { minX: 0, maxX: 100, minZ: north, maxZ: north + 100 },
      districts: [district('volume', 0, 0, 100), district('area', 1, 5, 40), district('block', 2, 8, 10)],
      buildings: [
        building('folder', 'folder', 60, 60),
        building('tower', 'tower', 75, 60),
        building('loose', 'loose', 60, 80),
        building('merged', 'merged', 75, 80),
        building('denied', 'folder', 60, 20, true),
        building('photos', 'folder', 60, 40, false, { special: 'garden' }),
        // A landmark has the info of the district around it.
        building('area|landmark', 'landmark', 75, 40, false, { special: 'funPark', info: infoOf('area') }),
        building('code', 'folder', 75, 20, false, { projects: 3 })
      ],
      blocks: []
    }
  }
  await app.evaluate(
    ({ BrowserWindow }, message) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send(message.channel, message.snapshot)
    },
    { channel: channels.snapshot, snapshot }
  )
  await expect.poll(() => page.evaluate(() => window.cityScene?.screenPointOf('denied') ?? null)).not.toBeNull()

  const info = page.locator('#info')
  const types = {
    volume: 'Округ · диск',
    area: 'Район · велика папка',
    block: 'Квартал · папка в папці',
    folder: 'Будинок · папка',
    tower: 'Хмарочос · великий файл',
    loose: 'Гуртожиток · файли без папки',
    merged: 'Приватний сектор · багато малих папок',
    denied: 'Зачинений будинок · немає доступу',
    photos: 'Сад · фото',
    code: 'Будинок · папка'
  }
  for (const [id, type] of Object.entries(types)) {
    await hover(id)
    await expect(info.getByText(id, { exact: true })).toBeVisible()
    await expect(info.getByText(type, { exact: true })).toBeVisible()
    // Only a house with projects inside tells about them.
    await expect(info.getByText('Усередині проєктів', { exact: true })).toBeVisible({ visible: id === 'code' })
  }
  await expect(info.locator('dt', { hasText: 'Усередині проєктів' }).locator('+ dd')).toHaveText('3')

  await hover('area|landmark')
  await expect(info.getByText('Парк розваг · ігри', { exact: true })).toBeVisible()
  await expect(info.getByRole('heading')).toHaveText('area')
  await expect(info.getByText('X:\\area', { exact: true })).toBeVisible()
  // Taken here because the path is made up; the other tests show a real temporary folder.
  await page.screenshot({ path: 'test-results/hover.png' })
})
