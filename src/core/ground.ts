import { config } from '../shared/config'
import type { City, Site } from '../shared/types'
import { boxOf, type Box, type Point } from './geometry'
import { phasesOf, riverDistance, shoreDistance, smooth } from './site'

export type HeightAt = (x: number, z: number) => number

/** A grid of heights: what the window draws and what everything in it stands on. */
export interface Terrain {
  /** Lines of the grid, denser over the city. */
  xs: number[]
  zs: number[]
  /** Row by row: the height at (xs[column], zs[row]) is at row * xs.length + column. */
  heights: Float32Array
  /** The height of the drawn surface, which is flat between the points of the grid. */
  heightAt: HeightAt
}

interface Vector {
  x: number
  y: number
  z: number
}

/** The exact height of the ground: low under the city, hills around it, a bed under the water. */
export function createGround(site: Site, bounds: City['bounds']): HeightAt {
  const survey = createSurvey(site, bounds)
  const { bedLevel, bankSlope, waterDepth } = config.ground
  return (x, z) => {
    const { toWater, height } = survey(x, z)
    return toWater > 0 ? height : Math.max(-waterDepth, bedLevel + toWater * bankSlope)
  }
}

/** Distance to the river or the sea, negative in the water, and the height that dry land has at this place. */
type Survey = (x: number, z: number, widerRiver?: number) => { toWater: number; height: number }

function createSurvey(site: Site, bounds: City['bounds']): Survey {
  const { ground, styles } = config
  const { relief, plazaHill } = styles[site.style]
  const [p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0] = phasesOf(site.seed)
  const end = landAround(bounds)
  const toRiverFrom = createRiverSearch({ ...site, river: fromBeyond(site.river, 2 * end) })
  const center = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }
  const reach = {
    x: (bounds.maxX - bounds.minX) / 2 + ground.hillsMargin,
    z: (bounds.maxZ - bounds.minZ) / 2 + ground.hillsMargin
  }

  return (x, z, widerRiver = 0) => {
    const toRiver = toRiverFrom(x, z) - widerRiver
    const toSea = shoreDistance(site, { x, z })
    const toWater = Math.min(toRiver, toSea)

    // The land becomes a plain before the end of the mesh, so nothing breaks off there.
    const beyond = Math.max(bounds.minX - x, x - bounds.maxX, bounds.minZ - z, z - bounds.maxZ)
    const uneven = 1 - smooth(0.6 * end, end, beyond)
    // Flat at the water, so that the banks stay low.
    const inland = smooth(4, 130, toRiver) * smooth(6, 150, toSea) * uneven
    const waves = 1.15 + Math.sin(x / 115 + p1) * Math.cos(z / 138 + p4) + 0.5 * Math.sin((x + z) / 83 + p5)
    const bank = ground.bankRise * smooth(0, ground.bankWidth, toWater)
    let height = ground.dryLevel + bank + relief * inland * Math.max(0, waves)

    const fromPlaza = Math.hypot(x - site.center.x, z - site.center.z) / ground.plazaHillWidth
    // Rises up to the height of the hill instead of adding to the waves.
    height += Math.max(0, plazaHill - height) * Math.exp(-(fromPlaza ** 2)) * inland

    // 1 is an ellipse around the city.
    const outside = Math.hypot((x - center.x) / reach.x, (z - center.z) / reach.z)
    const hills = smooth(1, 1.9, outside) * smooth(0, 260, toRiver + 40) * smooth(30, 260, toSea) * uneven
    height +=
      hills *
      (75 + 38 * Math.sin(x / 90 + p2) * Math.sin(z / 77 + p3) + 22 * Math.sin(x / 43 + p0) * Math.cos(z / 51))
    return { toWater, height }
  }
}

/** The river comes from beyond the drawn land instead of beginning in the middle of a field. */
function fromBeyond(river: Point[], distance: number): Point[] {
  const [first, second] = river
  if (!first || !second) return river
  const length = Math.hypot(first.x - second.x, first.z - second.z) || 1
  const share = distance / length
  return [{ x: first.x + (first.x - second.x) * share, z: first.z + (first.z - second.z) * share }, ...river]
}

/** Distances above FAR do not matter for the ground, so most of the river is skipped for every point. */
function createRiverSearch(site: Site): HeightAt {
  const FAR = 300
  const PIECE = 12
  const pieces: { site: Site; box: Box }[] = []
  for (let i = 0; i + 1 < site.river.length; i += PIECE) {
    const river = site.river.slice(i, i + PIECE + 1)
    pieces.push({ site: { ...site, river }, box: boxOf(river) })
  }
  return (x, z) => {
    let nearest = FAR
    for (const { site: piece, box } of pieces) {
      const reach = nearest + 2 * site.riverHalfWidth
      if (x < box.minX - reach || x > box.maxX + reach || z < box.minZ - reach || z > box.maxZ + reach) continue
      nearest = Math.min(nearest, riverDistance(piece, { x, z }))
    }
    return nearest
  }
}

