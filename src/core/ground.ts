import { config } from '../shared/config'
import type { City, Site } from '../shared/types'
import {
  boxOf,
  centerOf,
  contains,
  cornersOf,
  polygonsOverlap,
  rectsOverlap,
  type Box,
  type Point,
  type Polygon,
  type TurnedRect
} from './geometry'
import { createRandom, hashOf } from './random'
import { BAY, halfWidthAt, phasesOf, riverDistance, riverSide, shoreDistance, smooth } from './site'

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

export interface Tree {
  x: number
  z: number
  /** Radius of the crown. */
  size: number
}

export interface Bridge {
  x: number
  z: number
  length: number
  width: number
  /** Direction of the length: from +x towards +z. */
  turn: number
}

/** Everything that only decorates the city. */
export interface Scenery {
  trees: Tree[]
  bridges: Bridge[]
  piers: TurnedRect[]
  boats: { x: number; z: number; turn: number }[]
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

/** Depends only on the land and the seed; buildings only take the places of the trees under them. */
export function createScenery(city: City): Scenery {
  const { maxCityTrees, maxWoodTrees, treeGap } = config.scenery
  const { site } = city
  const bridges = bridgesOf(city)
  const piers = piersOf(site)
  const decks = bridges.map(({ x, z, length, width, turn }) => ({ x, z, width: length, depth: width, turn }))
  const isTaken = createObstacles([...city.buildings.map(({ lot }) => lot), ...decks])
  // Thinned out before the buildings are considered: otherwise a new one would change the trees far away.
  const trees = [...first(treesInBlocks(city), maxCityTrees), ...first(woodsAround(city), maxWoodTrees)]
    .filter((tree) => !isTaken(tree, tree.size * treeGap))
    .map(({ x, z, size }) => ({ x, z, size }))
  return { trees, bridges, piers, boats: boatsOf(city, piers) }
}

/** When there are too many trees, those with the lowest rank stay. */
type RankedTree = Tree & { rank: number }

function first(trees: RankedTree[], count: number): RankedTree[] {
  return trees.length <= count ? trees : trees.sort((a, b) => a.rank - b.rank).slice(0, count)
}

function between([from, to]: number[], share: number): number {
  return from! + (to! - from!) * share
}

function treesInBlocks({ site, blocks }: City): RankedTree[] {
  const { blockDensity, parkDensity, cityTree } = config.scenery
  return blocks.flatMap(({ kind, outline }) => {
    const box = boxOf(outline)
    const [width, depth] = [box.maxX - box.minX, box.maxZ - box.minZ]
    // Every block has its own numbers, so a suburb that is used later changes nothing in the others.
    const random = createRandom(site.seed ^ hashOf(`${box.minX} ${box.minZ}`))
    const count = Math.floor(width * depth * (kind === 'park' ? parkDensity : blockDensity) + random())
    const trees: RankedTree[] = []
    for (let i = 0; i < count; i += 1) {
      const point = { x: box.minX + random() * width, z: box.minZ + random() * depth }
      const tree = { ...point, size: between(cityTree, random()), rank: random() }
      if (contains(outline, point) && isDryGround(site, tree, tree.size) && !isOnPlaza(site, tree)) trees.push(tree)
    }
    return trees
  })
}

function isDryGround(site: Site, point: Point, margin: number): boolean {
  return shoreDistance(site, point) > margin && riverDistance(site, point) > margin
}

function isOnPlaza({ center, plazaRadius }: Site, { x, z, size }: Tree): boolean {
  return Math.hypot(x - center.x, z - center.z) < plazaRadius + size
}

/** Groups of trees on a grid that is fixed to the world, so that a wider city does not move them. */
function woodsAround({ site, bounds, districts, blocks }: City): RankedTree[] {
  const { woodCell, woodReach, woodMargin, woodTree, woodRiverMargin, woodShoreMargin, woodStreetMargin } =
    config.scenery
  const [p0 = 0, , p2 = 0] = phasesOf(site.seed)
  const street = (config.styles[site.style].streets[0] ?? 0) * config.ground.pavedShare
  const isPaved = createPaving([
    ...districts
      .filter(({ level }) => level === 0)
      .map(({ outline }) => ({ outline, margin: street + woodStreetMargin })),
    ...blocks
      .filter(({ kind }) => kind === 'suburb')
      .map(({ outline }) => ({ outline, margin: config.land.suburbs.street + woodStreetMargin }))
  ])
  const center = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }
  const half = {
    x: (bounds.maxX - bounds.minX) / 2 + woodMargin,
    z: (bounds.maxZ - bounds.minZ) / 2 + woodMargin
  }
  const lastCell = (middle: number, reach: number): number => Math.floor((middle + reach * woodReach) / woodCell)
  const trees: RankedTree[] = []
  for (let i = Math.floor((center.x - half.x * woodReach) / woodCell); i <= lastCell(center.x, half.x); i += 1) {
    for (let j = Math.floor((center.z - half.z * woodReach) / woodCell); j <= lastCell(center.z, half.z); j += 1) {
      const random = createRandom(site.seed ^ Math.imul(i, 73_856_093) ^ Math.imul(j, 19_349_663))
      const tree = { x: (i + random()) * woodCell, z: (j + random()) * woodCell, size: between(woodTree, random()) }
      // 1 is an ellipse around the city.
      const distance = Math.hypot((tree.x - center.x) / half.x, (tree.z - center.z) / half.z)
      if (distance > woodReach) continue
      if (Math.sin(tree.x / 60 + p0) + Math.sin(tree.z / 52 + p2) + 1.2 * random() < 0.35) continue
      if (!(shoreDistance(site, tree) > woodShoreMargin) || isPaved(tree)) continue
      if (!(riverDistance(site, tree) > woodRiverMargin)) continue
      // The woods get thinner with the distance.
      trees.push({ ...tree, rank: random() * Math.max(1, distance) ** 2 })
    }
  }
  return trees
}

