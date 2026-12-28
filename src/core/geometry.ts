/** A point on the ground. */
export interface Point {
  x: number
  z: number
}

/** Corners in order, in either direction; the last one is connected to the first. */
export type Polygon = readonly Point[]

export interface TurnedRect {
  /** The center. */
  x: number
  z: number
  width: number
  depth: number
  /** Direction of the width: from +x towards +z, the same as the angle of longestAxis. */
  turn: number
}

export interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Hides rounding errors; far below anything visible. */
const EPSILON = 1e-9

export function areaOf(polygon: Polygon): number {
  return Math.abs(signedArea(polygon))
}

/** The center of mass. */
export function centerOf(polygon: Polygon): Point {
  const area = signedArea(polygon)
  if (Math.abs(area) < EPSILON) {
    return {
      x: polygon.reduce((sum, { x }) => sum + x, 0) / polygon.length,
      z: polygon.reduce((sum, { z }) => sum + z, 0) / polygon.length
    }
  }
  let x = 0
  let z = 0
  for (const [a, b] of edgesOf(polygon)) {
    const cross = a.x * b.z - b.x * a.z
    x += (a.x + b.x) * cross
    z += (a.z + b.z) * cross
  }
  return { x: x / (6 * area), z: z / (6 * area) }
}

/** Works for concave polygons too. A point exactly on the edge may be on either side. */
export function contains(polygon: Polygon, point: Point): boolean {
  let inside = false
  // Without edgesOf: this runs millions of times when lots are searched.
  let a = polygon.at(-1)
  if (!a) return false
  for (const b of polygon) {
    // Count the edges that a ray towards +x crosses.
    if (a.z > point.z !== b.z > point.z) {
      if (point.x < a.x + ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z)) inside = !inside
    }
    a = b
  }
  return inside
}

/** From a point to the nearest side; 0 inside, Infinity when there is no polygon. */
export function distanceToOutline(polygon: Polygon, point: Point): number {
  if (contains(polygon, point)) return 0
  let nearest = Infinity
  for (const [a, b] of edgesOf(polygon)) {
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const along = ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz || 1)
    const share = Math.min(1, Math.max(0, along))
    nearest = Math.min(nearest, Math.hypot(point.x - a.x - dx * share, point.z - a.z - dz * share))
  }
  return nearest
}

/** Keeps the part of a convex polygon where normal·p ≤ offset; [] when it has no area. */
export function clip(polygon: Polygon, normal: Point, offset: number): Polygon {
  const kept: Point[] = []
  for (const [a, b] of edgesOf(polygon)) {
    const beyondA = a.x * normal.x + a.z * normal.z - offset
    const beyondB = b.x * normal.x + b.z * normal.z - offset
    if (beyondA <= 0) kept.push(a)
    if (beyondA * beyondB < 0) {
      const share = beyondA / (beyondA - beyondB)
      kept.push({ x: a.x + (b.x - a.x) * share, z: a.z + (b.z - a.z) * share })
    }
  }
  return areaOf(kept) < EPSILON ? [] : kept
}

/** Moves every side of a convex polygon inwards; [] when nothing is left. */
export function inset(polygon: Polygon, distance: number): Polygon {
  const direction = Math.sign(signedArea(polygon))
  let result = polygon
  for (const [a, b] of edgesOf(polygon)) {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < EPSILON) continue
    const outwards = {
      x: (direction * (b.z - a.z)) / length,
      z: (-direction * (b.x - a.x)) / length
    }
    result = clip(result, outwards, a.x * outwards.x + a.z * outwards.z - distance)
  }
  return result
}

/**
 * The long side of the smallest rectangle around the polygon.
 * The angle is from -90° (not included) to 90°; the aspect is long side : short side.
 */
