import { readFile, rename, writeFile } from 'node:fs/promises'
import type { CitySnapshot } from '../shared/types'

/** Returns null if there is no usable saved city: the app then simply scans again. */
export async function loadCity(file: string): Promise<CitySnapshot | null> {
  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Partial<CitySnapshot> | null
    return saved?.version === 1 && saved.city ? (saved as CitySnapshot) : null
  } catch {
    return null
  }
}

/** Writes next to the old file and renames, so an interrupted save cannot damage it. */
export async function saveCity(file: string, snapshot: CitySnapshot): Promise<void> {
  const temporary = `${file}.tmp`
  await writeFile(temporary, JSON.stringify(snapshot))
  await rename(temporary, file)
}
