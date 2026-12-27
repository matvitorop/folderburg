import { isPossibleDate } from '../shared/dates'

const UNITS = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']
const UNKNOWN = 'невідомо'

export function formatBytes(bytes: number): string {
  let value = bytes
  let unit = 0
  // Compares the rounded value, so that 1023,99 КБ becomes 1 МБ and not 1024 КБ.
  while (roundToTenth(value) >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${roundToTenth(value).toLocaleString('uk-UA')} ${UNITS[unit]}`
}

export function formatDate(ms: number, nowMs: number): string {
  if (!isPossibleDate(ms, nowMs)) return UNKNOWN
  const date = new Date(ms)
  const twoDigits = (value: number): string => String(value).padStart(2, '0')
  return `${twoDigits(date.getDate())}.${twoDigits(date.getMonth() + 1)}.${date.getFullYear()}`
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10
}
