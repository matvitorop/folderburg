import { connectPanel, find } from './panel'

export interface ViewSettings {
  shadows: boolean
}

const STORAGE_KEY = 'view'
const DEFAULTS: ViewSettings = { shadows: true }

/** Connects the panel from index.html. `onChange` also gets the saved choice at once. */
export function createViewSettings(onChange: (settings: ViewSettings) => void, onToggle: () => void): void {
  const settings = load()
  const shadows = find<HTMLInputElement>('#shadows-switch')
  shadows.checked = settings.shadows
  shadows.addEventListener('change', () => {
    settings.shadows = shadows.checked
    save(settings)
    onChange(settings)
  })
  connectPanel({ button: '#view-button', panel: '#view', closeButton: '#view-close' }, onToggle)
  onChange(settings)
}

function load(): ViewSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<ViewSettings> | null
    return { shadows: typeof saved?.shadows === 'boolean' ? saved.shadows : DEFAULTS.shadows }
  } catch {
    // Damaged or not available: the choice is not worth an error.
    return { ...DEFAULTS }
  }
}

function save(settings: ViewSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // The choice still works until the app closes.
  }
}
