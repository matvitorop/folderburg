import { createRandom } from '../core/random'
import { config } from '../shared/config'
import type { ScanProgress, ScanStatus } from '../shared/types'
import { TILE, WALL } from './houses'

export interface LoadingScreen {
  /** Shows the screen, if it is not there yet, with the state of the scan. */
  show(status: ScanStatus): void
  /** Lets the city appear. Resolves when the screen is gone, or at once if it was not there. */
  leave(): Promise<void>
}

const DRIVE_STATES: Record<ScanProgress['volumes'][number]['state'], string> = {
  waiting: 'чекає',
  scanning: 'досліджую…',
  done: '✓'
}

const FAILURES: Record<Extract<ScanStatus, { state: 'failed' }>['reason'], string> = {
  noDrives: 'Не вдалося знайти жодного диска',
  crashed: "Не вдалося дослідити комп'ютер"
}

const nothingYet: ScanProgress = { volumes: [], folders: 0, files: 0, share: 0 }

/** What the user sees on the first start, while there is no city. Plain HTML, so it does not wait for the scene. */
export function createLoadingScreen(onRetry: () => void): LoadingScreen {
  const screen = find('#loading')
  const progressPart = find('#loading-progress')
  const failurePart = find('#loading-failure')
  const failureText = find('#loading-failure p')
  const picture = find('#loading-picture')
  const crane = find<SVGElement>('#loading-crane')
  const bar = find('#loading-bar')
  const filled = find('#loading-bar div')
  const percentText = find('#loading-percent')
  const drives = find('#loading-drives')
  const counter = find('#loading-counter')
  const announcement = find('#loading-announcement')

  const houses = createHouses()
  picture.prepend(...houses.map(({ place }) => place))
  find('#loading-retry').addEventListener('click', onRetry)
  let announcedAt = -Infinity

  function showProgress({ volumes, folders, files, share }: ScanProgress): void {
    // 0.29 * 100 is slightly less than 29.
    const percent = Math.floor(share * 100 + 1e-6)
    bar.setAttribute('aria-valuenow', String(percent))
    filled.style.width = `${percent}%`
    percentText.textContent = `${percent}\u00a0%`

    const risen = Math.min(houses.length, Math.floor(percent / config.loading.percentPerHouse))
    houses.forEach(({ house }, index) => house.classList.toggle('risen', index < risen))
    crane.style.left = `${((risen + 0.5) / houses.length) * 100}%`
    crane.style.display = risen < houses.length ? '' : 'none'

    drives.replaceChildren(...volumes.map(driveLine))
    counter.textContent = `${folders.toLocaleString('uk-UA')} папок · ${files.toLocaleString('uk-UA')} файлів`
    if (folders > 0) announce(counter.textContent)
  }

  function announce(text: string): void {
    const now = performance.now()
    if (now - announcedAt < config.loading.announceEveryMs) return
    announcedAt = now
    announcement.textContent = text
  }

  return {
    show(status) {
      const isScanning = status.state === 'scanning'
      if (status.state === 'failed') failureText.textContent = FAILURES[status.reason]
      screen.hidden = false
      progressPart.hidden = !isScanning
      failurePart.hidden = isScanning
      if (isScanning) showProgress(status.progress ?? nothingYet)
    },
    async leave() {
      if (screen.hidden) return
      announcement.textContent = ''
      // The city is already behind the screen and may be used.
      screen.style.pointerEvents = 'none'
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await screen.animate({ opacity: [1, 0] }, { duration: config.loading.fadeMs, easing: 'ease-in-out' }).finished
      }
      screen.hidden = true
    }
  }
}

/** Houses in the colors of the city; the row is the same every time. */
function createHouses(): { place: HTMLElement; house: HTMLElement }[] {
  const random = createRandom(1)
  const pick = (colors: readonly string[]): string => colors[Math.floor(random() * colors.length)]!
  return Array.from({ length: config.loading.houses }, () => {
    const place = document.createElement('div')
    place.className = 'place'
    const house = document.createElement('div')
    house.className = 'house'
    house.style.height = `${Math.round(30 + random() * 45)}%`
    house.style.setProperty('--wall', pick(WALL))
    house.style.setProperty('--roof', pick(TILE))
    place.append(house)
    return { place, house }
  })
}

function driveLine({ label, state }: ScanProgress['volumes'][number]): HTMLElement {
  const line = document.createElement('li')
  const stateText = document.createElement('span')
  stateText.textContent = DRIVE_STATES[state]
  if (state === 'done') {
    stateText.setAttribute('role', 'img')
    stateText.setAttribute('aria-label', 'готово')
  }
  line.append(`${label} `, stateText)
  return line
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`index.html has no ${selector}`)
  return element
}
