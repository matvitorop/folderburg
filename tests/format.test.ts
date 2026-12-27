import { expect, test } from 'vitest'
import { formatBytes, formatDate } from '../src/renderer/format'

test('formats a size', () => {
  expect(formatBytes(0)).toBe('0 Б')
  expect(formatBytes(1536)).toBe('1,5 КБ')
  expect(formatBytes(9 * 1024 ** 3)).toBe('9 ГБ')
  // Rounds up to the next unit instead of showing 1024 КБ.
  expect(formatBytes(1024 ** 2 - 1)).toBe('1 МБ')
  expect(formatBytes(3 * 1024 ** 4)).toBe('3 ТБ')
})

test('formats a date, or says that it is unknown', () => {
  const now = new Date(2026, 11, 23).getTime()
  expect(formatDate(new Date(2025, 0, 5, 12).getTime(), now)).toBe('05.01.2025')
  expect(formatDate(new Date(1601, 0, 1).getTime(), now)).toBe('невідомо')
  expect(formatDate(0, now)).toBe('невідомо')
  expect(formatDate(now + 3 * 86_400_000, now)).toBe('невідомо')
  expect(formatDate(Number.NaN, now)).toBe('невідомо')
})
