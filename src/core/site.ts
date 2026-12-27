import { config, type Config } from '../shared/config'
import type { Bank, CityStyle, Site } from '../shared/types'
import { areaOf, centerOf, clip, contains, inset, type Point, type Polygon } from './geometry'
import { createRandom } from './random'

/**
 * The city is planned with straight lines: the sea is at z = 0 and the river is a line.
 * `toWorld` bends the plan into curved streets, a winding river and a real shore.
 */
export interface SitePlan {
  site: Site
  /** Land of each bank in the plan; a bank without demand is missing. */
  outlines: Partial<Record<Bank, Polygon>>
  /** The plaza in the plan. */
  center: Point
  toWorld(point: Point): Point
}

const STYLES: readonly CityStyle[] = ['old', 'port', 'avenues']
const TAU = Math.PI * 2
const OUTLINE_POINTS = 36
/** The city of an empty computer: only its river and sea are visible. */
const EMPTY_AREA = 400
/** Halvings of a range: enough for a precision far below one unit. */
const BISECTIONS = 40

const RIVER_STEP = 14
/** The river comes from this far above the city. */
const RIVER_SOURCE = 1500
/** The river goes this far into the sea. */
const RIVER_MOUTH = 60
/** Beside the city the river turns to the sea by at most this angle per step. */
const RIVER_TURN = 0.05

/** Where the bay of a port is, and how wide. */
export const BAY = { x: 230, width: 260 } as const

/** The character of a new city, never the same as the previous one. */
export function styleFor(seed: number, previous?: CityStyle): CityStyle {
  const others = STYLES.filter((style) => style !== previous)
  return others[Math.floor(createRandom(seed)() * others.length)]!
}

/** Distance to the water of the river; negative in the water. */
export function riverDistance(site: Site, point: Point): number {
  return nearestOnRiver(site.river, point).distance - halfWidthAt(site.riverHalfWidth, point.z)
}

/** Distance to the sea along z; negative in the sea. */
export function shoreDistance({ seed, style }: Site, { x, z }: Point): number {
  return shoreAt(x, phasesOf(seed), config.styles[style].bay) - z
}

/** 1 or -1: the side of the river. */
export function riverSide(site: Site, point: Point): number {
  return nearestOnRiver(site.river, point).side
}

