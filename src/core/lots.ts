import type { Config } from '../shared/config'
import type { Bank, Land, LandBlock, Lot, Plot, Site, SpecialId } from '../shared/types'
import {
  areaOf,
  boxOf,
  centerOf,
  contains,
  cornersOf,
  polygonsOverlap,
  rectsOverlap,
  signedArea,
  type Box,
  type Point,
  type Polygon,
  type TurnedRect
} from './geometry'
import { hashOf } from './random'
import { riverDistance, riverSide, shoreDistance } from './site'

type BuildingPlot = Extract<Plot, { type: 'building' }>

/** A building that needs a lot. */
interface Resident {
  id: string
  bank: Bank
  districtId: string | null
  isSpecial: boolean
  size: number
  /** Along the street. */
  width: number
  depth: number
  /** Its suburb should be close to this point. */
  home: Point
}

/** A side of a block; `start` is its distance from the first corner along the outline. */
interface Side {
  from: Point
  to: Point
  start: number
  length: number
}

interface MeasuredBlock {
  land: LandBlock
  sides: Side[]
  perimeter: number
  center: Point
  /** Turns the direction of a side into the direction to the inside. */
  inwards: number
  /** Area without buildings. */
  free: number
  nearWater: boolean
}

/** Land that an open lot must keep away from. */
interface Obstacle {
  outline: Polygon
  box: Box
  margin: number
}

const MIB = 1024 ** 2
/** Points checked along the sides of a lot are at most this far apart. */
const MAX_UNCHECKED = 9
/** Successive turns of a spiral; this angle spreads the points evenly. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

export function heightFor(bytes: number): number {
  return 1 + 2 * Math.log2(1 + bytes / MIB)
}

/** The side of a square with the area of the building. */
export function footprintFor(bytes: number, config: Config): number {
  return Math.min(config.maxFootprint, config.minFootprint + 0.7 * Math.log2(1 + bytes / MIB))
}

/** The sides of the lot that a special place needs; `bytes` is the size of its folder. */
export function footprintOf(special: SpecialId, bytes: number, config: Config): { width: number; depth: number } {
  const full = config.specials[special]
  const step = config.specialSizes.find(({ under }) => bytes < under)
  if (!step || config.alwaysFullSize.includes(special)) return full
  return { width: full.width * step.scale, depth: full.depth * step.scale }
}

/** The same for a building of the city: a landmark stands for a whole district, so it is never smaller. */
export function specialLotOf(special: SpecialId, { kind, info }: BuildingPlot, config: Config): { width: number; depth: number } {
  return footprintOf(special, kind === 'landmark' ? Infinity : info.size, config)
}

/**
 * The direction in which the front of a building looks: across the nearest street,
 * or towards the middle of the city when the building stands on open land.
 * The front of a special place is always a long side of its lot, because its model has a fixed width.
 */
export function frontOf(lot: TurnedRect, isSpecial: boolean, outline: Polygon | null, center: Point): number {
  let front = lot.turn
  let nearest = Infinity
  // Quarters of a turn from the direction of the width.
  for (const quarter of isSpecial ? [1, -1] : [1, -1, 0, 2]) {
    const turn = lot.turn + (quarter * Math.PI) / 2
    const direction = { x: Math.cos(turn), z: Math.sin(turn) }
    const distance = outline
      ? distanceToEdge(outline, lot, direction)
      : (lot.x - center.x) * direction.x + (lot.z - center.z) * direction.z
    if (distance >= nearest) continue
    nearest = distance
    front = turn
  }
  return front
}

/** From a point inside the outline straight to its edge. */
function distanceToEdge(outline: Polygon, from: Point, direction: Point): number {
  let nearest = Infinity
  outline.forEach((a, index) => {
    const b = outline[(index + 1) % outline.length]!
    // How far each end is to the side of the ray; the ray crosses only when they are on both sides.
    const besideA = (a.x - from.x) * direction.z - (a.z - from.z) * direction.x
    const besideB = (b.x - from.x) * direction.z - (b.z - from.z) * direction.x
    if (besideA > 0 === besideB > 0) return
    const share = besideA / (besideA - besideB)
    const x = a.x + (b.x - a.x) * share - from.x
    const z = a.z + (b.z - a.z) * share - from.z
    const distance = x * direction.x + z * direction.z
    if (distance >= 0) nearest = Math.min(nearest, distance)
  })
  return nearest
}

