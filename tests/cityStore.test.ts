import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { loadCity, saveCity } from '../src/main/cityStore'
import type { CitySnapshot } from '../src/shared/types'

const snapshot: CitySnapshot = {
  version: 2,
  scannedAtMs: 1234,
  city: { width: 10, depth: 8, districts: [], buildings: [] }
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
  for (const content of ['{"version":2,"ci', '', 'null', '{"version":2}']) {
    writeFileSync(file, content)
    expect(await loadCity(file), content).toBeNull()
  }
})

test('ignores a snapshot of the old layout', async () => {
  const old = { version: 1, scannedAtMs: 1234, city: { side: 10, districts: [], buildings: [] } }
  writeFileSync(file, JSON.stringify(old))

  expect(await loadCity(file)).toBeNull()
})

test('another version gives null', async () => {
  writeFileSync(file, JSON.stringify({ ...snapshot, version: 0 }))

  expect(await loadCity(file)).toBeNull()
})
