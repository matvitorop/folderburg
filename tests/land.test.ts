import { beforeAll, expect, test, vi } from 'vitest'
import { areaOf, centerOf, contains, polygonsOverlap, type Point, type Polygon } from '../src/core/geometry'
import { createLand } from '../src/core/land'
import { riverDistance, shoreDistance, styleFor } from '../src/core/site'
import { config } from '../src/shared/config'
import type { Bank, CityStyle, Land, LandBlock, Site } from '../src/shared/types'
import { buildingsOf, makeCity, type Counts } from './helpers/fakeCity'

// Thousands of outlines are checked; next to the e2e tests or on CI this can take over 5 seconds.
vi.setConfig({ testTimeout: 30_000 })

const STYLES: CityStyle[] = ['old', 'port', 'avenues']
const SHAPES: Counts[] = [
  [900, [1150, 520, 380]],
  [150, [2850]],
  [2700, [300]],
  [40, [60]],
  [3, [4]],
  [0, [2]],
  [0, [1500, 800]],
  [20, [400, 20]],
  [30, []]
]

const landOf = (seed: number, style: CityStyle, counts: Counts): Land =>
  createLand(makeCity(seed, counts), seed, style, config)

interface TestCity {
  name: string
  seed: number
  counts: Counts
  land: Land
}

/** Every shape in every style, with several seeds. */
let cities: TestCity[] = []

beforeAll(() => {
  cities = STYLES.flatMap((style, s) =>
    SHAPES.flatMap((counts, c) =>
      [1, 2, 3].map((round) => {
        const seed = round * 1000 + s * 100 + c
        const name = `${style} ${JSON.stringify(counts)} seed ${seed}`
        return { name, seed, counts, land: landOf(seed, style, counts) }
      })
    )
  )
  expect(cities).toHaveLength(81)
}, 60_000)

/** 1 or -1: the side of the river. */
function sideOf({ river }: Site, point: Point): number {
  let nearest = Infinity
  let side = 0
  for (let i = 1; i < river.length; i += 1) {
    const [a, b] = [river[i - 1]!, river[i]!]
    const middle = Math.hypot((a.x + b.x) / 2 - point.x, (a.z + b.z) / 2 - point.z)
    if (middle >= nearest) continue
    nearest = middle
    side = Math.sign((b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x))
  }
  return side
}

function distanceToEdge(polygon: Polygon, { x, z }: Point): number {
  return Math.min(
    ...polygon.map((a, index) => {
      const b = polygon[(index + 1) % polygon.length]!
      const [dx, dz] = [b.x - a.x, b.z - a.z]
      const share = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(x - a.x - dx * share, z - a.z - dz * share)
    })
  )
}

const outlinesOf = (land: Land): Polygon[] => [...land.districts, ...land.blocks].map(({ outline }) => outline)
const onBank = (land: Land, bank: Bank): LandBlock[] => land.blocks.filter((block) => block.bank === bank)

test('a child lies inside its parent', () => {
  for (const { name, land } of cities) {
    const outlines = new Map(land.districts.map(({ id, outline }) => [id, outline]))
    const children = [
      ...land.districts.map(({ id, parentId, outline }) => ({ id, parentId, outline })),
      ...land.blocks.map(({ id, districtId, outline }) => ({ id, parentId: districtId, outline }))
    ]
    for (const { id, parentId, outline } of children) {
      if (parentId === null) continue
      const parent = outlines.get(parentId) ?? []
      // Bent sides are drawn with short straight lines, so a shared side may differ a little.
      const isInside = (point: Point): boolean => contains(parent, point) || distanceToEdge(parent, point) < 0.5
      if (!outline.every(isInside)) expect.fail(`${name}: ${id} leaves ${parentId}`)
    }
  }
})

test('blocks do not cover each other', () => {
  for (const { name, land } of cities) {
    const boxes = land.blocks.map(({ id, outline }) => ({
      id,
      outline,
      minX: Math.min(...outline.map(({ x }) => x)),
      maxX: Math.max(...outline.map(({ x }) => x))
    }))
    // Only neighbors along x can overlap; without this there are millions of pairs.
    boxes.sort((a, b) => a.minX - b.minX)
    boxes.forEach((a, index) => {
      for (let i = index + 1; i < boxes.length && boxes[i]!.minX < a.maxX; i += 1) {
        const b = boxes[i]!
        if (polygonsOverlap(a.outline, b.outline)) expect.fail(`${name}: ${a.id} overlaps ${b.id}`)
      }
    })
  }
})