/**
 * Finds a lot for every building without one: first the special places, then the others, the largest first.
 * `known` lots stay exactly as they are, also those of buildings that are not in `parts`.
 */
export function assignLots(
  parts: { bank: Bank; plot: Plot }[],
  land: Land,
  known: Record<string, Lot>,
  config: Config
): Record<string, Lot> {
  const lots = { ...known }
  const residents = newResidents(parts, land, known, config)
  if (residents.length === 0) return lots

  const { site } = land
  const taken = createTaken(config)
  const usedLand = new Map<string, number>()
  for (const lot of Object.values(known)) {
    taken.add(lot)
    if (lot.blockId !== null) usedLand.set(lot.blockId, (usedLand.get(lot.blockId) ?? 0) + lot.width * lot.depth)
  }
  const blocks = land.blocks.map((block) => measure(block, site, usedLand.get(block.id) ?? 0, config))
  const blocksById = new Map(blocks.map((block) => [block.land.id, block]))
  const blocksOfDistrict = new Map<string | null, MeasuredBlock[]>()
  for (const block of blocks) {
    const { districtId } = block.land
    blocksOfDistrict.set(districtId, [...(blocksOfDistrict.get(districtId) ?? []), block])
  }
  const findOpenLand = createOpenLand(land, taken.isFree, config)

  function settle(resident: Resident, block: MeasuredBlock): boolean {
    const rect = findInBlock(resident, block, site, taken.isFree, config)
    if (!rect) return false
    lots[resident.id] = { ...rect, blockId: block.land.id }
    block.free -= rect.width * rect.depth
    taken.add(rect)
    return true
  }

  for (const isSpecial of [true, false]) {
    // Everybody tries their own block first, so that nobody takes the place of a neighbor.
    residents
      .filter((resident) => resident.isSpecial === isSpecial)
      .filter((resident) => {
        const seat = blocksById.get(land.seats[resident.id] ?? '')
        return !seat || !settle(resident, seat)
      })
      .forEach(settleElsewhere)
  }
  return lots

  function settleElsewhere(resident: Resident): void {
    const own = blocksOfDistrict.get(resident.districtId) ?? []
    const suburbs = (blocksOfDistrict.get(null) ?? [])
      .filter((block) => block.land.bank === resident.bank)
      .map((block) => ({ block, distance: distanceBetween(block.center, resident.home) }))
      .sort((a, b) => a.distance - b.distance)
      .map(({ block }) => block)
    const choices = [
      ...own.filter((block) => block.land.kind === 'block'),
      ...own.filter((block) => block.land.kind === 'park'),
      ...suburbs
    ]
    if (choices.some((block) => settle(resident, block))) return
    const rect = findOpenLand(resident)
    lots[resident.id] = { ...rect, blockId: null }
    taken.add(rect)
  }
}

/** Buildings without a lot, the largest first. */
function newResidents(
  parts: { bank: Bank; plot: Plot }[],
  land: Land,
  known: Record<string, Lot>,
  config: Config
): Resident[] {
  const outlines = new Map(land.districts.map(({ id, outline }) => [id, outline]))
  const residents: Resident[] = []
  function visit(plot: Plot, bank: Bank, districtId: string | null, home: Point): void {
    if (plot.type === 'district') {
      // A district without land borrows the center of the one around it.
      const outline = outlines.get(plot.id)
      const center = outline ? centerOf(outline) : home
      for (const child of plot.children) visit(child, bank, plot.id, center)
      return
    }
    if (known[plot.id]) return
    const { size } = plot.info
    const side = footprintFor(size, config)
    // The shape depends only on the id, so it is the same in every city.
    const ratio = 1 + ((hashOf(plot.id) % 100) / 100) * (config.lots.maxRatio - 1)
    const width = side * Math.sqrt(ratio)
    const lot = plot.special ? specialLotOf(plot.special, plot, config) : { width, depth: width / ratio }
    const isSpecial = plot.special !== null
    residents.push({ id: plot.id, bank, districtId, isSpecial, size, width: lot.width, depth: lot.depth, home })
  }
  for (const { bank, plot } of parts) visit(plot, bank, null, land.site.center)
  // Plain string comparison: localeCompare depends on the system language.
  return residents.sort((a, b) => b.size - a.size || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

function measure(land: LandBlock, site: Site, used: number, config: Config): MeasuredBlock {
  const { outline } = land
  const sides: Side[] = []
  let perimeter = 0
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length]!
    const length = distanceBetween(from, to)
    if (length === 0) return
    sides.push({ from, to, start: perimeter, length })
    perimeter += length
  })
  return {
    land,
    sides,
    perimeter,
    center: centerOf(outline),
    inwards: Math.sign(signedArea(outline)),
    free: areaOf(outline) - used,
    nearWater: outline.some(
      (point) => Math.min(riverDistance(site, point), shoreDistance(site, point)) < config.lots.nearWater
    )
  }
}