/** Finds out whether a point is inside one of the outlines or closer to it than the margin. */
function createPaving(areas: { outline: Polygon; margin: number }[]): (point: Point) => boolean {
  const boxes = areas.map(({ outline }) => boxOf(outline))
  return (point) =>
    areas.some(({ outline, margin }, index) => {
      const box = boxes[index]!
      if (point.x < box.minX - margin || point.x > box.maxX + margin) return false
      if (point.z < box.minZ - margin || point.z > box.maxZ + margin) return false
      return contains(outline, point) || distanceTo(outline, point) < margin
    })
}

function distanceTo(outline: Polygon, { x, z }: Point): number {
  let best = Infinity
  let a = outline.at(-1)!
  for (const b of outline) {
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const share = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, Math.hypot(x - a.x - dx * share, z - a.z - dz * share))
    a = b
  }
  return best
}

/** Finds out whether a point is closer to one of the rectangles than the margin. */
function createObstacles(rects: TurnedRect[]): (point: Point, margin: number) => boolean {
  const CELL = 32
  const keyOf = (column: number, row: number): string => `${column} ${row}`
  const cells = new Map<string, TurnedRect[]>()
  for (const rect of rects) {
    // Wider than the margin of any tree.
    const box = boxOf(cornersOf(rect, 5))
    for (let i = Math.floor(box.minX / CELL); i <= Math.floor(box.maxX / CELL); i += 1) {
      for (let j = Math.floor(box.minZ / CELL); j <= Math.floor(box.maxZ / CELL); j += 1) {
        const key = keyOf(i, j)
        const cell = cells.get(key)
        if (cell) cell.push(rect)
        else cells.set(key, [rect])
      }
    }
  }
  return ({ x, z }, margin) =>
    (cells.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some((rect) => {
      const [dx, dz] = [x - rect.x, z - rect.z]
      const [cos, sin] = [Math.cos(rect.turn), Math.sin(rect.turn)]
      return (
        Math.abs(dx * cos + dz * sin) < rect.width / 2 + margin &&
        Math.abs(dz * cos - dx * sin) < rect.depth / 2 + margin
      )
    })
}

/** Three bridges over the part of the river with the city on both banks. */
function bridgesOf({ site, districts, blocks }: City): Bridge[] {
  const { places, width, landing, bankReach, minSpread } = config.scenery.bridges
  const { river, riverHalfWidth } = site
  const drives = districts.filter(({ level }) => level === 0)
  const banks = [1, -1].map((side) =>
    drives.filter(({ outline }) => riverSide(site, centerOf(outline)) === side).flatMap(({ outline }) => outline)
  )
  if (banks.some((points) => points.length === 0)) return []

  /** The bridge at a point of the river, as a rectangle whose width is the length of the bridge. */
  function deckAt(index: number): TurnedRect {
    const { x, z } = river[index]!
    const before = river[index - 1]!
    const after = river[index + 1]!
    return {
      x,
      z,
      width: 2 * (halfWidthAt(riverHalfWidth, z) + landing),
      depth: (config.styles[site.style].streets[0] ?? 0) * width,
      turn: Math.atan2(after.z - before.z, after.x - before.x) + Math.PI / 2
    }
  }
  const isPossible = (index: number): boolean =>
    cornersOf(deckAt(index)).every((corner) => isDryGround(site, corner, 1))
  const isAtCity = (index: number): boolean => {
    const { x, z } = river[index]!
    const reach = halfWidthAt(riverHalfWidth, z) + bankReach
    return banks.every((points) => points.some((point) => Math.hypot(point.x - x, point.z - z) < reach))
  }

  const possible = river.map((_, index) => index).slice(1, -1).filter(isPossible)
  const atCity = possible.filter(isAtCity)
  const last = atCity.at(-1) ?? possible.at(-1) ?? 0
  // The river is short in a tiny city, so some of its bridges are upstream.
  const start = Math.min(atCity[0] ?? last, last - minSpread)
  const lawns = blocks.filter(({ kind }) => kind !== 'suburb').map(({ outline }) => outline)
  const inTheWay = new Map<number, boolean>()
  const isInTheWay = (index: number): boolean => {
    const known = inTheWay.get(index)
    if (known !== undefined) return known
    const corners = cornersOf(deckAt(index))
    const result = lawns.some((outline) => polygonsOverlap(corners, outline))
    inTheWay.set(index, result)
    return result
  }

  const decks: TurnedRect[] = []
  for (const place of places) {
    const target = start + (last - start) * place
    const nearest = possible
      .filter((index) => index >= start && index <= last)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))
      .filter((index) => !decks.some((deck) => rectsOverlap(deck, deckAt(index), 1)))
    // A bridge that ends on a street is better than one that ends on a lawn.
    const index = nearest.find((candidate) => !isInTheWay(candidate)) ?? nearest[0]
    if (index !== undefined) decks.push(deckAt(index))
  }
  return decks.map(({ x, z, width, depth, turn }) => ({ x, z, length: width, width: depth, turn }))
}

