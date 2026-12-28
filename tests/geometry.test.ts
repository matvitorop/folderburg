import { expect, test } from 'vitest'
import {
  areaOf,
  centerOf,
  clip,
  contains,
  cornersOf,
  distanceToOutline,
  inset,
  longestAxis,
  polygonsOverlap,
  rectsOverlap,
  type Point,
  type Polygon,
  type TurnedRect
} from '../src/core/geometry'

const at = (x: number, z: number): Point => ({ x, z })
const DEGREE = Math.PI / 180

/** 10 x 4, away from the origin. */
const RECT: Polygon = [at(2, 1), at(12, 1), at(12, 5), at(2, 5)]
const L_SHAPE: Polygon = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]

const reversed = (polygon: Polygon): Polygon => [...polygon].reverse()

/** From +x towards +z. */
const turned = (polygon: Polygon, angle: number): Polygon =>
  polygon.map(({ x, z }) =>
    at(x * Math.cos(angle) - z * Math.sin(angle), x * Math.sin(angle) + z * Math.cos(angle))
  )

const square = (x: number, z: number, side: number, turn = 0): TurnedRect => ({ x, z, width: side, depth: side, turn })

/** The same corners in any order. */
function expectCorners(actual: Polygon, expected: Polygon): void {
  expect(actual).toHaveLength(expected.length)
  for (const { x, z } of expected) {
    const nearest = Math.min(...actual.map((point) => Math.hypot(point.x - x, point.z - z)))
    expect(nearest, `corner ${x}, ${z}`).toBeLessThan(1e-9)
  }
}

test('measures the area', () => {
  expect(areaOf(RECT)).toBeCloseTo(40, 9)
  expect(areaOf(L_SHAPE)).toBeCloseTo(20, 9)
  expect(areaOf([])).toBe(0)
})

test('finds the center', () => {
  expect(centerOf(RECT).x).toBeCloseTo(7, 9)
  expect(centerOf(RECT).z).toBeCloseTo(3, 9)
  // 12 at (3, 1) and 8 at (1, 4).
  expect(centerOf(L_SHAPE).x).toBeCloseTo(2.2, 9)
  expect(centerOf(L_SHAPE).z).toBeCloseTo(2.2, 9)
})

test('the center of a polygon without area is still a point', () => {
  expect(centerOf([at(1, 1), at(3, 5)])).toEqual(at(2, 3))
})

test('knows what is inside a concave shape', () => {
  expect(contains(L_SHAPE, at(1, 5))).toBe(true)
  expect(contains(L_SHAPE, at(5, 1))).toBe(true)
  expect(contains(L_SHAPE, at(4, 4))).toBe(false)
  expect(contains(L_SHAPE, at(-1, 1))).toBe(false)
  expect(contains(L_SHAPE, at(7, 1))).toBe(false)
})

test('clips in half', () => {
  expectCorners(clip(RECT, at(1, 0), 7), [at(2, 1), at(7, 1), at(7, 5), at(2, 5)])
  expectCorners(clip(RECT, at(-1, 0), -7), [at(7, 1), at(12, 1), at(12, 5), at(7, 5)])
})

test('clips all or nothing when the line passes by', () => {
  expect(clip(RECT, at(1, 0), 100)).toEqual(RECT)
  expect(clip(RECT, at(1, 0), 0)).toEqual([])
  // The line only touches the left side.
  expect(clip(RECT, at(1, 0), 2)).toEqual([])
})

test('insets', () => {
  expectCorners(inset(RECT, 1), [at(3, 2), at(11, 2), at(11, 4), at(3, 4)])
  expect(areaOf(inset(RECT, 1))).toBeCloseTo(16, 9)
})

test('nothing is left when the inset is half the width or more', () => {
  expect(inset(RECT, 2)).toEqual([])
  expect(inset(RECT, 2.5)).toEqual([])
  expect(inset(RECT, 100)).toEqual([])
})

test('finds the longest axis', () => {
  expect(longestAxis(RECT).angle).toBeCloseTo(0, 9)
  expect(longestAxis(RECT).aspect).toBeCloseTo(2.5, 9)
  const inclined = longestAxis(turned(RECT, 30 * DEGREE))
  expect(inclined.angle).toBeCloseTo(30 * DEGREE, 9)
  expect(inclined.aspect).toBeCloseTo(2.5, 9)
})

test('the longest axis has one angle, not two opposite ones', () => {
  for (const degrees of [-89, -30, 0, 45, 90]) {
    for (const extra of [0, 180]) {
      const { angle } = longestAxis(turned(RECT, (degrees + extra) * DEGREE))
      expect(angle).toBeCloseTo(degrees * DEGREE, 9)
    }
  }
})