/** Along the street, then in rows behind it, then anywhere from the center outwards. */
function findInBlock(
  { width, depth }: Resident,
  block: MeasuredBlock,
  site: Site,
  isFree: (rect: TurnedRect) => boolean,
  config: Config
): TurnedRect | null {
  if (width * depth > block.free) return null
  const { setback, step, rows, rowGap, spiralPoints, spiralStep, straightness } = config.lots
  const { center, inwards, perimeter } = block
  const fits = (rect: TurnedRect): boolean =>
    isInside(rect, block.land.outline) &&
    !coversPlaza(rect, site) &&
    isFree(rect) &&
    (!block.nearWater || isDry(rect, site, config))

  for (let row = 0; row < rows; row += 1) {
    const behind = setback + depth / 2 + row * (depth + rowGap)
    for (let start = 0; start < perimeter; start += step) {
      const a = pointAlong(block, start)
      const b = pointAlong(block, start + width)
      // Across a corner the front would face neither of the two streets.
      if (distanceBetween(a, b) < width * straightness) continue
      const turn = Math.atan2(b.z - a.z, b.x - a.x)
      const rect: TurnedRect = {
        x: (a.x + b.x) / 2 - Math.sin(turn) * inwards * behind,
        z: (a.z + b.z) / 2 + Math.cos(turn) * inwards * behind,
        width,
        depth,
        turn
      }
      if (fits(rect)) return rect
    }
  }
  for (let i = 0; i < spiralPoints; i += 1) {
    const x = center.x + Math.cos(i * GOLDEN_ANGLE) * i * spiralStep
    const z = center.z + Math.sin(i * GOLDEN_ANGLE) * i * spiralStep
    if (!contains(block.land.outline, { x, z })) continue
    const rect = { x, z, width, depth, turn: directionOfNearestSide(block, { x, z }) }
    if (fits(rect)) return rect
  }
  return null
}

/** Finds places outside the city. The land inland is endless, so there is always one. */
function createOpenLand(
  land: Land,
  isFree: (rect: TurnedRect) => boolean,
  config: Config
): (resident: Resident) => TurnedRect {
  const { site } = land
  const obstacle = (outline: Polygon, margin: number): Obstacle => ({ outline, box: boxOf(outline), margin })
  const obstacles = [
    // Closer than a street's width there may be a street between two drives.
    ...land.districts
      .filter(({ level }) => level === 0)
      .map(({ outline }) => obstacle(outline, config.styles[site.style].streets[0] ?? 0)),
    ...land.blocks
      .filter(({ kind }) => kind === 'suburb')
      .map(({ outline }) => obstacle(outline, config.land.suburbs.gap))
  ]
  const isOutside = (rect: TurnedRect): boolean => {
    const reach = Math.hypot(rect.width, rect.depth) / 2
    return obstacles.every(({ outline, box, margin }) => {
      const far = reach + margin * Math.SQRT2
      if (rect.x + far < box.minX || rect.x - far > box.maxX) return true
      if (rect.z + far < box.minZ || rect.z - far > box.maxZ) return true
      return !polygonsOverlap(cornersOf(rect, margin), outline)
    })
  }

  return ({ bank, width, depth }) => {
    const side = sideOfBank(land, bank)
    const step = Math.sqrt(width * depth) * config.lots.openLandStep
    for (let i = 0; ; i += 1) {
      const turn = i * GOLDEN_ANGLE
      const distance = Math.sqrt(i) * step
      const rect: TurnedRect = {
        x: site.center.x + Math.cos(turn) * distance,
        z: site.center.z + Math.sin(turn) * distance,
        width,
        depth,
        turn: turn % Math.PI
      }
      if (isFree(rect) && isOutside(rect) && riverSide(site, rect) === side && isDry(rect, site, config)) return rect
    }
  }
}