test('the land is dry', () => {
  for (const { name, land } of cities) {
    for (const point of outlinesOf(land).flat()) {
      if (!(riverDistance(land.site, point) > 0)) expect.fail(`${name}: in the river at ${point.x}, ${point.z}`)
      if (!(shoreDistance(land.site, point) > 0)) expect.fail(`${name}: in the sea at ${point.x}, ${point.z}`)
    }
  }
})

test('the plaza is dry', () => {
  for (const { name, land } of cities) {
    const { site } = land
    expect(riverDistance(site, site.center), name).toBeGreaterThan(site.plazaRadius * 0.5)
    expect(shoreDistance(site, site.center), name).toBeGreaterThan(site.plazaRadius * 0.5)
  }
})

test('more folders, more land', () => {
  for (const style of STYLES) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const parts = makeCity(seed, [300, [1200, 500, 150]])
      const land = createLand(parts, seed, style, config)
      const areas = parts
        .filter(({ bank }) => bank === 'user')
        .map(({ plot }) => areaOf(land.districts.find(({ id }) => id === plot.id)?.outline ?? []))
      expect(areas[0], `${style} ${seed}`).toBeGreaterThan(areas[1]!)
      expect(areas[1], `${style} ${seed}`).toBeGreaterThan(areas[2]!)
    }
  }
})

test('the river comes from different sides', () => {
  for (const style of STYLES) {
    const angles: number[] = []
    const sides = new Set<number>()
    for (let seed = 1; seed <= 40; seed += 1) {
      const land = landOf(seed, style, [30, [60]])
      const { river } = land.site
      // The first 1000 units are above the city, where the river is only slightly bent.
      const [from, to] = [river[0]!, river[70]!]
      angles.push((Math.atan2(to.z - from.z, to.x - from.x) * 180) / Math.PI)
      sides.add(sideOf(land.site, centerOf(onBank(land, 'system').find(({ kind }) => kind === 'block')!.outline)))
    }
    const different: number[] = []
    for (const angle of angles.sort((a, b) => a - b)) {
      if (different.length === 0 || angle - different.at(-1)! > 20) different.push(angle)
    }
    expect(different.length, style).toBeGreaterThanOrEqual(4)
    expect([...sides].sort(), style).toEqual([-1, 1])
  }
})

test('the river reaches the sea', () => {
  for (const { name, land } of cities) {
    const { river } = land.site
    expect(shoreDistance(land.site, river.at(-1)!), name).toBeLessThan(0)
    const start = river[0]!
    const nearest = Math.min(...outlinesOf(land).flat().map(({ x, z }) => Math.hypot(x - start.x, z - start.z)))
    expect(nearest, name).toBeGreaterThanOrEqual(500)
  }
})

test('the banks are on different sides of the river', () => {
  for (const { name, land } of cities) {
    const sides = (bank: Bank): number[] => [
      ...new Set(onBank(land, bank).map(({ outline }) => sideOf(land.site, centerOf(outline))))
    ]
    const [system, user] = [sides('system'), sides('user')]
    expect(system.length, name).toBeLessThanOrEqual(1)
    expect(user.length, name).toBeLessThanOrEqual(1)
    if (system.length > 0 && user.length > 0) expect(system, name).not.toEqual(user)
  }
})

test('no system drive', () => {
  for (const style of STYLES) {
    const land = landOf(5, style, [0, [700, 300]])
    const sides = new Set(land.districts.map(({ outline }) => sideOf(land.site, centerOf(outline))))
    expect(land.districts.length).toBeGreaterThan(2)
    expect(sides.size).toBe(1)
    expect(onBank(land, 'system')).toEqual([])
  }
})

test('two folders', () => {
  for (const style of STYLES) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const parts = makeCity(seed, [0, [2]])
      const land = createLand(parts, seed, style, config)
      const blocks = new Map(land.blocks.map((block) => [block.id, block]))
      for (const { id } of parts.flatMap(({ plot }) => buildingsOf(plot))) {
        expect(blocks.get(land.seats[id] ?? '')?.kind, `${style} ${seed}`).toBe('block')
      }
    }
  }
})

test('an empty computer has a river and a sea, but no land', () => {
  const land = createLand([], 1, 'old', config)
  expect(land.districts).toEqual([])
  expect(land.blocks.filter(({ kind }) => kind !== 'suburb')).toEqual([])
  expect(shoreDistance(land.site, land.site.river.at(-1)!)).toBeLessThan(0)
})