/** How far the land goes beyond the city. */
function landAround({ minX, maxX, minZ, maxZ }: City['bounds']): number {
  return Math.max(config.ground.minLandAround, maxX - minX, maxZ - minZ)
}

/** Measures the ground once, so that the mesh, buildings, camera and cursor agree about it. */
export function createTerrain(site: Site, bounds: City['bounds']): Terrain {
  const { waterLevel, waterDepth, bankSlope, bankOverlap } = config.ground
  const survey = createSurvey(site, bounds)
  const xs = gridLines(bounds.minX, bounds.maxX, landAround(bounds))
  const zs = gridLines(bounds.minZ, bounds.maxZ, landAround(bounds))
  const columns = xs.length

  /** A straight slope through the water level: a coarse grid shows it as a smooth line of the bank. */
  function heightOf(x: number, z: number, cell: number): number {
    // Far from the city the cells are wider than the river. The river must reach the farthest place
    // from the points of the grid, the middle of a cell; otherwise it would be interrupted there.
    const needed = cell * Math.SQRT1_2 + bankOverlap
    const { toWater, height } = survey(x, z, Math.max(0, needed - site.riverHalfWidth))
    const slope = waterLevel + bankSlope * (toWater + bankOverlap)
    return toWater > 0 ? Math.min(height, slope) : Math.max(-waterDepth, slope)
  }

  const heights = new Float32Array(columns * zs.length)
  // The outer lines are far away; the land there continues the lines before them.
  const inner = (lines: number[], index: number): number => Math.min(Math.max(index, 1), lines.length - 2)
  const cellAt = (lines: number[], index: number): number =>
    Math.min(lines[index]! - lines[index - 1]!, lines[index + 1]! - lines[index]!)
  zs.forEach((_, row) => {
    const j = inner(zs, row)
    xs.forEach((_, column) => {
      const i = inner(xs, column)
      heights[row * columns + column] = heightOf(xs[i]!, zs[j]!, Math.max(cellAt(xs, i), cellAt(zs, j)))
    })
  })

  return {
    xs,
    zs,
    heights,
    heightAt(x, z) {
      const [column, u] = locate(xs, x)
      const [row, v] = locate(zs, z)
      const first = row * columns + column
      const a = heights[first]!
      const b = heights[first + 1]!
      const c = heights[first + columns]!
      const d = heights[first + columns + 1]!
      // A cell is two triangles that share the side from b to c.
      return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
    }
  }
}

/** Equal cells over the city, wider and wider ones around it, and one more line at the horizon on each side. */
function gridLines(min: number, max: number, around: number): number[] {
  const { cells, cellsBeforeCity, denseMargin, horizon } = config.ground
  const from = min - denseMargin
  const to = max + denseMargin
  const cell = (to - from) / (cells - 2 * cellsBeforeCity)
  const outer = cellsBeforeCity - 1
  const growth = Math.max(0, around - denseMargin - outer * cell) / (outer * outer)
  const beyond = (count: number): number => count * cell + count * count * growth
  return Array.from({ length: cells + 1 }, (_, index) => {
    if (index === 0) return from - beyond(outer) - horizon
    if (index === cells) return to + beyond(outer) + horizon
    if (index < cellsBeforeCity) return from - beyond(cellsBeforeCity - index)
    const after = index - (cells - cellsBeforeCity)
    return after > 0 ? to + beyond(after) : from + (index - cellsBeforeCity) * cell
  })
}

/** The cell with the value, and how far the value is from its first line to the next one: 0 to 1. */
function locate(lines: number[], value: number): [index: number, share: number] {
  let low = 0
  let high = lines.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (lines[middle]! <= value) low = middle
    else high = middle
  }
  const share = (value - lines[low]!) / (lines[high]! - lines[low]!)
  return [low, Math.min(1, Math.max(0, share))]
}

/** Where a ray first meets the ground or the water; the direction has a length of 1. */
export function hitTerrain(
  { heightAt }: Terrain,
  origin: Vector,
  direction: Vector,
  maxDistance: number
): { x: number; z: number; distance: number } | null {
  const above = (distance: number): number =>
    origin.y +
    direction.y * distance -
    Math.max(
      config.ground.waterLevel,
      heightAt(origin.x + direction.x * distance, origin.z + direction.z * distance)
    )

  let before = 0
  let distance = 0
  for (let gap = above(0); gap > 0; gap = above(distance)) {
    if (distance >= maxDistance) return null
    before = distance
    // The ground is not steep, so a ray high above it can safely make a long step.
    distance += Math.max(0.5, gap / 4)
  }
  for (let i = 0; i < 20; i += 1) {
    const middle = (before + distance) / 2
    if (above(middle) > 0) before = middle
    else distance = middle
  }
  return { x: origin.x + direction.x * distance, z: origin.z + direction.z * distance, distance }
}
