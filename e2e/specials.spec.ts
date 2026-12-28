import { mkdirSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import type { SpecialId } from '../src/shared/types'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
let app: ElectronApplication | undefined
let disk: string | undefined
test.beforeEach(() => {
  sandbox = createSandbox()
})
test.afterEach(async () => {
  await app?.close()
  app = undefined
  sandbox.remove()
  // Its large files would stay with the results.
  if (disk) rmSync(disk, { recursive: true, force: true })
  disk = undefined
})

/** These need a folder of at least 50 MB. */
const onlyLarge: SpecialId[] = ['fortress', 'station', 'post', 'factory', 'recycling']

/** Every place that a made-up disk can have; the town hall needs a system drive. */
const folders: { special: SpecialId; name: string; files: number; type: string }[] = [
  { special: 'market', name: 'Desktop', files: 3, type: 'txt' },
  { special: 'port', name: 'Downloads', files: 3, type: 'exe' },
  { special: 'airfield', name: 'Dropbox', files: 3, type: 'txt' },
  { special: 'funPark', name: 'Epic Games', files: 3, type: 'pak' },
  { special: 'panelHouse', name: 'node_modules', files: 3, type: 'js' },
  { special: 'fortress', name: 'ESET', files: 3, type: 'dll' },
  { special: 'station', name: 'Mozilla Firefox', files: 3, type: 'dll' },
  { special: 'post', name: 'Telegram Desktop', files: 3, type: 'dat' },
  { special: 'factory', name: 'nodejs', files: 3, type: 'exe' },
  { special: 'recycling', name: 'temp', files: 3, type: 'tmp' },
  { special: 'workshop', name: 'my-project', files: 3, type: 'ts' },
  { special: 'garden', name: 'Summer', files: 30, type: 'jpg' },
  { special: 'cinema', name: 'Films', files: 5, type: 'mp4' },
  { special: 'concertHall', name: 'Songs', files: 30, type: 'mp3' },
  { special: 'library', name: 'Books', files: 30, type: 'pdf' },
  { special: 'warehouse', name: 'Backups', files: 10, type: 'zip' },
  { special: 'museum', name: 'Old things', files: 10, type: 'dat' }
]

test('every special folder has its own place in the city', async ({}, testInfo) => {
  // The temporary folder of Windows is in AppData, where no project is the user's own.
  disk = testInfo.outputPath('disk')
  for (const { special, name, files, type } of folders) {
    const folder = join(disk, name)
    mkdirSync(folder, { recursive: true })
    if (special === 'workshop') mkdirSync(join(folder, '.git'))
    for (let i = 0; i < files; i += 1) {
      const file = join(folder, `file${i}.${type}`)
      writeFileSync(file, 'x'.repeat(1000))
      if (i === 0 && onlyLarge.includes(special)) truncateSync(file, 50 * 1024 ** 2)
      if (special === 'museum') utimesSync(file, new Date('2001-02-03'), new Date('2001-02-03'))
    }
  }
  app = await launchApp(disk, sandbox.data)
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  await expect(page.locator('#status')).toHaveText('')

  const seen = await page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    const special = snapshot?.city.buildings.filter((building) => building.special) ?? []
    return special.map((building) => {
      const point = window.cityScene?.screenPointOf(building.id)
      const place = point && window.cityScene?.pick(point.x, point.y)
      const found = place?.type === 'building' ? place.building.info.name : null
      return { special: building.special, name: building.info.name, found }
    })
  })
  const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name)
  const expected = folders.map(({ special, name }) => ({ special, name, found: name }))
  expect(seen.sort(byName)).toEqual(expected.sort(byName))

  await page.mouse.move(700, 450)
  await page.mouse.wheel(0, -300)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/specials.png' })
  expect(errors).toEqual([])
})
