import { beforeAll, expect, test, vi } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { areaOf, contains, cornersOf, rectsOverlap, type Point, type TurnedRect } from '../src/core/geometry'
import {
  createGround,
  createScenery,
  createTerrain,
  hitTerrain,
  type Bridge,
  type HeightAt,
  type Scenery,
  type Terrain
} from '../src/core/ground'
import { riverDistance, shoreDistance, styleFor } from '../src/core/site'
import { config } from '../src/shared/config'
import type { BlockKind, City, CityStyle, ScannedVolume } from '../src/shared/types'
import { makeDisk, makeSystemDisk } from './helpers/fakeDisk'

// Whole cities are built and thousands of points are checked; this is slower next to the e2e tests.
vi.setConfig({ testTimeout: 30_000 })

const STYLES: CityStyle[] = ['old', 'port', 'avenues']
const WATER_LEVEL = config.ground.waterLevel
/** The ground may rise above this only in the hills around the city. */
const HIGHEST_STREET = 30

interface TestCity {
  name: string
  city: City
  ground: HeightAt
  terrain: Terrain
}

let cities: TestCity[] = []

beforeAll(() => {
  const computers: Record<string, ScannedVolume[]> = {
    large: [makeSystemDisk('C1', 3000), makeDisk('D1', 'D', 1500)],
    'without a system drive': [makeDisk('D1', 'D', 400)],
    tiny: [makeDisk('D1', 'D', 2)]
  }
  cities = STYLES.flatMap((style) =>
    Object.entries(computers).map(([size, scanned]) => {
      const { city } = buildCity(scanned, config, { seed: seedOf(style) })
      const ground = createGround(city.site, city.bounds)
      return { name: `${style}, ${size}`, city, ground, terrain: createTerrain(city.site, city.bounds) }
    })
  )
}, 120_000)

function seedOf(style: CityStyle): number {
  let seed = 1
  while (styleFor(seed) !== style) seed += 1
  return seed
}

/** Points all over the city and the land around it. */
function pointsAround({ bounds }: City): Point[] {
  const points: Point[] = []
  for (let i = 0; i <= 60; i += 1) {
    for (let j = 0; j <= 60; j += 1) {
      points.push({
        x: bounds.minX - 300 + ((bounds.maxX - bounds.minX + 600) * i) / 60,
        z: bounds.minZ - 300 + ((bounds.maxZ - bounds.minZ + 600) * j) / 60
      })
    }
  }
  return points
}

const isDry = ({ site }: City, point: Point): boolean => riverDistance(site, point) > 0 && shoreDistance(site, point) > 0

test('dry land is never below 0.6', () => {
  for (const { name, city, ground } of cities) {
    const dry = pointsAround(city).filter((point) => isDry(city, point))
    expect(dry.length, name).toBeGreaterThan(500)
    expect(Math.min(...dry.map(({ x, z }) => ground(x, z))), name).toBeGreaterThanOrEqual(0.6)
  }
})

test('the river bed and the sea floor are below -0.5', () => {
  for (const { name, city, ground } of cities) {
    const wet = [...pointsAround(city).filter((point) => !isDry(city, point)), ...city.site.river]
    expect(wet.length, name).toBeGreaterThan(100)
    expect(Math.max(...wet.map(({ x, z }) => ground(x, z))), name).toBeLessThan(-0.5)
  }
})

test('neighboring buildings stand at a similar height', () => {
  for (const { name, city, ground } of cities) {
    const lots = city.buildings.map(({ lot }) => ({ lot, height: ground(lot.x, lot.z) })).sort((a, b) => a.lot.x - b.lot.x)
    let largest = 0
    lots.forEach((a, index) => {
      for (let i = index + 1; i < lots.length && lots[i]!.lot.x - a.lot.x < 40; i += 1) {
        const b = lots[i]!
        // Closer than the width of a small street.
        if (rectsOverlap(a.lot, b.lot, 5)) largest = Math.max(largest, Math.abs(a.height - b.height))
      }
    })
    expect(largest, name).toBeLessThan(8)
  }
})

test('the city is low and the hills around it are high', () => {
  for (const { name, city, ground } of cities) {
    const streets = city.districts.flatMap(({ outline }) => outline.map(({ x, z }) => ground(x, z)))
    expect(Math.max(...streets), name).toBeLessThanOrEqual(HIGHEST_STREET)
    const around = Math.max(...pointsAround(city).map(({ x, z }) => ground(x, z)))
    expect(around, name).toBeGreaterThan(50)
    expect(around, name).toBeLessThan(170)
  }
})

test('the old town has a hill at the plaza', () => {
  const { city, ground } = cities.find(({ name }) => name === 'old, large')!
  const { center } = city.site
  const heights = city.buildings.map(({ lot }) => ground(lot.x, lot.z))
  const average = heights.reduce((sum, height) => sum + height, 0) / heights.length
  expect(ground(center.x, center.z)).toBeGreaterThan(average + 8)
})