/** Piers go from the shore of the bay straight into the sea. */
function piersOf(site: Site): TurnedRect[] {
  if (site.style !== 'port') return []
  const { count, spacing, width, lengths, onLand } = config.scenery.piers
  return Array.from({ length: count }, (_, index): TurnedRect => {
    const x = BAY.x + (index - (count - 1) / 2) * spacing
    const depth = lengths[index % lengths.length]!
    return { x, z: shoreDistance(site, { x, z: 0 }) - onLand + depth / 2, width, depth, turn: 0 }
  }).filter((pier) => cornersOf(pier).every((corner) => riverDistance(site, corner) > width))
}

function boatsOf({ site, bounds }: City, piers: TurnedRect[]): Scenery['boats'] {
  const { port, others, nearest, farthest } = config.scenery.boats
  const isPort = site.style === 'port'
  const [west, east] = isPort
    ? [BAY.x - BAY.width, BAY.x + BAY.width]
    : [bounds.minX - farthest, bounds.maxX + farthest]
  // Not the numbers that the shape of the city takes from the same seed.
  const random = createRandom(site.seed ^ hashOf('boats'))
  const taken = [...piers]
  const boats: Scenery['boats'] = []
  for (let i = 0; i < 10 * port && boats.length < (isPort ? port : others); i += 1) {
    const x = between([west, east], random())
    const z = shoreDistance(site, { x, z: 0 }) + between([nearest, farthest], random())
    // Large enough for a boat in any direction.
    const water = { x, z, width: 12, depth: 12, turn: 0 }
    const turn = random() * 2 * Math.PI
    if (taken.some((other) => rectsOverlap(other, water))) continue
    taken.push(water)
    boats.push({ x, z, turn })
  }
  return boats
}
