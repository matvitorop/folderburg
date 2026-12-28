import { expect, test } from 'vitest'
import type { Place } from '../src/renderer/cityScene'
import { config } from '../src/shared/config'
import { termFor, termGroups, terms } from '../src/shared/terms'
import type { BuildingKind, PlaceInfo, SpecialId } from '../src/shared/types'

const plain = { special: null, windows: 1, projects: 0 }
const specials = Object.keys(config.specials) as SpecialId[]
const lot = { x: 0, z: 0, width: 5, depth: 5, turn: 0 }

function infoOf(denied: boolean): PlaceInfo {
  return { name: 'made up', path: 'X:\\made up', size: 1, fileCount: 1, createdMs: 0, modifiedMs: 0, denied }
}

function building(kind: BuildingKind, denied = false, special: SpecialId | null = null): Place {
  const look = { ...plain, special }
  return { type: 'building', building: { id: 'b', kind, lot, front: 0, height: 3, info: infoOf(denied), ...look } }
}

function district(level: number): Place {
  return { type: 'district', district: { id: 'd', level, outline: [], info: infoOf(false) } }
}

test('lists the parts of the city from the largest place to the smallest, each once', () => {
  expect(termGroups[0]!.terms.map(({ id }) => id)).toEqual([
    'city',
    'okruh',
    'district',
    'quarter',
    'building',
    'skyscraper',
    'dormitory',
    'suburb',
    'locked'
  ])
})

test.each([
  ['folder', 'building'],
  ['tower', 'skyscraper'],
  ['loose', 'dormitory'],
  ['merged', 'suburb'],
  // In a real city it always has a special place.
  ['landmark', 'building']
] as const)('a %s building is called %s', (kind, id) => {
  expect(termFor(building(kind)).id).toBe(id)
})

test.each([
  [0, 'okruh'],
  [1, 'district'],
  [2, 'quarter'],
  [7, 'quarter']
] as const)('a district of level %i is called %s', (level, id) => {
  expect(termFor(district(level)).id).toBe(id)
})

test('a folder without access is a locked building', () => {
  expect(termFor(building('folder', true)).id).toBe('locked')
})

test('has 27 terms, and no two share a name or a description', () => {
  expect(terms).toHaveLength(27)
  for (const key of ['id', 'name', 'real', 'description'] as const) {
    expect(new Set(terms.map((term) => term[key])).size, key).toBe(27)
  }
})

test('the glossary has the parts of the city, then all special places', () => {
  expect(termGroups.map(({ name }) => name)).toEqual(['Частини міста', 'Особливі місця'])
  expect(termGroups.flatMap((group) => group.terms)).toEqual(terms)
  expect(termGroups[1]!.terms.map(({ id }) => id).sort()).toEqual([...specials].sort())
})

test.each(specials)('a special place of the kind %s has its own name, whatever stands there', (special) => {
  for (const kind of ['folder', 'landmark', 'loose'] as const) {
    expect(termFor(building(kind, false, special)).id).toBe(special)
  }
})
