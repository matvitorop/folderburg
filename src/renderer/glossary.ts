import { terms, type Term } from '../shared/terms'
import { termColors } from './cityScene'

/** Fills the panel from index.html and connects its buttons. */
export function createGlossary(onToggle: () => void): void {
  const button = find('#glossary-button')
  const panel = find('#glossary')
  const closeButton = find('#glossary-close')
  find('#glossary-terms').append(...terms.flatMap(entryOf))

  function setOpen(open: boolean): void {
    // A hidden element loses the focus, and the keyboard would start from the top again.
    if (!open && panel.contains(document.activeElement)) button.focus()
    panel.hidden = !open
    button.setAttribute('aria-expanded', String(open))
    onToggle()
  }

  button.addEventListener('click', () => setOpen(panel.hidden !== false))
  closeButton.addEventListener('click', () => setOpen(false))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) setOpen(false)
  })
}

function entryOf(term: Term): HTMLElement[] {
  const sample = document.createElement('span')
  sample.className = 'sample'
  sample.append(
    ...termColors[term.id].map((color) => {
      const stripe = document.createElement('span')
      stripe.style.background = color
      return stripe
    })
  )
  const heading = document.createElement('dt')
  heading.append(sample, ...termLabel(term))
  const description = document.createElement('dd')
  description.textContent = term.description
  return [heading, description]
}

/** The city name, then what it really is in a lighter color. */
export function termLabel({ name, real }: Term): (string | HTMLElement)[] {
  const realName = document.createElement('span')
  realName.className = 'real'
  realName.textContent = ` · ${real}`
  return [name, realName]
}

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`index.html has no ${selector}`)
  return element
}