test('almost every building has a seat in a block of its own district', () => {
  for (const { name, seed, counts, land } of cities) {
    const blocks = new Map(land.blocks.map((block) => [block.id, block]))
    let buildings = 0
    let seated = 0
    for (const { bank, plot } of makeCity(seed, counts)) {
      const visit = (parent: Extract<typeof plot, { type: 'district' }>): void => {
        for (const child of parent.children) {
          if (child.type === 'district') {
            visit(child)
            continue
          }
          buildings += 1
          const seat = land.seats[child.id]
          if (seat === undefined) continue
          seated += 1
          expect(blocks.get(seat), `${name}: ${child.id}`).toMatchObject({ kind: 'block', bank, districtId: parent.id })
        }
      }
      if (plot.type === 'district') visit(plot)
    }
    expect(Object.keys(land.seats), name).toHaveLength(seated)
    // Pieces that are too small are dropped; their buildings find a place later.
    expect(buildings - seated, name).toBeLessThanOrEqual(1 + buildings * 0.02)
  }
})

test('large districts get a park', () => {
  const land = landOf(3, 'old', [100, [24]])
  const parks = land.blocks.filter(({ kind }) => kind === 'park')
  expect(parks.some(({ districtId }) => districtId === 'FAKE0|system|C:')).toBe(true)
  expect(parks.filter(({ bank }) => bank === 'user')).toEqual([])
})

test('suburbs touch neither the city nor each other', () => {
  for (const { name, seed, counts, land } of cities) {
    const suburbs = land.blocks.filter(({ kind }) => kind === 'suburb')
    const city = land.districts.filter(({ level }) => level === 0).map(({ outline }) => outline)
    expect(suburbs.length, name).toBeGreaterThan(0)
    // A tiny bank between the river and the sea may have no dry land for them.
    for (const bank of ['system', 'user'] as const) {
      const buildings = makeCity(seed, counts).filter((part) => part.bank === bank).flatMap(({ plot }) => buildingsOf(plot))
      if (buildings.length < 100) continue
      expect(suburbs.filter((block) => block.bank === bank).length, `${name}: ${bank}`).toBeGreaterThanOrEqual(10)
    }
    suburbs.forEach(({ id, districtId, outline }, index) => {
      expect(districtId).toBeNull()
      const others = [...city, ...suburbs.slice(index + 1).map((other) => other.outline)]
      if (others.some((other) => polygonsOverlap(outline, other))) expect.fail(`${name}: ${id} touches something`)
    })
  }
})

test('ids are unique', () => {
  for (const { name, land } of cities) {
    const ids = [...land.districts, ...land.blocks].map(({ id }) => id)
    expect(new Set(ids).size, name).toBe(ids.length)
  }
})

test('styles differ and do not repeat', () => {
  const seeds = Array.from({ length: 100 }, (_, seed) => seed)
  expect(new Set(seeds.map((seed) => styleFor(seed)))).toEqual(new Set(STYLES))
  for (const previous of STYLES) {
    const others = STYLES.filter((style) => style !== previous)
    expect(new Set(seeds.map((seed) => styleFor(seed, previous)))).toEqual(new Set(others))
  }
})

test('same seed, same land', () => {
  for (const style of STYLES) {
    expect(landOf(7, style, [300, [500, 200]])).toEqual(landOf(7, style, [300, [500, 200]]))
    expect(landOf(7, style, [300, [500, 200]])).not.toEqual(landOf(8, style, [300, [500, 200]]))
  }
})

/** From the center of its bank (0) to the edge of the bank in the same direction (1). */
function townHallDistance(seed: number): number {
  const parts = makeCity(seed, [100 + ((seed * 37) % 900), [300, 100]])
  const system = parts.find(({ bank }) => bank === 'system')!.plot
  if (system.type !== 'district') throw new Error('A drive is a district')
  const id = `${system.id}\\Windows`
  const info = { ...system.info, name: 'Windows', path: 'C:\\Windows' }
  system.children.push({ type: 'building', id, kind: 'folder', info, special: 'townHall', windows: 9, projects: 0 })

  const land = createLand(parts, seed, STYLES[seed % STYLES.length]!, config)
  // The only drive of a bank covers all of it.
  const bank = land.districts.find((district) => district.id === system.id)!.outline
  const center = centerOf(bank)
  const hall = centerOf(land.blocks.find((block) => block.id === land.seats[id])!.outline)
  // Halving finds how many times farther the edge is; every bank is much narrower than 1000 times that.
  let [within, beyond] = [0, 1000]
  for (let i = 0; i < 50; i += 1) {
    const times = (within + beyond) / 2
    const point = { x: center.x + (hall.x - center.x) * times, z: center.z + (hall.z - center.z) * times }
    if (contains(bank, point)) within = times
    else beyond = times
  }
  return 1 / beyond
}

test('the town hall stands in the middle of its bank', () => {
  const distances = Array.from({ length: 60 }, (_, index) => townHallDistance(index + 1)).sort((a, b) => a - b)
  expect(distances[30]).toBeLessThanOrEqual(0.5)
  expect(distances[53]).toBeLessThanOrEqual(0.9)
})
