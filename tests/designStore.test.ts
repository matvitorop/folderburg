import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { loadDesign, saveDesign } from '../src/main/designStore'
import { config } from '../src/shared/config'
import { makeDisk } from './helpers/fakeDisk'

const { design } = buildCity([makeDisk('D1', 'D', 40)], config, { seed: 7 })

let folder: string
let file: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'disk-city-'))
  file = join(folder, 'design.json')
})

afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

test('saves and loads', async () => {
  await saveDesign(file, { ...design, lots: {} })
  await saveDesign(file, design)

  expect(await loadDesign(file)).toEqual(design)
  expect(readdirSync(folder)).toEqual(['design.json'])
})

test('no file gives null', async () => {
  expect(await loadDesign(file)).toBeNull()
})

test('a damaged file gives null', async () => {
  const { land, lots } = design
  const damaged = [
    '{"version":1,"la',
    '',
    'null',
    '{"version":1}',
    JSON.stringify({ version: 1, land }),
    JSON.stringify({ version: 1, land: {}, lots }),
    JSON.stringify({ version: 1, land: { ...land, site: null }, lots }),
    JSON.stringify({ version: 1, land: { ...land, blocks: null }, lots }),
    JSON.stringify({ version: 1, land: { ...land, seats: null }, lots })
  ]
  for (const content of damaged) {
    writeFileSync(file, content)
    expect(await loadDesign(file), content.slice(0, 80)).toBeNull()
  }
})

test('another version gives null', async () => {
  writeFileSync(file, JSON.stringify({ ...design, version: 2 }))

  expect(await loadDesign(file)).toBeNull()
})