export function longestAxis(polygon: Polygon): { angle: number; aspect: number } {
  let smallest = Infinity
  let angle = 0
  let aspect = 1
  // One side of the smallest rectangle always lies along a side of the polygon.
  for (const [a, b] of edgesOf(polygon)) {
    if (Math.hypot(b.x - a.x, b.z - a.z) < EPSILON) continue
    const along = Math.atan2(b.z - a.z, b.x - a.x)
    const length = extentAlong(polygon, along)
    const width = extentAlong(polygon, along + Math.PI / 2)
    if (length * width >= smallest) continue
    smallest = length * width
    angle = length >= width ? along : along + Math.PI / 2
    aspect = Math.max(length, width) / Math.min(length, width)
  }
  // An axis has no direction: opposite angles are the same axis.
  while (angle > Math.PI / 2 + EPSILON) angle -= Math.PI
  while (angle <= -Math.PI / 2 + EPSILON) angle += Math.PI
  return { angle, aspect }
}

/** `margin` moves every side outwards. */
export function cornersOf({ x, z, width, depth, turn }: TurnedRect, margin = 0): Point[] {
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const right = width / 2 + margin
  const front = depth / 2 + margin
  const corner = (u: number, v: number): Point => ({ x: x + u * cos - v * sin, z: z + u * sin + v * cos })
  return [corner(right, front), corner(-right, front), corner(-right, -front), corner(right, -front)]
}

/** True when the rectangles are closer than `gap`. Rectangles that only touch do not overlap. */
export function rectsOverlap(a: TurnedRect, b: TurnedRect, gap = 0): boolean {
  // Two rectangles are apart only if they are apart along a side of one of them.
  for (const angle of [a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2]) {
    const distance = Math.abs((b.x - a.x) * Math.cos(angle) + (b.z - a.z) * Math.sin(angle))
    if (distance - halfExtent(a, angle) - halfExtent(b, angle) >= gap - EPSILON) return false
  }
  return true
}

/** True when the polygons share some area, also when one is inside the other. */
export function polygonsOverlap(a: Polygon, b: Polygon): boolean {
  const [first, second] = [a[0], b[0]]
  if (!first || !second || boxesApart(a, b)) return false
  if (contains(a, second) || contains(b, first)) return true
  const edges = edgesOf(b)
  return edgesOf(a).some(([p, q]) => edges.some(([r, s]) => crosses(p, q, r, s)))
}

/** Positive when the corners go from +x towards +z. */
export function signedArea(polygon: Polygon): number {
  let doubled = 0
  for (const [a, b] of edgesOf(polygon)) doubled += a.x * b.z - b.x * a.z
  return doubled / 2
}

function edgesOf(polygon: Polygon): [Point, Point][] {
  return polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length] ?? point])
}

function extentAlong(polygon: Polygon, angle: number): number {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const positions = polygon.map(({ x, z }) => x * cos + z * sin)
  return Math.max(...positions) - Math.min(...positions)
}

/** How far a rectangle reaches from its center in the given direction. */
function halfExtent({ width, depth, turn }: TurnedRect, angle: number): number {
  return (width * Math.abs(Math.cos(angle - turn)) + depth * Math.abs(Math.sin(angle - turn))) / 2
}

function boxesApart(a: Polygon, b: Polygon): boolean {
  const [first, second] = [boxOf(a), boxOf(b)]
  return (
    first.maxX <= second.minX || second.maxX <= first.minX || first.maxZ <= second.minZ || second.maxZ <= first.minZ
  )
}

/** The smallest box with sides along the axes. */
export function boxOf(points: readonly Point[]): Box {
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const { x, z } of points) {
    box.minX = Math.min(box.minX, x)
    box.maxX = Math.max(box.maxX, x)
    box.minZ = Math.min(box.minZ, z)
    box.maxZ = Math.max(box.maxZ, z)
  }
  return box
}

/** True when the segments pq and rs cross; touching ends do not count. */
function crosses(p: Point, q: Point, r: Point, s: Point): boolean {
  const sideOf = (from: Point, to: Point, point: Point): number =>
    (to.x - from.x) * (point.z - from.z) - (to.z - from.z) * (point.x - from.x)
  return sideOf(p, q, r) * sideOf(p, q, s) < 0 && sideOf(r, s, p) * sideOf(r, s, q) < 0
}
