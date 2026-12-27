import { readFile, rename, writeFile } from 'node:fs/promises'
import type { CitySnapshot } from '../shared/types'

/** Returns null if there is no usable saved city: the app then simply scans again. */
export async function loadCity(file: string): Promise<CitySnapshot | null> {
  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Partial<CitySnapshot> | null
    return saved?.version === 3 && saved.city ? (saved as CitySnapshot) : null
  } catch {
    return null
  }
}

export function saveCity(file: string, snapshot: CitySnapshot): Promise<void> {
  return saveJson(file, snapshot)
}

/** Writes next to the old file and renames, so an interrupted save cannot damage it. */
export async function saveJson(file: string, data: unknown): Promise<void> {
  const temporary = `${file}.tmp`
  await writeFile(temporary, JSON.stringify(data))
  await rename(temporary, file)
}
