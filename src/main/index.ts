import { randomInt } from 'node:crypto'
import { join } from 'node:path'
import type { Worker } from 'node:worker_threads'
import { app, BrowserWindow, ipcMain, Menu } from 'electron'
import type { CityPlan } from '../core/buildCity'
import { channels, type CityState } from '../shared/api'
import type { City, CityDesign, CitySnapshot, KnownFolders, ScanStatus, Volume } from '../shared/types'
import { loadCity, saveCity } from './cityStore'
import { loadDesign, saveDesign } from './designStore'
import { findKnownFolders, knownFoldersIn } from './knownFolders'
import type { WorkerInput, WorkerMessage } from './scan/worker'
import createWorker from './scan/worker?nodeWorker'
import { listVolumes, usedBytesOf } from './volumes'

// Only for tests: a made-up disk, a temporary folder instead of userData and a fixed seed.
const testRoot = process.env.DISK_CITY_ROOT
const testData = process.env.DISK_CITY_DATA
const testSeed = process.env.DISK_CITY_SEED
// Before the single instance lock: the lock belongs to the userData folder.
if (testData) app.setPath('userData', testData)

let mainWindow: BrowserWindow | null = null
let worker: Worker | null = null
let snapshot: CitySnapshot | null = null
let design: CityDesign | null = null
let status: ScanStatus = { state: 'scanning', progress: null }

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  mainWindow = window
  window.on('closed', () => {
    mainWindow = null
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env.ELECTRON_RENDERER_URL
  // Tests reach the scene through window.cityScene, which exists only with this flag.
  const search = testRoot ? '?test=1' : ''
  if (!app.isPackaged && devUrl) {
    void window.loadURL(new URL(search, devUrl).href)
  } else {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'), { search })
  }
}

function cityFile(): string {
  return join(app.getPath('userData'), 'city.json')
}

function designFile(): string {
  return join(app.getPath('userData'), 'design.json')
}

function newSeed(): number {
  return testSeed ? Number(testSeed) : randomInt(2 ** 31)
}

function setStatus(next: ScanStatus): void {
  status = next
  mainWindow?.webContents.send(channels.status, status)
}

async function volumesToScan(): Promise<Volume[]> {
  if (testRoot) {
    const usedBytes = await usedBytesOf(testRoot)
    return [{ id: 'TEST', root: testRoot, label: 'Тестовий диск', kind: 'fixed', isSystem: false, usedBytes }]
  }
  return (await listVolumes()).filter((volume) => volume.kind === 'fixed')
}

function knownFolders(): KnownFolders {
  return testRoot ? knownFoldersIn(testRoot) : findKnownFolders((name) => app.getPath(name), process.env)
}

/** Resolves with the city, or rejects if the background thread died before finishing. */
function scanInBackground(input: WorkerInput): Promise<{ city: City; design: CityDesign }> {
  return new Promise((resolve, reject) => {
    const thread = createWorker({ workerData: input })
    worker = thread
    thread.on('message', (message: WorkerMessage) => {
      if (message.type === 'city') resolve(message)
      else setStatus({ state: 'scanning', progress: message.progress })
    })
    thread.on('error', reject)
    thread.on('exit', () => {
      // A rebuild may have started the next one already.
      if (worker === thread) worker = null
      reject(new Error('The scan stopped before it finished'))
    })
  })
}

async function refreshCity(plan: CityPlan): Promise<void> {
  let volumes: Volume[] = []
  try {
    volumes = await volumesToScan()
    const built = await scanInBackground({ volumes, known: knownFolders(), plan })
    const { city } = built
    // Nothing was found: the saved city is better than an empty one.
    if (city.buildings.length === 0) {
      setStatus({ state: 'failed', reason: 'noDrives' })
      return
    }
    snapshot = { version: 4, scannedAtMs: Date.now(), city }
    design = built.design
  } catch (error) {
    console.error('Scan failed:', error)
    setStatus({ state: 'failed', reason: volumes.length > 0 ? 'crashed' : 'noDrives' })
    return
  }
  try {
    // The design first: a city can be built from it again, but not the other way round.
    await saveDesign(designFile(), design)
    await saveCity(cityFile(), snapshot)
  } catch (error) {
    // The new city can still be shown; the next launch will scan again.
    console.error('Could not save the city:', error)
  }
  mainWindow?.webContents.send(channels.snapshot, snapshot)
  setStatus({ state: 'done' })
}

async function rebuildCity(): Promise<void> {
  if (status.state === 'scanning') return
  setStatus({ state: 'scanning', progress: null })
  // There is no city to rebuild: the user tries again after a failure, and a saved design keeps its places.
  if (!snapshot && design) return refreshCity({ design })
  const { style } = design?.land.site ?? snapshot?.city.site ?? {}
  await refreshCity({ seed: newSeed(), previousStyle: style })
}

async function start(): Promise<void> {
  Menu.setApplicationMenu(null)
  const loading = Promise.all([loadCity(cityFile()), loadDesign(designFile())])
  ipcMain.handle(channels.state, async (): Promise<CityState> => {
    await loading
    return { snapshot, status }
  })
  ipcMain.handle(channels.rebuild, rebuildCity)
  createWindow()
  ;[snapshot, design] = await loading
  await refreshCity(design ? { design } : { seed: newSeed() })
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    void worker?.terminate()
  })

  void app.whenReady().then(start)
} else {
  app.quit()
}
