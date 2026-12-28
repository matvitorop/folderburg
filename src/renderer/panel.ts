export interface PanelIds {
  button: string
  panel: string
  closeButton: string
}

/** Closes the panel that is open now. All panels share one corner of the window. */
let closeOpenPanel: (() => void) | null = null

/** Connects a panel from index.html with its buttons and with Escape. */
export function connectPanel(ids: PanelIds, onToggle: () => void): void {
  const button = find(ids.button)
  const panel = find(ids.panel)

  function close(): void {
    // A hidden element loses the focus, and the keyboard would start from the top again.
    if (panel.contains(document.activeElement)) button.focus()
    show(false)
    closeOpenPanel = null
  }

  function open(): void {
    closeOpenPanel?.()
    show(true)
    closeOpenPanel = close
  }

  function show(visible: boolean): void {
    panel.hidden = !visible
    button.setAttribute('aria-expanded', String(visible))
    onToggle()
  }

  button.addEventListener('click', () => (panel.hidden ? open() : close()))
  find(ids.closeButton).addEventListener('click', close)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) close()
  })
}

export function find<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`index.html has no ${selector}`)
  return element
}
