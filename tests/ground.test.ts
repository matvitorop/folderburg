import { beforeAll, expect, test, vi } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { cornersOf, rectsOverlap, type Point } from '../src/core/geometry'
import { createGround, createTerrain, hitTerrain, type HeightAt, type Terrain } from '../src/core/ground'
import { riverDistance, shoreDistance, styleFor } from '../src/core/site'
import { config } from '../src/shared/config'
import type { City, CityStyle, ScannedVolume } from '../src/shared/types'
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
