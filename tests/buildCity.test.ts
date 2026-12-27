import { expect, test } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { contains, cornersOf, polygonsOverlap } from '../src/core/geometry'
import { riverSide } from '../src/core/site'
import { config } from '../src/shared/config'
import type { City, CityDesign, ScannedVolume } from '../src/shared/types'
import { makeDisk, makeSystemDisk } from './helpers/fakeDisk'
import { overlappingLots } from './helpers/lotChecks'

const twoDisks = (): ScannedVolume[] => [makeDisk('AAAA1111', 'C', 1500), makeDisk('BBBB2222', 'D', 1500)]

const build = (scanned: ScannedVolume[], seed = 1): { city: City; design: CityDesign } =>
  buildCity(scanned, config, { seed })

const volumeIdOf = (place: { id: string }): string | undefined => place.id.split('|')[0]

test('buildings do not overlap and stay in their districts', () => {
  const { city, design } = build(twoDisks())
  const kinds = new Map(design.land.blocks.map(({ id, kind }) => [id, kind]))
  const outside: string[] = []
  let inSuburbs = 0
  for (const building of city.buildings) {
    const { blockId } = design.lots[building.id]!
    // Buildings that found no place in the city stand around it.
    if (blockId === null || kinds.get(blockId) === 'suburb') {
      inSuburbs += 1
      continue
    }
    const home = city.districts.find((d) => d.level === 0 && volumeIdOf(d) === volumeIdOf(building))
    if (!home || !cornersOf(building.lot).every((p) => contains(home.outline, p))) outside.push(building.id)
  }

  expect(city.buildings.length).toBeGreaterThan(1000)
  expect(overlappingLots(Object.fromEntries(city.buildings.map(({ id, lot }) => [id, lot])))).toEqual([])
  expect(outside).toEqual([])
  expect(inSuburbs).toBeLessThan(city.buildings.length * 0.05)
})

test('the bounds cover the whole city and nothing more', () => {
  const { bounds, districts, buildings } = build(twoDisks()).city
  const points = [...districts.flatMap(({ outline }) => outline), ...buildings.flatMap(({ lot }) => cornersOf(lot))]

  expect(bounds).toEqual({
    minX: Math.min(...points.map(({ x }) => x)),
    maxX: Math.max(...points.map(({ x }) => x)),
    minZ: Math.min(...points.map(({ z }) => z)),
    maxZ: Math.max(...points.map(({ z }) => z))
  })
})

test('no building disappears', () => {
  const scanned = makeDisk('AAAA1111', 'C', 3000)
  const { districts, buildings } = build([scanned]).city

  expect(Math.max(...districts.map((d) => d.level))).toBeGreaterThan(9)
  expect(buildings.length).toBeGreaterThan(2000)
  expect(buildings.reduce((sum, { info }) => sum + info.size, 0)).toBe(scanned.tree.size)
})

test('keeps the city dense', () => {
  // Every level adds streets, so the density is checked on a tree without artificially long chains.
  const styles = new Set<string>()
  for (const seed of [1, 2, 7]) {
    const { site, bounds, buildings } = build([makeDisk('AAAA1111', 'C', 3000, 0)], seed).city
    styles.add(site.style)

    expect(buildings.length).toBeGreaterThan(2000)
    // A port is much wider than deep, so the side of a square with the same area is compared.
    const side = Math.sqrt((bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ))
    expect(side, site.style).toBeLessThanOrEqual(1700)
  }
  expect(styles.size).toBe(3)
})

test('keeps footprints in range', () => {
  const { buildings } = build([makeDisk('AAAA1111', 'C', 3000)]).city
  // Buildings are not square, so the side of a square with the same area is compared.
  const sides = buildings.map(({ lot }) => Math.sqrt(lot.width * lot.depth))

  expect(Math.min(...sides)).toBeGreaterThanOrEqual(3 - 1e-9)
  expect(Math.max(...sides)).toBeLessThanOrEqual(14 + 1e-9)
})

test('districts of the same level do not overlap', () => {
  const { districts } = build(twoDisks()).city
  const pairs = districts.flatMap((a, index) =>
    districts
      .slice(index + 1)
      .filter((b) => a.level === b.level && polygonsOverlap(a.outline, b.outline))
      .map((b) => `${a.id} and ${b.id}`)
  )

  expect(pairs).toEqual([])
})

test('has as many disks as were given', () => {
  const disks = build(twoDisks()).city.districts.filter((d) => d.level === 0)

  expect(disks.map((d) => d.info.name)).toEqual(['Диск C:', 'Диск D:'])
})

test('the river divides the system from the files of the user', () => {
  const { city } = build([makeSystemDisk('AAAA1111', 600), makeDisk('BBBB2222', 'D', 300)])
  const sidesOf = (prefix: string): number[] => [
    ...new Set(city.buildings.filter(({ id }) => id.startsWith(prefix)).map(({ lot }) => riverSide(city.site, lot)))
  ]
  const system = sidesOf('AAAA1111|system|')

  expect(system).toHaveLength(1)
  expect(sidesOf('AAAA1111|user|')).toEqual([-system[0]!])
  expect(sidesOf('BBBB2222|')).toEqual([-system[0]!])
})

test('unused suburbs are not shown', () => {
  const { city, design } = build(twoDisks())
  const used = new Set(Object.values(design.lots).map(({ blockId }) => blockId))
  const expected = design.land.blocks.filter(({ id, kind }) => kind !== 'suburb' || used.has(id))

  expect(expected.length).toBeLessThan(design.land.blocks.length)
  expect(city.blocks).toEqual(expected.map(({ kind, outline }) => ({ kind, outline })))
})

test('a rebuild changes the style', () => {
  const { style } = build(twoDisks(), 5).city.site
  for (const seed of [1, 2, 3, 4, 5]) {
    expect(buildCity([makeDisk('AAAA1111', 'C', 20)], config, { seed, previousStyle: style }).city.site.style).not.toBe(style)
  }
})

test('an empty computer gives an empty city', () => {
  for (const scanned of [[], [makeDisk('AAAA1111', 'C', 0)]]) {
    const { city, design } = build(scanned)
    expect(city).toMatchObject({ districts: [], buildings: [], blocks: [] })
    expect(design.lots).toEqual({})
    // Infinity would not survive saving.
    expect(Object.values(city.bounds).every(Number.isFinite)).toBe(true)
  }
})

test('gives the same city every time', () => {
  expect(JSON.stringify(build(twoDisks()))).toBe(JSON.stringify(build(twoDisks())))
  // About 2 s alone, but over 5 s next to the e2e tests.
}, 30_000)
