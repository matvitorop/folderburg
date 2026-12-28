import { termGroups, type Term, type TermGroup } from '../shared/terms'
import { termColors } from './cityScene'
import { connectPanel, find } from './panel'

/** Fills the panel from index.html and connects its buttons. */
export function createGlossary(onToggle: () => void): void {
  find('#glossary-terms').append(...termGroups.flatMap(groupOf))
  connectPanel({ button: '#glossary-button', panel: '#glossary', closeButton: '#glossary-close' }, onToggle)
}

function groupOf({ name, terms }: TermGroup): HTMLElement[] {
  const heading = document.createElement('h3')
  heading.textContent = name
  const list = document.createElement('dl')
  list.append(...terms.flatMap(entryOf))
  return [heading, list]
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