/** Chooses the shape of the city and the way of the river, so that every bank gets its land. */
export function createSite(
  demands: Partial<Record<Bank, number>>,
  seed: number,
  style: CityStyle,
  config: Config
): SitePlan {
  const settings = config.styles[style]
  const { riverMargin, shoreMargin } = config.land
  // Not the numbers that styleFor and phasesOf take from the same seed.
  const random = createRandom(~seed)
  const angle = ((random() * 2 - 1) * settings.river.maxAngleDegrees * Math.PI) / 180
  const across: Point = { x: Math.cos(angle), z: Math.sin(angle) }
  const systemSide = random() < 0.5 ? -1 : 1
  const wobble = [random() * TAU, random() * TAU] as const
  const bankOffset = settings.river.halfWidth + riverMargin

  const { system = 0, user = 0 } = demands
  const total = system + user || EMPTY_AREA
  const radiusZ = Math.sqrt(total / Math.PI / settings.proportion)

  /** A smooth convex shape; the shore cuts its lower end. */
  function shapeAt(scale: number): Polygon {
    const depth = radiusZ * scale
    const points = Array.from({ length: OUTLINE_POINTS }, (_, i): Point => {
      const turn = (i / OUTLINE_POINTS) * TAU
      // Weak and slow waves keep the shape convex.
      const radius = 1 + 0.05 * Math.sin(2 * turn + wobble[0]) + 0.03 * Math.sin(3 * turn + wobble[1])
      return {
        x: Math.cos(turn) * radius * depth * settings.proportion,
        z: (Math.sin(turn) * radius - 1) * depth
      }
    })
    return clip(points, { x: 0, z: 1 }, -shoreMargin)
  }

  /** The part of the shape on one side of a river at the given offset. */
  function sideOf(shape: Polygon, side: number, river: number): Polygon {
    return clip(shape, { x: -side * across.x, z: -side * across.z }, -side * river - bankOffset)
  }

  /** Where the river runs, so that the system bank gets its land; without two banks it passes by. */
  function riverOffsetIn(shape: Polygon): number {
    const positions = shape.map((point) => dot(point, across))
    let low = Math.min(...positions) - bankOffset
    let high = Math.max(...positions) + bankOffset
    if (!system) return systemSide > 0 ? high : low
    if (!user) return systemSide > 0 ? low : high
    for (let i = 0; i < BISECTIONS; i += 1) {
      const middle = (low + high) / 2
      if (areaOf(sideOf(shape, systemSide, middle)) > system === systemSide > 0) low = middle
      else high = middle
    }
    return (low + high) / 2
  }

  function isEnough(scale: number): boolean {
    const shape = shapeAt(scale)
    if (!system || !user) return areaOf(shape) >= total
    return areaOf(sideOf(shape, -systemSide, riverOffsetIn(shape))) >= user
  }

  // A small city loses most of its shape to the river and the shore, so there is no upper limit.
  let small = 0
  let large = 1
  while (!isEnough(large)) large *= 2
  for (let i = 0; i < BISECTIONS; i += 1) {
    const middle = (small + large) / 2
    if (isEnough(middle)) large = middle
    else small = middle
  }
  const shape = shapeAt(large)
  const riverOffset = riverOffsetIn(shape)

  const outlines: Partial<Record<Bank, Polygon>> = {}
  if (system) outlines.system = sideOf(shape, systemSide, riverOffset)
  if (user) outlines.user = sideOf(shape, -systemSide, riverOffset)
  const main = outlines.user ?? outlines.system ?? shape

  const phases = phasesOf(seed)
  const warp = createWarp({ settings, phases, across, riverOffset, bankOffset, shoreMargin })
  const river = createRiver(shape, across, riverOffset, warp, (x) => shoreAt(x, phases, settings.bay))
  const { halfWidth } = settings.river

  /** Bends near the mouth can push land into the river: move such points back to the bank. */
  function toWorld(point: Point): Point {
    const result = warp(point)
    for (let i = 0; i < 4; i += 1) {
      const nearest = nearestOnRiver(river, result)
      const missing = halfWidthAt(halfWidth, result.z) + config.land.minRiverMargin - nearest.distance
      if (missing <= 0) break
      result.x += nearest.away.x * missing
      result.z += nearest.away.z * missing
    }
    return result
  }

  const plazaRadius = Math.min(settings.plazaRadius, Math.sqrt(areaOf(main)) * config.land.maxPlazaShare)
  const center = plazaIn(main, style, across, riverOffset, plazaRadius)
  return {
    site: { seed, style, river, riverHalfWidth: halfWidth, center: toWorld(center), plazaRadius },
    outlines,
    center,
    toWorld
  }
}

/** old: closer to the river; port: closer to the sea; avenues: in the middle. */
function plazaIn(bank: Polygon, style: CityStyle, across: Point, riverOffset: number, radius: number): Point {
  const middle = centerOf(bank)
  const toRiver = riverOffset - dot(middle, across)
  const target: Point = {
    old: { x: middle.x + across.x * toRiver * 0.25, z: middle.z + across.z * toRiver * 0.25 },
    port: { x: middle.x, z: middle.z * 0.42 },
    avenues: middle
  }[style]
  const allowed = inset(bank, radius)
  // Go back to the middle until the whole plaza is inside the bank.
  for (let share = 1; share > 0; share -= 0.1) {
    const point = { x: mix(middle.x, target.x, share), z: mix(middle.z, target.z, share) }
    if (contains(allowed, point)) return point
  }
  return middle
}

function createWarp(options: {
  settings: Config['styles'][CityStyle]
  phases: number[]
  across: Point
  riverOffset: number
  bankOffset: number
  shoreMargin: number
}): (point: Point) => Point {
  const { settings, phases, across, riverOffset, bankOffset, shoreMargin } = options
  const { amplitude, length } = settings.warp
  const { river, bay } = settings
  const phase = (index: number): number => phases[index] ?? 0
  const along: Point = { x: -across.z, z: across.x }

  const wave = (a: number, b: number, first: number): number =>
    0.6 * Math.sin((a / length) * TAU * 0.8 + phase(first) + 1.3 * Math.sin((b / length) * TAU * 0.5 + phase(first + 1))) +
    0.4 * Math.sin((b / length) * TAU * 0.9 + phase(first + 2) + (a / length) * 2)
  const meander = (u: number): number =>
    river.meander * (Math.sin(u / river.length + phase(0)) + 0.35 * Math.sin((u / river.length) * 2.3 + phase(1)))

  return ({ x, z }) => {
    const fromRiver = Math.abs(dot({ x, z }, across) - riverOffset)
    // Streets are straight at the river and at the shore, so the banks and the waterfront stay clean.
    const bend = amplitude * smooth(0, 130, fromRiver - bankOffset) * smooth(0, 90, -z - shoreMargin)
    // The land near the river winds together with it.
    const shift = meander(dot({ x, z }, along)) * (1 - smooth(60, 420, fromRiver)) * smooth(0, 120, -z - 10)
    const worldX = x + bend * wave(x, z, 0) + across.x * shift
    const worldZ = z + bend * wave(z + 500, x, 3) + across.z * shift
    return { x: worldX, z: worldZ + shoreAt(worldX, phases, bay) * (1 - smooth(0, 330, -worldZ)) }
  }
}