test('the order of the corners does not matter', () => {
  for (const polygon of [RECT, turned(RECT, 30 * DEGREE)]) {
    const other = reversed(polygon)
    expect(areaOf(other)).toBeCloseTo(areaOf(polygon), 9)
    expectCorners([centerOf(other)], [centerOf(polygon)])
    expect(contains(other, centerOf(polygon))).toBe(true)
    expectCorners(clip(other, at(1, 0), 6), clip(polygon, at(1, 0), 6))
    expectCorners(inset(other, 1), inset(polygon, 1))
    expect(longestAxis(other).angle).toBeCloseTo(longestAxis(polygon).angle, 9)
    expect(longestAxis(other).aspect).toBeCloseTo(longestAxis(polygon).aspect, 9)
  }
})

test('finds the corners of a turned rectangle', () => {
  const rect: TurnedRect = { x: 7, z: 3, width: 10, depth: 4, turn: 0 }
  expectCorners(cornersOf(rect), RECT)
  expectCorners(cornersOf(rect, 1), [at(1, 0), at(13, 0), at(13, 6), at(1, 6)])
  // The width turns from +x towards +z, like the angle of longestAxis.
  const inclined = cornersOf({ ...rect, turn: 30 * DEGREE })
  expect(longestAxis(inclined).angle).toBeCloseTo(30 * DEGREE, 9)
  expect(centerOf(inclined).x).toBeCloseTo(7, 9)
})

test('squares that touch do not overlap', () => {
  expect(rectsOverlap(square(0, 0, 2), square(2, 0, 2))).toBe(false)
  // The same pair turned together, where the numbers are not round.
  const turn = 30 * DEGREE
  const neighbor = square(2 * Math.cos(turn), 2 * Math.sin(turn), 2, turn)
  expect(rectsOverlap(square(0, 0, 2, turn), neighbor)).toBe(false)
})

test('squares overlap', () => {
  expect(rectsOverlap(square(0, 0, 2), square(1.9, 0, 2))).toBe(true)
  expect(rectsOverlap(square(0, 0, 10), square(1, 1, 1))).toBe(true)
})

test('squares overlap only because one is turned', () => {
  expect(rectsOverlap(square(0, 0, 2), square(2.2, 0, 2))).toBe(false)
  expect(rectsOverlap(square(0, 0, 2), square(2.2, 0, 2, 45 * DEGREE))).toBe(true)
  expect(rectsOverlap(square(2.2, 0, 2, 45 * DEGREE), square(0, 0, 2))).toBe(true)
})

test('a turned square is separated along its own side', () => {
  // The boxes around them overlap, the squares do not.
  expect(rectsOverlap(square(0, 0, 2), square(1.9, 1.9, 2, 45 * DEGREE))).toBe(false)
  expect(rectsOverlap(square(1.9, 1.9, 2, 45 * DEGREE), square(0, 0, 2))).toBe(false)
})

test('keeps a gap between rectangles', () => {
  expect(rectsOverlap(square(0, 0, 2), square(2.5, 0, 2), 0.55)).toBe(true)
  expect(rectsOverlap(square(0, 0, 2), square(2.55, 0, 2), 0.55)).toBe(false)
})

test('polygons overlap when they cross or one is inside the other', () => {
  const moved = (x: number, z: number): Polygon => RECT.map((point) => at(point.x + x, point.z + z))
  expect(polygonsOverlap(RECT, moved(9, 3))).toBe(true)
  expect(polygonsOverlap(RECT, moved(11, 0))).toBe(false)
  // A cross: no corner of one is inside the other.
  expect(polygonsOverlap(RECT, [at(6, -5), at(8, -5), at(8, 10), at(6, 10)])).toBe(true)
  const inner = [at(4, 2), at(5, 2), at(5, 3)]
  expect(polygonsOverlap(RECT, inner)).toBe(true)
  expect(polygonsOverlap(inner, RECT)).toBe(true)
  // Inside the notch of the L shape, but not in the shape.
  expect(polygonsOverlap(L_SHAPE, [at(3, 3), at(5, 3), at(5, 5)])).toBe(false)
})

test('the distance to an outline is 0 inside it', () => {
  for (const rect of [RECT, reversed(RECT)]) {
    expect(distanceToOutline(rect, at(5, 3))).toBe(0)
    expect(distanceToOutline(rect, at(5, 8))).toBeCloseTo(3)
    // The nearest point is a corner.
    expect(distanceToOutline(rect, at(15, 9))).toBeCloseTo(5)
  }
  expect(distanceToOutline([], at(0, 0))).toBe(Infinity)
})
