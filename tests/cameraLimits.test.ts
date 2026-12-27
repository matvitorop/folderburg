import { expect, test } from 'vitest'
import { clampTarget, distanceLimits, heightAbove } from '../src/renderer/cameraLimits'
import { config } from '../src/shared/config'

test('limits follow the city size', () => {
  expect(distanceLimits(1000, config)).toEqual({ min: 8, max: 1500 })
  // A tiny city can still be seen from a comfortable distance.
  expect(distanceLimits(10, config)).toEqual({ min: 8, max: 60 })
})

test('the target stays over the city', () => {
  const area = { minX: -50, maxX: 50, minZ: -20, maxZ: 20 }
  expect(clampTarget({ x: 900, z: 5 }, area)).toEqual({ x: 50, z: 5 })
  expect(clampTarget({ x: -900, z: -900 }, area)).toEqual({ x: -50, z: -20 })
  expect(clampTarget({ x: 12, z: -7 }, area)).toEqual({ x: 12, z: -7 })
})

test('the camera stays above the ground', () => {
  expect(heightAbove(100, 20, config)).toBe(100)
  expect(heightAbove(22, 20, config)).toBe(26)
  expect(heightAbove(-5, 20, config)).toBe(26)
})