/** 1 or -1; a bank without land is on the other side of the one that has it. */
function sideOfBank({ site, blocks }: Land, bank: Bank): number {
  const block = blocks.find((candidate) => candidate.bank === bank) ?? blocks[0]
  if (!block) return riverSide(site, site.center) * (bank === 'user' ? 1 : -1)
  return riverSide(site, centerOf(block.outline)) * (block.bank === bank ? 1 : -1)
}

/** All occupied lots in a grid, so that only neighbors are compared. */
function createTaken(config: Config): { add(rect: TurnedRect): void; isFree(rect: TurnedRect): boolean } {
  const { gap, maxRatio } = config.lots
  // The longest diagonal and the gap: lots farther than one cell away never touch.
  const cell =
    Math.max(
      config.maxFootprint * Math.sqrt(maxRatio + 1 / maxRatio),
      ...Object.values(config.specials).map(({ width, depth }) => Math.hypot(width, depth))
    ) + gap
  const grid = new Map<string, TurnedRect[]>()
  return {
    add(rect) {
      const key = `${Math.floor(rect.x / cell)},${Math.floor(rect.z / cell)}`
      const neighbors = grid.get(key)
      if (neighbors) neighbors.push(rect)
      else grid.set(key, [rect])
    },
    isFree(rect) {
      const column = Math.floor(rect.x / cell)
      const row = Math.floor(rect.z / cell)
      for (let i = column - 1; i <= column + 1; i += 1) {
        for (let j = row - 1; j <= row + 1; j += 1) {
          if (grid.get(`${i},${j}`)?.some((other) => rectsOverlap(rect, other, gap))) return false
        }
      }
      return true
    }
  }
}

/** Outlines and rivers bend, so points along the sides are checked together with the corners. */
function pointsAround(rect: TurnedRect): Point[] {
  const corners = cornersOf(rect)
  return corners.flatMap((a, index) => {
    const b = corners[(index + 1) % corners.length]!
    const parts = Math.max(2, Math.ceil(distanceBetween(a, b) / MAX_UNCHECKED))
    return Array.from({ length: parts }, (_, i) => ({
      x: a.x + ((b.x - a.x) * i) / parts,
      z: a.z + ((b.z - a.z) * i) / parts
    }))
  })
}

function isInside(rect: TurnedRect, outline: Polygon): boolean {
  return pointsAround(rect).every((point) => contains(outline, point))
}

/** True when any part of the lot is on the plaza, not only a corner. */
function coversPlaza({ x, z, width, depth, turn }: TurnedRect, { center, plazaRadius }: Site): boolean {
  const [dx, dz] = [center.x - x, center.z - z]
  const along = Math.abs(dx * Math.cos(turn) + dz * Math.sin(turn)) - width / 2
  const across = Math.abs(dz * Math.cos(turn) - dx * Math.sin(turn)) - depth / 2
  return Math.hypot(Math.max(0, along), Math.max(0, across)) < plazaRadius
}

function isDry(rect: TurnedRect, site: Site, config: Config): boolean {
  const { riverMargin, shoreMargin } = config.lots
  return pointsAround(rect).every(
    (point) => riverDistance(site, point) >= riverMargin && shoreDistance(site, point) >= shoreMargin
  )
}

/** The point at a distance along the outline, which is a closed line. */
function pointAlong({ sides, perimeter }: MeasuredBlock, distance: number): Point {
  const wanted = distance % perimeter
  const side = sides.find(({ start, length }) => wanted <= start + length) ?? sides[0]!
  const share = (wanted - side.start) / side.length
  return { x: side.from.x + (side.to.x - side.from.x) * share, z: side.from.z + (side.to.z - side.from.z) * share }
}

function directionOfNearestSide({ sides }: MeasuredBlock, { x, z }: Point): number {
  let nearest = Infinity
  let direction = 0
  for (const { from, to, length } of sides) {
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    const share = Math.min(1, Math.max(0, ((x - from.x) * dx + (z - from.z) * dz) / length ** 2))
    const distance = Math.hypot(x - from.x - dx * share, z - from.z - dz * share)
    if (distance >= nearest) continue
    nearest = distance
    direction = Math.atan2(dz, dx)
  }
  return direction
}

function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.z - a.z)
}