/** Follows the line of the plan past the city, then turns to the sea. */
function createRiver(
  shape: Polygon,
  across: Point,
  riverOffset: number,
  warp: (point: Point) => Point,
  shore: (x: number) => number
): Point[] {
  const along: Point = { x: -across.z, z: across.x }
  const left = Math.min(...shape.map(({ x }) => x)) - 55
  const right = Math.max(...shape.map(({ x }) => x)) + 55
  const reachesSea = ({ x, z }: Point): boolean => z >= shore(x) + RIVER_MOUTH

  const river: Point[] = []
  const start = Math.min(...shape.map((point) => dot(point, along)))
  const end = Math.max(...shape.map((point) => dot(point, along)))
  for (let u = start - RIVER_SOURCE; ; u += RIVER_STEP) {
    const plan = { x: across.x * riverOffset + along.x * u, z: across.z * riverOffset + along.z * u }
    const point = warp(plan)
    river.push(point)
    if (reachesSea(point) || (u > end && (plan.x < left || plan.x > right))) break
  }

  let last = river.at(-1)!
  const before = river.at(-2) ?? last
  let direction = Math.atan2(last.z - before.z, last.x - before.x)
  while (!reachesSea(last)) {
    const turn = Math.PI / 2 - direction
    direction += Math.sign(turn) * Math.min(Math.abs(turn), RIVER_TURN)
    last = { x: last.x + Math.cos(direction) * RIVER_STEP, z: last.z + Math.sin(direction) * RIVER_STEP }
    river.push(last)
  }
  return river
}

/** Shifts of all the waves; they depend only on the seed. */
export function phasesOf(seed: number): number[] {
  const random = createRandom(seed)
  return Array.from({ length: 6 }, () => random() * TAU)
}

/** z of the shore. */
function shoreAt(x: number, phases: number[], bay: number): number {
  const waves = 7 * Math.sin(x / 70 + (phases[2] ?? 0)) + 4 * Math.sin(x / 27 + (phases[3] ?? 0))
  return waves - bay * Math.exp(-(((x - BAY.x) / BAY.width) ** 2)) + bay * 0.3
}

/** The river gets wider near its mouth. */
export function halfWidthAt(halfWidth: number, z: number): number {
  return halfWidth * (1 + 0.4 * smooth(-70, 0, z))
}

/** `away` is the direction from the river to the point. */
function nearestOnRiver(river: Point[], { x, z }: Point): { distance: number; side: number; away: Point } {
  let best = Infinity
  let side = 1
  // Plain numbers: this runs for every point of the city and every step of the river.
  let awayX = 0
  let awayZ = 0
  for (let i = 1; i < river.length; i += 1) {
    const a = river[i - 1]!
    const b = river[i]!
    const dx = b.x - a.x
    const dz = b.z - a.z
    const share = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
    const fromX = x - a.x - dx * share
    const fromZ = z - a.z - dz * share
    const squared = fromX * fromX + fromZ * fromZ
    if (squared >= best) continue
    best = squared
    side = dx * (z - a.z) - dz * (x - a.x) < 0 ? -1 : 1
    awayX = fromX
    awayZ = fromZ
  }
  const distance = Math.sqrt(best)
  return { distance, side, away: { x: awayX / (distance || 1), z: awayZ / (distance || 1) } }
}

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.z * b.z
}

function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share
}

/** 0 below `from`, 1 above `to`, smooth between them. */
export function smooth(from: number, to: number, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return share * share * (3 - 2 * share)
}