test('same input, same ground', () => {
  for (const { city, ground } of cities) {
    const again = createGround(city.site, city.bounds)
    const points = pointsAround(city)
    expect(points.map(({ x, z }) => again(x, z))).toEqual(points.map(({ x, z }) => ground(x, z)))
  }
})

test('no water reaches a building or a street on the drawn terrain', () => {
  // The terrain is made of cells about 10 units wide, so it can differ from the exact ground.
  for (const { name, city, terrain } of cities) {
    const points = [
      ...city.buildings.flatMap(({ lot }) => cornersOf(lot)),
      ...city.districts.flatMap(({ outline }) => outline)
    ]
    expect(Math.min(...points.map(({ x, z }) => terrain.heightAt(x, z))), name).toBeGreaterThan(WATER_LEVEL + 0.2)
  }
})

test('the river is not interrupted on the drawn terrain', () => {
  for (const { name, city, terrain } of cities) {
    const { bounds, site } = city
    const near = site.river.filter(
      ({ x, z }) => x > bounds.minX - 1500 && x < bounds.maxX + 1500 && z > bounds.minZ - 1500 && z < bounds.maxZ + 600
    )
    expect(Math.max(...near.map(({ x, z }) => terrain.heightAt(x, z))), name).toBeLessThan(WATER_LEVEL)
  }
})

test('the drawn terrain passes through its own grid', () => {
  const { terrain } = cities[0]!
  const { xs, zs, heights } = terrain
  for (const [column, row] of [[0, 0], [1, 7], [150, 150], [257, 42], [20, 290], [300, 300]] as const) {
    expect(terrain.heightAt(xs[column]!, zs[row]!)).toBeCloseTo(heights[row * xs.length + column]!, 3)
  }
})

test('a ray finds the first ground on its way', () => {
  const { city, terrain } = cities[0]!
  const { x, z } = city.site.center
  const down = hitTerrain(terrain, { x, y: 500, z }, { x: 0, y: -1, z: 0 }, 5000)
  expect(down?.x).toBeCloseTo(x)
  expect(down?.z).toBeCloseTo(z)
  expect(down?.distance).toBeCloseTo(500 - terrain.heightAt(x, z), 1)

  const slanted = hitTerrain(terrain, { x, y: 300, z: z + 400 }, { x: 0, y: -0.6, z: -0.8 }, 5000)!
  expect(300 - 0.6 * slanted.distance).toBeCloseTo(terrain.heightAt(slanted.x, slanted.z), 1)

  expect(hitTerrain(terrain, { x, y: 500, z }, { x: 0, y: 1, z: 0 }, 5000)).toBeNull()
})

test('a ray stops at the surface of the water', () => {
  const { city, terrain } = cities[0]!
  const x = city.bounds.minX
  const hit = hitTerrain(terrain, { x, y: 100, z: 400 }, { x: 0, y: -1, z: 0 }, 5000)
  expect(hit?.distance).toBeCloseTo(100 - WATER_LEVEL, 1)
})

interface SceneryCase {
  name: string
  city: City
  scenery: Scenery
}

let sceneries: SceneryCase[] = []

beforeAll(() => {
  // A tiny city on two banks has hardly any room for three bridges.
  const smallCities = STYLES.flatMap((style) =>
    [1, 2, 3].map((extra) => {
      const { city } = buildCity([makeSystemDisk('C1', 4 + 6 * extra)], config, { seed: seedOf(style) + 3 * extra })
      return { name: `${city.site.style}, two small banks ${extra}`, city }
    })
  )
  sceneries = [...cities, ...smallCities].map(({ name, city }) => ({ name, city, scenery: createScenery(city) }))
}, 120_000)

const rectOf = ({ x, z, length, width, turn }: Bridge): TurnedRect => ({ x, z, width: length, depth: width, turn })
const covers = (rect: TurnedRect, { x, z }: Point): boolean =>
  Math.hypot(rect.x - x, rect.z - z) < 40 && contains(cornersOf(rect), { x, z })

test('trees stand on free dry land', () => {
  for (const { name, city, scenery } of sceneries) {
    const { center, plazaRadius } = city.site
    const wrong = scenery.trees.filter(
      (tree) =>
        !isDry(city, tree) ||
        Math.hypot(tree.x - center.x, tree.z - center.z) <= plazaRadius ||
        city.buildings.some(({ lot }) => covers(lot, tree)) ||
        scenery.bridges.some((bridge) => covers(rectOf(bridge), tree))
    )
    expect(wrong, name).toEqual([])
  }
})

