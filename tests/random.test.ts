import { expect, test } from 'vitest'
import { createRandom, hashOf } from '../src/core/random'

const take = (random: () => number, count: number): number[] => Array.from({ length: count }, () => random())

test('the numbers of a seed are fixed', () => {
  // Another algorithm would build another city from the same seed.
  expect(take(createRandom(1), 3)).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522])
})

test('the same seed repeats, another seed does not', () => {
  expect(take(createRandom(7), 20)).toEqual(take(createRandom(7), 20))
  expect(take(createRandom(7), 20)).not.toEqual(take(createRandom(8), 20))
})

test('the numbers are spread evenly from 0 to 1, also with seed 0', () => {
  for (const seed of [0, 1, -5, 2 ** 32 - 1]) {
    const tenths = new Array<number>(10).fill(0)
    for (const value of take(createRandom(seed), 10_000)) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
      tenths[Math.floor(value * 10)]! += 1
    }
    for (const count of tenths) expect(Math.abs(count - 1000)).toBeLessThan(150)
  }
})

test('the hash of a text is fixed', () => {
  // Colors of buildings depend on it. The last one is above the signed 32-bit range.
  expect(hashOf('')).toBe(0)
  expect(hashOf('ab')).toBe(97 * 31 + 98)
  expect(hashOf('polygenelubricants')).toBe(2 ** 31)
})
