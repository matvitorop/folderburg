import type { CitySnapshot, ScanStatus } from '../shared/types'
import { createCityScene } from './cityScene'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')
const statusLine = document.querySelector<HTMLElement>('#status')
if (!canvas || !statusLine) throw new Error('index.html has no #scene or #status')

const scene = createCityScene(canvas)
if (new URLSearchParams(location.search).has('test')) window.cityScene = scene

let hasCity = false
let status: ScanStatus | null = null

function statusText(): string {
  switch (status?.state) {
    case 'scanning': {
      if (hasCity) return 'Оновлюю місто…'
      if (!status.progress) return 'Досліджую диски…'
      const { volumeLabel, folders } = status.progress
      return `Досліджую ${volumeLabel}: ${folders.toLocaleString('uk-UA')} папок`
    }
    case 'done':
      return hasCity ? '' : 'Не вдалося знайти жодного диска'
    case 'failed':
      return hasCity ? 'Не вдалося оновити. Показую попереднє місто' : 'Не вдалося знайти жодного диска'
    default:
      return ''
  }
}

function showStatus(next: ScanStatus | null): void {
  status = next
  statusLine!.textContent = statusText()
}

function showCity({ city }: CitySnapshot): void {
  if (city.buildings.length === 0) return
  scene.setCity(city)
  hasCity = true
  document.body.dataset.city = 'ready'
  showStatus(status)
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
showStatus(status ?? initial.status)
