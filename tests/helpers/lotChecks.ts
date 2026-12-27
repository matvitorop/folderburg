import { cornersOf, rectsOverlap, type TurnedRect } from '../../src/core/geometry'
import { riverDistance, shoreDistance } from '../../src/core/site'
import type { Site } from '../../src/shared/types'

/** Pairs of lots that share some ground. */
export function overlappingLots(lots: Record<string, TurnedRect>): string[] {
  const reachOf = ({ width, depth }: TurnedRect): number => Math.hypot(width, depth) / 2
  const sorted = Object.entries(lots).sort(([, a], [, b]) => a.x - b.x)
  const widest = Math.max(0, ...sorted.map(([, lot]) => reachOf(lot)))
  const pairs: string[] = []
  // Only neighbors along x can overlap; without this there are millions of pairs.
  sorted.forEach(([id, lot], index) => {
    for (let i = index + 1; i < sorted.length && sorted[i]![1].x - lot.x < 2 * widest; i += 1) {
      const [otherId, other] = sorted[i]!
      if (rectsOverlap(lot, other)) pairs.push(`${id} and ${otherId}`)
    }
  })
  return pairs
}

/** Lots with a corner in the river or in the sea. */
export function wetLots(lots: Record<string, TurnedRect>, site: Site): string[] {
  return Object.entries(lots)
    .filter(([, lot]) => !cornersOf(lot).every((p) => riverDistance(site, p) > 0 && shoreDistance(site, p) > 0))
    .map(([id]) => id)
}
