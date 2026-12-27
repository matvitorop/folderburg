import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { createSandbox, launchApp, type Sandbox } from './launch'

let sandbox: Sandbox
test.beforeEach(() => {
  sandbox = createSandbox()
})
test.afterEach(() => sandbox.remove())

async function waitForState(page: Page, state: string): Promise<void> {
  await expect.poll(() => page.evaluate(async () => (await window.cityApi.getState()).status.state)).toBe(state)
}

function buildingPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const { snapshot } = await window.cityApi.getState()
    return snapshot?.city.buildings.map((building) => building.info.path) ?? []
  })
}

/** Runs the app until the made-up disk is scanned and saved. */
async function scanOnce(): Promise<string[]> {
  const app = await launchApp(sandbox.disk, sandbox.data)
  const page = await app.firstWindow()
  await waitForState(page, 'done')
  const paths = await buildingPaths(page)
  await app.close()
  return paths
}

const bothFolders = (): string[] => [join(sandbox.disk, 'photos'), join(sandbox.disk, 'docs')]

test('scans the disk in the background', async () => {
  expect(await scanOnce()).toEqual(expect.arrayContaining(bothFolders()))
})

test('keeps the saved city when the disk turns out empty', async () => {
  await scanOnce()

  const app = await launchApp(sandbox.emptyDisk, sandbox.data)
  const page = await app.firstWindow()
  await waitForState(page, 'failed')

  expect(await buildingPaths(page)).toEqual(expect.arrayContaining(bothFolders()))
  await app.close()
})

test('closes at once and leaves the saved city intact', async () => {
  await scanOnce()

  const app = await launchApp(sandbox.disk, sandbox.data)
  const startedAt = Date.now()
  await app.close()

  expect(Date.now() - startedAt).toBeLessThan(5000)
  const saved: unknown = JSON.parse(readFileSync(join(sandbox.data, 'city.json'), 'utf8'))
  expect(saved).toMatchObject({ version: 1 })
})
