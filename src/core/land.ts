import type { Config } from '../shared/config'
import type { Bank, CityStyle, Land, LandBlock, LandDistrict, Plot, Site } from '../shared/types'
import {
  areaOf,
  centerOf,
  clip,
  contains,
  distanceToOutline,
  inset,
  longestAxis,
  polygonsOverlap,
  signedArea,
  type Point,
  type Polygon
} from './geometry'
import { footprintFor, specialLotOf } from './lots'
import { createRandom, type Random } from './random'
import { createSite, riverDistance, riverSide, shoreDistance } from './site'

type BuildingPlot = Extract<Plot, { type: 'building' }>

/** Something that needs its own piece of land. */
type Cell =
  | { type: 'district'; id: string; demand: number; buildings: number; cells: Cell[] }
  | { type: 'block'; id: string; demand: number; buildings: BuildingPlot[] }
  | { type: 'park'; id: string; demand: number }

const BANKS: readonly Bank[] = ['system', 'user']
/** Streets inside a district also take a little of its land. */
const DISTRICT_RESERVE = 1.06
const BANK_RESERVE = 1.05
/** Halvings of a range: enough for a precision far below one unit. */
const BISECTIONS = 32

/** Divides the land between all folders. The result depends only on the arguments. */
export function createLand(
  parts: { bank: Bank; plot: Plot }[],
  seed: number,
  style: CityStyle,
  config: Config
): Land {
  const settings = config.styles[style]
  // createSite uses other numbers of the same seed.
  const random = createRandom(seed ^ 0x5bd1e995)
  const jitter = (amount: number): number => (random() * 2 - 1) * amount
  const streetAt = (level: number): number => settings.streets[level] ?? config.land.deepStreet

  const cells: Partial<Record<Bank, Cell[]>> = {}
  const demands: Partial<Record<Bank, number>> = {}
  for (const bank of BANKS) {
    const plots = parts.filter((part) => part.bank === bank).map(({ plot }) => plot)
    const needed = cellsFor(bank, plots, 0, streetAt, random, config).sort((a, b) => b.demand - a.demand)
    if (needed.length === 0) continue
    cells[bank] = needed
    // One cell has no neighbors, so it needs no street.
    const land = needed.length === 1 ? needed[0]!.demand : landWithStreets(needed, streetAt(0))
    demands[bank] = land * BANK_RESERVE
  }

  const { site, outlines, center, toWorld } = createSite(demands, seed, style, config)
  const outlineOf = (plan: Polygon): Polygon => withPoints(plan, config.land.pointEvery).map(toWorld)

  const districts: LandDistrict[] = []
  const blocks: LandBlock[] = []
  const seats: Record<string, string> = {}

  const middles = new Map(BANKS.map((bank) => [bank, centerOf(outlines[bank] ?? [])]))

  /** Cuts the land in two until every cell has its own piece. */
  function divide(land: Polygon, needed: Cell[], level: number, bank: Bank, parentId: string | null): void {
    // Buildings of these cells get no seat; they find a place later.
    if (areaOf(land) < config.land.minPieceArea) return
    const [only] = needed
    if (!only) return
    if (needed.length === 1) {
      settle(land, only, level, bank, parentId)
      return
    }
    const total = needed.reduce((sum, { demand }) => sum + demand, 0)
    let first = only.demand
    let count = 1
    while (count < needed.length - 1 && first + needed[count]!.demand / 2 < total / 2) {
      first += needed[count]!.demand
      count += 1
    }
    const groups = [needed.slice(0, count), needed.slice(count)] as const
    const withTownHall = groups.findIndex((cells) => cells.some(hasTownHall))
    const [a, b] = cut(land, first / total, level, withTownHall, middles.get(bank)!)
    divide(a, groups[0], level, bank, parentId)
    divide(b, groups[1], level, bank, parentId)
  }

  function settle(land: Polygon, cell: Cell, level: number, bank: Bank, parentId: string | null): void {
    if (cell.type !== 'district') {
      blocks.push({ id: cell.id, districtId: parentId, bank, kind: cell.type, outline: outlineOf(land) })
      if (cell.type === 'block') for (const { id } of cell.buildings) seats[id] = cell.id
      return
    }
    districts.push({ id: cell.id, parentId, level, outline: outlineOf(land) })
    // A narrow edge keeps the streets of neighbors apart; a tiny district has no land for it.
    const inner = inset(land, streetAt(level + 1) * 0.35)
    divide(inner.length > 0 ? inner : land, slightlyShuffled(cell.cells, random), level + 1, bank, cell.id)
  }

  /**
   * Two parts with a street between them; the first one gets the given share.
   * The part with the town hall, if there is one, is on the side of the cut that is nearer to the middle of the bank.
   */
  function cut(land: Polygon, share: number, level: number, withTownHall: number, middle: Point): [Polygon, Polygon] {
    const isAvenue = style === 'avenues' && level <= 2
    // Both ways use the same direction, so a town hall does not change the other random choices.
    let direction: number | null = null
    const partsFor = (before: number): [Polygon, Polygon] => {
      const { normal, offset } =
        (isAvenue ? avenueCut(land, center, before) : null) ??
        cutAcross(land, (direction ??= regularDirection(land, level)), before)
      const half = streetAt(level) / 2
      return [clip(land, normal, offset - half), clip(land, { x: -normal.x, z: -normal.z }, -offset - half)]
    }
    const usual = partsFor(share)
    if (withTownHall < 0) return usual
    const [second, first] = partsFor(1 - share)
    const swapped: [Polygon, Polygon] = [first, second]
    const distanceOf = (parts: [Polygon, Polygon]): number => distanceToOutline(parts[withTownHall]!, middle)
    return distanceOf(swapped) < distanceOf(usual) ? swapped : usual
  }

  function regularDirection(land: Polygon, level: number): number {
    const { angle, aspect } = longestAxis(land)
    // Large streets of a port go along the shore and across it.
    if (style === 'port' && level <= 1 && aspect < 2.2) {
      return Math.round(angle / (Math.PI / 2)) * (Math.PI / 2) + jitter(0.1)
    }
    return angle + jitter(settings.jitter)
  }

  for (const bank of BANKS) divide(outlines[bank] ?? [], cells[bank] ?? [], 0, bank, null)

  const banks = BANKS.flatMap((bank) => {
    const outline = outlines[bank]
    return outline ? [{ bank, outline: outlineOf(outline) }] : []
  })
  blocks.push(...suburbsAround(banks, site, config))
  return { site, districts, blocks, seats }
}

