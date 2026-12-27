import type { Place } from './cityScene'
import { formatBytes, formatDate } from './format'

export interface InfoPanel {
  /** x and y are the cursor position in the window. */
  show(place: Place, x: number, y: number): void
  hide(): void
}

/** Distance from the cursor, and the smallest distance to the window edge. */
const CURSOR_GAP = 16
const EDGE_GAP = 8

export function createInfoPanel(root: HTMLElement): InfoPanel {
  const panel = document.createElement('div')
  panel.id = 'info'
  panel.hidden = true
  root.append(panel)
  let shown: Place | null = null

  return {
    show(place, x, y) {
      if (place !== shown) panel.replaceChildren(...contentOf(place))
      shown = place
      panel.hidden = false
      // The size is known only after the panel becomes visible.
      panel.style.left = `${positionFor(x, panel.offsetWidth, root.clientWidth)}px`
      panel.style.top = `${positionFor(y, panel.offsetHeight, root.clientHeight)}px`
    },
    hide() {
      panel.hidden = true
    }
  }
}

/** After the cursor if it fits there, otherwise before it, but never outside the window. */
function positionFor(cursor: number, size: number, available: number): number {
  const after = cursor + CURSOR_GAP
  const start = after + size + EDGE_GAP <= available ? after : cursor - CURSOR_GAP - size
  return Math.max(EDGE_GAP, Math.min(start, available - size - EDGE_GAP))
}

function contentOf(place: Place): HTMLElement[] {
  const { info } = place.type === 'building' ? place.building : place.district
  const now = Date.now()
  const rows: [string, string][] = [
    ['Тип', typeOf(place)],
    ['Шлях', info.path],
    ['Розмір', formatBytes(info.size)],
    ['Файлів', info.fileCount.toLocaleString('uk-UA')],
    ['Створено', formatDate(info.createdMs, now)],
    ['Змінено', formatDate(info.modifiedMs, now)]
  ]

  const list = document.createElement('dl')
  for (const [label, value] of rows) list.append(textElement('dt', label), textElement('dd', value))
  const content = [textElement('h2', info.name), list]
  if (info.denied) content.push(textElement('p', 'Немає доступу'))
  return content
}

function typeOf(place: Place): string {
  if (place.type === 'district') {
    const { level } = place.district
    return level === 0 ? 'Диск' : level === 1 ? 'Район' : 'Квартал'
  }
  switch (place.building.kind) {
    case 'folder':
      return 'Будинок'
    case 'tower':
      return 'Вежа: один великий файл'
    case 'loose':
    case 'merged':
      return 'Спільний будинок'
  }
}

/** Folder names may contain markup, so they are only ever set as text. */
function textElement(tag: 'h2' | 'dt' | 'dd' | 'p', text: string): HTMLElement {
  const element = document.createElement(tag)
  element.textContent = text
  return element
}
