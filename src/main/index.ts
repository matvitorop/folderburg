import { join } from 'node:path'
import type { Worker } from 'node:worker_threads'
import { app, BrowserWindow, ipcMain, Menu } from 'electron'
import { channels, type CityState } from '../shared/api'
import type { City, CitySnapshot, ScanStatus, Volume } from '../shared/types'
import { loadCity, saveCity } from './cityStore'
import type { WorkerMessage } from './scan/worker'
import createWorker from './scan/worker?nodeWorker'
import { listVolumes } from './volumes'

// Only for tests: a made-up disk and a temporary folder instead of userData.
const testRoot = process.env.DISK_CITY_ROOT
const testData = process.env.DISK_CITY_DATA
// Before the single instance lock: the lock belongs to the userData folder.
if (testData) app.setPath('userData', testData)

let mainWindow: BrowserWindow | null = null
let worker: Worker | null = null
let snapshot: CitySnapshot | null = null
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

function setStatus(next: ScanStatus): void {
  status = next
  mainWindow?.webContents.send(channels.status, status)
}

async function volumesToScan(): Promise<Volume[]> {
  if (testRoot) return [{ id: 'TEST', root: testRoot, label: 'Тестовий диск', kind: 'fixed', isSystem: false }]
  return (await listVolumes()).filter((volume) => volume.kind === 'fixed')
}

/** Resolves with the city, or rejects if the background thread died before finishing. */
function scanInBackground(volumes: Volume[]): Promise<City> {
  return new Promise((resolve, reject) => {
    const thread = createWorker({ workerData: volumes })
    worker = thread
    thread.on('message', (message: WorkerMessage) => {
      if (message.type === 'city') resolve(message.city)
      else setStatus({ state: 'scanning', progress: message.progress })
    })
    thread.on('error', reject)
    thread.on('exit', () => {
      worker = null
      reject(new Error('The scan stopped before it finished'))
    })
  })
}

async function refreshCity(): Promise<void> {
  try {
    const city = await scanInBackground(await volumesToScan())
    // Nothing was found: the saved city is better than an empty one.
    if (city.buildings.length === 0) {
      setStatus({ state: 'failed' })
      return
    }
    snapshot = { version: 2, scannedAtMs: Date.now(), city }
  } catch (error) {
    console.error('Scan failed:', error)
    setStatus({ state: 'failed' })
    return
  }
  try {
    await saveCity(cityFile(), snapshot)
  } catch (error) {
    // The new city can still be shown; the next launch will scan again.
    console.error('Could not save the city:', error)
  }
  mainWindow?.webContents.send(channels.snapshot, snapshot)
  setStatus({ state: 'done' })
}

async function start(): Promise<void> {
  Menu.setApplicationMenu(null)
  const loading = loadCity(cityFile())
  ipcMain.handle(channels.state, async (): Promise<CityState> => {
    await loading
    return { snapshot, status }
  })
  createWindow()
  snapshot = await loading
  await refreshCity()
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
