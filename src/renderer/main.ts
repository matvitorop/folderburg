import type { CitySnapshot, ScanStatus } from '../shared/types'
import { createCityScene } from './cityScene'
import { createGlossary } from './glossary'
import { createInfoPanel } from './infoPanel'
import { createLoadingScreen } from './loadingScreen'
import { createViewSettings } from './viewSettings'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')
const statusLine = document.querySelector<HTMLElement>('#status')
const rebuildButton = document.querySelector<HTMLButtonElement>('#rebuild-button')
const rebuildDialog = document.querySelector<HTMLDialogElement>('#rebuild-dialog')
if (!canvas || !statusLine) throw new Error('index.html has no #scene or #status')
if (!rebuildButton || !rebuildDialog) throw new Error('index.html has no #rebuild-button or #rebuild-dialog')

const scene = createCityScene(canvas, requestLook)
if (new URLSearchParams(location.search).has('test')) window.cityScene = scene

const infoPanel = createInfoPanel(document.body)
/** Null while the cursor is outside the window or drags the camera. */
let cursor: { x: number; y: number } | null = null
let lookFrame = 0

function lookUnderCursor(): void {
  lookFrame = 0
  // A panel may have opened from the keyboard over a cursor that stands still.
  const overCity = cursor && document.elementFromPoint(cursor.x, cursor.y) === canvas
  const place = cursor && overCity ? scene.pick(cursor.x, cursor.y) : null
  scene.highlight(place)
  if (cursor && place) infoPanel.show(place, cursor.x, cursor.y)
  else infoPanel.hide()
}

/** The search goes through every place, so it runs at most once per frame. */
function requestLook(): void {
  if (lookFrame === 0) lookFrame = requestAnimationFrame(lookUnderCursor)
}

function followCursor(event: PointerEvent): void {
  // A pressed button means that the camera is being dragged.
  cursor = event.buttons === 0 ? { x: event.clientX, y: event.clientY } : null
  requestLook()
}

function forgetCursor(): void {
  cursor = null
  requestLook()
}

canvas.addEventListener('pointermove', followCursor)
canvas.addEventListener('pointerdown', followCursor)
canvas.addEventListener('pointerup', followCursor)
canvas.addEventListener('pointerleave', forgetCursor)
canvas.addEventListener('pointercancel', forgetCursor)
// Zooming moves the city under a cursor that stands still.
canvas.addEventListener('wheel', requestLook, { passive: true })

createGlossary(requestLook)
createViewSettings(({ shadows }) => scene.setShadows(shadows), requestLook)
document.querySelector('#home-button')?.addEventListener('click', () => scene.goHome())
document.addEventListener('keydown', (event) => {
  if (event.key === 'Home') scene.goHome()
})

rebuildButton.addEventListener('click', () => {
  rebuildDialog.showModal()
  // Opened from the keyboard, the dialog may cover the place under the cursor.
  requestLook()
})
rebuildDialog.addEventListener('close', requestLook)
// The keys of the city and the glossary do not work behind the dialog.
rebuildDialog.addEventListener('keydown', (event) => event.stopPropagation())
document.querySelector('#rebuild-confirm')?.addEventListener('click', () => void window.cityApi.rebuild())

const loadingScreen = createLoadingScreen(() => void window.cityApi.rebuild())
/** False until the main process says whether there is a saved city: then the loading screen must not appear. */
let knowsState = false
let hasCity = false
/** The seed and the style of the city on the screen. */
let shownDesign = ''
let status: ScanStatus | null = null

/** Without a city the loading screen says everything. */
function statusText(): string {
  if (!hasCity) return ''
  if (status?.state === 'scanning') return 'Оновлюю місто…'
  return status?.state === 'failed' ? 'Не вдалося оновити. Показую попереднє місто' : ''
}

function showStatus(next: ScanStatus | null): void {
  status = next
  statusLine!.textContent = statusText()
  rebuildButton!.disabled = !hasCity || status?.state === 'scanning'
  if (knowsState && !hasCity && status) loadingScreen.show(status)
}

function showCity({ city }: CitySnapshot): void {
  if (city.buildings.length === 0) return
  scene.setCity(city)
  const design = `${city.site.seed} ${city.site.style}`
  // The places the user was looking at are gone.
  if (hasCity && design !== shownDesign) scene.goHome()
  shownDesign = design
  // Another place may now be under a cursor that stands still.
  if (cursor) requestLook()
  hasCity = true
  showStatus(status)
  // The buttons that need a city appear together with it.
  void loadingScreen.leave().then(() => {
    document.body.dataset.city = 'ready'
  })
}

// Subscribe before asking for the state, so that nothing is missed in between.
let snapshotArrived = false
window.cityApi.onSnapshot((snapshot) => {
  snapshotArrived = true
  showCity(snapshot)
})
window.cityApi.onStatus(showStatus)

const initial = await window.cityApi.getState()
// Anything that has already arrived by itself is newer than the answer.
if (initial.snapshot && !snapshotArrived) showCity(initial.snapshot)
knowsState = true
showStatus(status ?? initial.status)
