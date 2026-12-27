import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, type ElectronApplication } from '@playwright/test'

/** Temporary folders for one test: a made-up disk and the app data. */
export interface Sandbox {
  disk: string
  emptyDisk: string
  data: string
  remove(): void
}

export function createSandbox(): Sandbox {
  const base = mkdtempSync(join(tmpdir(), 'disk-city-e2e-'))
  const at = (name: string): string => {
    const path = join(base, name)
    mkdirSync(path, { recursive: true })
    return path
  }
  const disk = at('disk')
  writeFileSync(join(at('disk/photos'), 'a.jpg'), 'x'.repeat(2000))
  writeFileSync(join(at('disk/docs'), 'b.txt'), 'x'.repeat(100))
  return {
    disk,
    emptyDisk: at('empty'),
    data: at('data'),
    // Windows may hold the app data for a moment after the app closes.
    remove: () => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

/**
 * Always starts the app on a made-up disk, so tests never touch the real ones.
 * A new city gets the given seed, so that every run of a test sees the same one.
 */
export async function launchApp(root: string, data: string, seed = 1): Promise<ElectronApplication> {
  const variables = {
    ...process.env,
    DISK_CITY_ROOT: root,
    DISK_CITY_DATA: data,
    DISK_CITY_SEED: String(seed)
  }
  const env = Object.entries(variables).filter((entry): entry is [string, string] => entry[1] !== undefined)
  const electronApp = await _electron.launch({ args: ['.'], env: Object.fromEntries(env) })
  // The real cursor may be over the window and would change what is under it.
  // Playwright sends its own mouse events directly to the page, so they still work.
  await electronApp.evaluate(({ app, BrowserWindow }) => {
    app.on('browser-window-created', (_event, window) => window.setIgnoreMouseEvents(true))
    for (const window of BrowserWindow.getAllWindows()) window.setIgnoreMouseEvents(true)
  })
  return electronApp
}
