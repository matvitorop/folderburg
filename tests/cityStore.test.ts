import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { loadCity, saveCity } from '../src/main/cityStore'
import type { CitySnapshot } from '../src/shared/types'

const snapshot: CitySnapshot = {
  version: 4,
  scannedAtMs: 1234,
  city: {
    site: { seed: 1, style: 'old', river: [], riverHalfWidth: 15, center: { x: 0, z: 0 }, plazaRadius: 15 },
    bounds: { minX: 0, maxX: 10, minZ: 0, maxZ: 8 },
    districts: [],
    buildings: [],
    blocks: []
  }
}

let folder: string
let file: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'disk-city-'))
  file = join(folder, 'city.json')
})

afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

test('saves and loads', async () => {
  await saveCity(file, { ...snapshot, scannedAtMs: 1 })
  await saveCity(file, snapshot)

  expect(await loadCity(file)).toEqual(snapshot)
  expect(readdirSync(folder)).toEqual(['city.json'])
})

test('no file gives null', async () => {
  expect(await loadCity(file)).toBeNull()
})

test('a damaged file gives null', async () => {
  for (const content of ['{"version":4,"ci', '', 'null', '{"version":4}']) {
    writeFileSync(file, content)
    expect(await loadCity(file), content).toBeNull()
  }
})

test('ignores a snapshot of the old layout', async () => {
  const cities = { 1: { side: 10 }, 2: { width: 10, depth: 8 }, 3: snapshot.city }
  for (const [version, size] of Object.entries(cities)) {
    const old = { version: Number(version), scannedAtMs: 1234, city: { ...size, districts: [], buildings: [] } }
    writeFileSync(file, JSON.stringify(old))
    expect(await loadCity(file), version).toBeNull()
  }
})

test('another version gives null', async () => {
  writeFileSync(file, JSON.stringify({ ...snapshot, version: 0 }))

  expect(await loadCity(file)).toBeNull()
})
