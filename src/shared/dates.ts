import { config } from './config'

/** Windows sometimes reports impossible dates, such as 1601 or the future. */
export function isPossibleDate(ms: number, nowMs: number): boolean {
  if (!Number.isFinite(ms) || ms > nowMs + config.dates.maxFutureMs) return false
  return new Date(ms).getFullYear() >= config.dates.minYear
}