/** Districts and blocks for the contents of one district, or for the volumes of one bank. */
function cellsFor(
  parentId: string,
  plots: Plot[],
  level: number,
  streetAt: (level: number) => number,
  random: Random,
  config: Config
): Cell[] {
  const { land } = config
  const buildings = plots
    .filter((plot) => plot.type === 'building')
    .filter(({ special }) => special === null)
    .sort((a, b) => b.info.size - a.info.size || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const cells: Cell[] = []
  for (const plot of plots) {
    if (plot.type === 'building') {
      if (plot.special === null) continue
      const { width, depth } = specialLotOf(plot.special, plot, config)
      const demand = (Math.max(width, depth) + land.specialMargin) ** 2 * land.specialSpareLand
      cells.push({ type: 'block', id: `${plot.id}|block`, demand, buildings: [plot] })
      continue
    }
    const inside = cellsFor(plot.id, plot.children, level + 1, streetAt, random, config)
    // An empty drive needs no land.
    if (inside.length === 0) continue
    const count = inside.reduce((sum, cell) => sum + buildingsIn(cell), 0)
    if (count >= land.parkFrom) {
      const demand = Math.max(land.minParkLand, landWithStreets(inside, streetAt(level + 1)) * land.parkShare)
      inside.push({ type: 'park', id: `${plot.id}|park`, demand })
    }
    const demand = landWithStreets(inside, streetAt(level + 1)) * DISTRICT_RESERVE
    cells.push({ type: 'district', id: plot.id, demand, buildings: count, cells: inside })
  }

  if (buildings.length > 0) {
    const perBlock =
      land.minBlockBuildings + Math.floor(random() * (land.maxBlockBuildings - land.minBlockBuildings + 1))
    const count = Math.max(1, Math.round(buildings.length / perBlock))
    for (let i = 0; i < count; i += 1) {
      const group = buildings.slice(
        Math.ceil((i * buildings.length) / count),
        Math.ceil(((i + 1) * buildings.length) / count)
      )
      const demand = group.reduce(
        (sum, { info }) => sum + (footprintFor(info.size, config) + land.buildingMargin) ** 2 * land.spareLand,
        land.blockLand
      )
      cells.push({ type: 'block', id: `${parentId}|block${i}`, demand, buildings: group })
    }
  }
  return cells
}

function hasTownHall(cell: Cell): boolean {
  if (cell.type === 'park') return false
  if (cell.type === 'district') return cell.cells.some(hasTownHall)
  return cell.buildings.some(({ special }) => special === 'townHall')
}

function buildingsIn(cell: Cell): number {
  if (cell.type === 'park') return 0
  return cell.type === 'block' ? cell.buildings.length : cell.buildings
}

function landWithStreets(cells: Cell[], street: number): number {
  return cells.reduce((sum, { demand }) => sum + (Math.sqrt(demand) + street) ** 2, 0)
}

/** Large and small neighbors mix, but not completely. */
function slightlyShuffled(cells: Cell[], random: Random): Cell[] {
  const result = [...cells]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    if (random() < 0.5) [result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

interface Cut {
  normal: Point
  offset: number
}

/** A straight cut across the given direction that leaves `share` of the area before it. */
function cutAcross(land: Polygon, direction: number, share: number): Cut {
  const normal = { x: Math.cos(direction), z: Math.sin(direction) }
  const wanted = areaOf(land) * share
  const positions = land.map(({ x, z }) => x * normal.x + z * normal.z)
  let low = Math.min(...positions)
  let high = Math.max(...positions)
  for (let i = 0; i < BISECTIONS; i += 1) {
    const middle = (low + high) / 2
    if (areaOf(clip(land, normal, middle)) > wanted) high = middle
    else low = middle
  }
  return { normal, offset: (low + high) / 2 }
}

/** Avenues: wide land is cut by a ray from the plaza, deep land by a street across the rays. */
function avenueCut(land: Polygon, center: Point, share: number): Cut | null {
  const middle = centerOf(land)
  const distance = Math.hypot(middle.x - center.x, middle.z - center.z)
  if (distance < 1) return null
  const direction = Math.atan2(middle.z - center.z, middle.x - center.x)
  // The plaza is inside: cut through it, along the line to the middle.
  if (contains(land, center)) return cutAcross(land, direction + Math.PI / 2, share)

  const turns = land.map(({ x, z }) => {
    const turn = Math.atan2(z - center.z, x - center.x) - direction
    return Math.atan2(Math.sin(turn), Math.cos(turn))
  })
  const distances = land.map(({ x, z }) => Math.hypot(x - center.x, z - center.z))
  const depth = Math.max(...distances) - Math.min(...distances)
  let low = Math.min(...turns)
  let high = Math.max(...turns)
  if ((high - low) * distance <= depth * 0.95) return cutAcross(land, direction, share)

  const wanted = areaOf(land) * share
  const rayAt = (turn: number): Cut => {
    const normal = { x: -Math.sin(direction + turn), z: Math.cos(direction + turn) }
    return { normal, offset: center.x * normal.x + center.z * normal.z }
  }
  for (let i = 0; i < BISECTIONS; i += 1) {
    const { normal, offset } = rayAt((low + high) / 2)
    if (areaOf(clip(land, normal, offset)) > wanted) high = (low + high) / 2
    else low = (low + high) / 2
  }
  return rayAt((low + high) / 2)
}

/** Belts of spare blocks outside the city, on dry land of the same bank. */
function suburbsAround(banks: { bank: Bank; outline: Polygon }[], site: Site, config: Config): LandBlock[] {
  const { belts, gap, depth, width, street, riverMargin, shoreMargin } = config.land.suburbs
  const suburbs: LandBlock[] = []
  for (const { bank, outline } of banks) {
    const side = riverSide(site, centerOf(outline))
    for (let belt = 0; belt < belts; belt += 1) {
      const from = gap + belt * (depth + gap)
      piecesOfBelt(outline, from, depth, width, street).forEach((piece, index) => {
        const block = withPoints(piece, config.land.pointEvery)
        const isDry = block.every(
          (point) => riverDistance(site, point) >= riverMargin && shoreDistance(site, point) >= shoreMargin
        )
        if (!isDry || riverSide(site, centerOf(block)) !== side) return
        if (banks.some((other) => polygonsOverlap(block, other.outline))) return
        if (suburbs.some((other) => polygonsOverlap(block, other.outline))) return
        const id = `${bank}|suburb${belt}-${index}`
        suburbs.push({ id, districtId: null, bank, kind: 'suburb', outline: block })
      })
    }
  }
  return suburbs
}

/** Four-sided pieces of equal width around an outline, `from` units away from it. */
function piecesOfBelt(outline: Polygon, from: number, depth: number, width: number, street: number): Polygon[] {
  const points = outline.filter((point, index) => {
    const next = outline[(index + 1) % outline.length]!
    return Math.hypot(next.x - point.x, next.z - point.z) > 0.01
  })
  const direction = Math.sign(signedArea(points))
  const ring = points.map((point, index) => {
    const before = points[(index + points.length - 1) % points.length]!
    const after = points[(index + 1) % points.length]!
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1
    const out = {
      x: (direction * (after.z - before.z)) / length,
      z: (-direction * (after.x - before.x)) / length
    }
    return { x: point.x + out.x * from, z: point.z + out.z * from, out }
  })

  const lengths = ring.map((point, index) => {
    const next = ring[(index + 1) % ring.length]!
    return Math.hypot(next.x - point.x, next.z - point.z)
  })
  const total = lengths.reduce((sum, length) => sum + length, 0)

  /** The inner and the outer corner at a distance along the ring. */
  function cornersAt(distance: number): [Point, Point] {
    let left = ((distance % total) + total) % total
    let index = 0
    while (index < ring.length - 1 && left > lengths[index]!) {
      left -= lengths[index]!
      index += 1
    }
    const a = ring[index]!
    const b = ring[(index + 1) % ring.length]!
    const share = left / (lengths[index]! || 1)
    const inner = { x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share }
    const out = { x: a.out.x + (b.out.x - a.out.x) * share, z: a.out.z + (b.out.z - a.out.z) * share }
    const length = Math.hypot(out.x, out.z) || 1
    return [inner, { x: inner.x + (out.x / length) * depth, z: inner.z + (out.z / length) * depth }]
  }

  // At least eight pieces, so that they go around a tiny city instead of through it.
  const count = Math.max(8, Math.round(total / (width + street)))
  return Array.from({ length: count }, (_, i) => {
    const [innerA, outerA] = cornersAt((i * total) / count + street / 2)
    const [innerB, outerB] = cornersAt(((i + 1) * total) / count - street / 2)
    return [innerA, innerB, outerB, outerA]
  })
}

/** Adds points to long sides. */
function withPoints(polygon: Polygon, every: number): Polygon {
  return polygon.flatMap((a, index) => {
    const b = polygon[(index + 1) % polygon.length]!
    const parts = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / every))
    return Array.from({ length: parts }, (_, i) => ({
      x: a.x + ((b.x - a.x) * i) / parts,
      z: a.z + ((b.z - a.z) * i) / parts
    }))
  })
}