test('no tree stands on a street', () => {
  for (const { name, city, scenery } of sceneries) {
    const drives = city.districts.filter(({ level }) => level === 0)
    const inCity = scenery.trees.filter((tree) => drives.some(({ outline }) => contains(outline, tree)))
    const onStreet = inCity.filter((tree) => !city.blocks.some(({ outline }) => contains(outline, tree)))
    expect(onStreet, name).toEqual([])
  }
})

test('parks have at least three times more trees per area than blocks', () => {
  for (const { name, city, scenery } of sceneries.filter((one) => one.name.endsWith('large'))) {
    const density = (kind: BlockKind): number => {
      const blocks = city.blocks.filter((block) => block.kind === kind)
      const trees = scenery.trees.filter((tree) => blocks.some(({ outline }) => contains(outline, tree)))
      return trees.length / blocks.reduce((sum, { outline }) => sum + areaOf(outline), 0)
    }
    expect(density('block'), name).toBeGreaterThan(0)
    expect(density('park'), name).toBeGreaterThanOrEqual(3 * density('block'))
  }
})

test('there are woods around the city, but at most 12 000 trees', () => {
  for (const { name, city, scenery } of sceneries) {
    const outside = scenery.trees.filter((tree) => !city.blocks.some(({ outline }) => contains(outline, tree)))
    expect(outside.length, name).toBeGreaterThan(20)
    expect(scenery.trees.length, name).toBeLessThanOrEqual(12_000)
  }
})

test('three bridges connect two banks', () => {
  for (const { name, city, scenery } of sceneries.filter((one) => /large|two/.test(one.name))) {
    const { bridges } = scenery
    expect(bridges, name).toHaveLength(3)
    for (const bridge of bridges) {
      const [dx, dz] = [(Math.cos(bridge.turn) * bridge.length) / 2, (Math.sin(bridge.turn) * bridge.length) / 2]
      const ends = [1, -1].map((side) => ({ x: bridge.x + side * dx, z: bridge.z + side * dz }))
      expect(riverDistance(city.site, bridge), name).toBeLessThan(0)
      expect(ends.every((end) => isDry(city, end)), name).toBe(true)
      expect(city.buildings.filter(({ lot }) => rectsOverlap(lot, rectOf(bridge))), name).toEqual([])
      expect(bridges.filter((other) => rectsOverlap(rectOf(other), rectOf(bridge))), name).toEqual([bridge])
    }
  }
})

test('a city on one bank has no bridges', () => {
  for (const { name, scenery } of sceneries.filter((one) => /without|tiny/.test(one.name))) {
    expect(scenery.bridges, name).toEqual([])
  }
})

test('only a port has piers, from the land into the sea', () => {
  for (const { name, city, scenery } of sceneries) {
    const { piers } = scenery
    if (city.site.style !== 'port') {
      expect(piers, name).toEqual([])
      continue
    }
    expect(piers.length, name).toBeGreaterThan(3)
    for (const pier of piers) {
      const distances = cornersOf(pier).map((corner) => shoreDistance(city.site, corner))
      expect(Math.max(...distances), name).toBeGreaterThan(0)
      expect(Math.min(...distances), name).toBeLessThan(-30)
      expect(city.buildings.filter(({ lot }) => rectsOverlap(lot, pier)), name).toEqual([])
    }
  }
})

test('boats are in the sea and do not touch the piers', () => {
  for (const { name, city, scenery } of sceneries) {
    expect(scenery.boats.length, name).toBeGreaterThan(0)
    for (const boat of scenery.boats) {
      expect(shoreDistance(city.site, boat), name).toBeLessThan(-10)
      const rect = { ...boat, width: 7, depth: 3 }
      expect(scenery.piers.filter((pier) => rectsOverlap(pier, rect)), name).toEqual([])
    }
  }
})

test('same city, same scenery', () => {
  for (const { name, city, scenery } of sceneries) expect(createScenery(city), name).toEqual(scenery)
})

test('a new building in a park removes only the trees under it', () => {
  for (const { name, city, scenery } of sceneries.filter((one) => one.name.endsWith('large'))) {
    const parks = city.blocks.filter(({ kind }) => kind === 'park')
    const tree = scenery.trees.find((one) => parks.some(({ outline }) => contains(outline, one)))!
    const lot = { x: tree.x, z: tree.z, width: 9, depth: 6, turn: 0.4 }
    const added = { ...city.buildings[0]!, id: 'new', lot }
    const after = createScenery({ ...city, buildings: [...city.buildings, added] })

    const kept = new Set(after.trees.map(({ x, z }) => `${x} ${z}`))
    const removed = scenery.trees.filter(({ x, z }) => !kept.has(`${x} ${z}`))
    expect(removed, name).toContainEqual(tree)
    // The crown needs some room too.
    for (const { x, z } of removed) expect(contains(cornersOf(lot, 3), { x, z }), name).toBe(true)
    expect(after, name).toEqual({ ...scenery, trees: scenery.trees.filter((one) => !removed.includes(one)) })
  }
})
