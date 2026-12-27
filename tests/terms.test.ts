import { expect, test } from 'vitest'
import type { Place } from '../src/renderer/cityScene'
import { termFor, terms } from '../src/shared/terms'
import type { BuildingKind, PlaceInfo } from '../src/shared/types'

const plain = { special: null, windows: 1, projects: 0 }
const lot = { x: 0, z: 0, width: 5, depth: 5, turn: 0 }

function infoOf(denied: boolean): PlaceInfo {
  return { name: 'made up', path: 'X:\\made up', size: 1, fileCount: 1, createdMs: 0, modifiedMs: 0, denied }
}

function building(kind: BuildingKind, denied = false): Place {
  return { type: 'building', building: { id: 'b', kind, lot, front: 0, height: 3, info: infoOf(denied), ...plain } }
}

function district(level: number): Place {
  return { type: 'district', district: { id: 'd', level, outline: [], info: infoOf(false) } }
}

test('lists the terms from the largest place to the smallest, each once', () => {
  expect(terms.map(({ id }) => id)).toEqual([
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
  // Until it is named after its special place.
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
