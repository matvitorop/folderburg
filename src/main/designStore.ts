import { readFile } from 'node:fs/promises'
import type { CityDesign } from '../shared/types'
import { saveJson } from './cityStore'

/** Returns null if there is no usable saved design: the city then gets a new one. */
export async function loadDesign(file: string): Promise<CityDesign | null> {
  try {
    const saved: unknown = JSON.parse(await readFile(file, 'utf8'))
    return isDesign(saved) ? saved : null
  } catch {
    return null
  }
}

export function saveDesign(file: string, design: CityDesign): Promise<void> {
  return saveJson(file, design)
}

/** Checks the main parts: without any of them every scan would fail. */
function isDesign(value: unknown): value is CityDesign {
  if (!isObject(value) || value.version !== 1 || !isObject(value.lots) || !isObject(value.land)) return false
  const { site, districts, blocks, seats } = value.land
  return (
    isObject(site) && Array.isArray(site.river) && Array.isArray(districts) && Array.isArray(blocks) && isObject(seats)
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
