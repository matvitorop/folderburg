import { createRandom } from '../../src/core/random'
import { config } from '../../src/shared/config'
import type { Bank, Plot, SpecialId } from '../../src/shared/types'

/** Buildings on the system bank (0: no system drive) and on every user drive. */
export type Counts = readonly [system: number, user: readonly number[]]

export interface CityPart {
  bank: Bank
  plot: Plot
}

type District = Extract<Plot, { type: 'district' }>
type BuildingPlot = Extract<Plot, { type: 'building' }>

const MAX_DEPTH = 9

/**
 * Plots of a made-up computer: a few huge folders, many small ones, uneven nesting.
 * `specials` buildings become special places; the rest is the same as without them.
 */
export function makeCity(seed: number, [system, user]: Counts, specials = 0): CityPart[] {
  const random = createRandom(seed)

  function building(id: string): Plot {
    // From about 3 KB to 70 GB, small ones are much more frequent.
    const size = Math.round(Math.exp(8 + random() * random() * 17))
    const fileCount = 1 + Math.floor(random() * 200)
    const info = infoFor(id, size, fileCount)
    return { type: 'building', id, kind: 'folder', info, special: null, windows: fileCount, projects: 0 }
  }

  function district(id: string, buildings: number, depth: number): District {
    const count = Math.min(buildings, 3 + Math.floor(random() * random() * 55))
    const children: Plot[] = []
    let left = buildings
    for (let i = 0; i < count; i += 1) {
      const others = count - i - 1
      const share = others === 0 ? left : Math.min(left - others, 1 + Math.floor(random() * random() * left))
      left -= share
      const childId = `${id}\\folder${i}`
      children.push(share <= 1 || depth >= MAX_DEPTH ? building(childId) : district(childId, share, depth + 1))
    }
    const size = children.reduce((sum, child) => sum + child.info.size, 0)
    const fileCount = children.reduce((sum, child) => sum + child.info.fileCount, 0)
    return { type: 'district', id, info: infoFor(id, size, fileCount), children }
  }

  const parts: CityPart[] = []
  if (system > 0) parts.push({ bank: 'system', plot: district('FAKE0|system|C:', system, 0) })
  user.forEach((buildings, index) => {
    const letter = String.fromCharCode('D'.charCodeAt(0) + index)
    parts.push({ bank: 'user', plot: district(`FAKE${index + 1}|${letter}:`, buildings, 0) })
  })
  markSpecials(parts, specials, createRandom(~seed))
  return parts
}

function markSpecials(parts: CityPart[], count: number, random: () => number): void {
  const ids = Object.keys(config.specials) as SpecialId[]
  const ordinary = parts.flatMap(({ plot }) => buildingsOf(plot))
  for (let i = 0; i < count && ordinary.length > 0; i += 1) {
    const [building] = ordinary.splice(Math.floor(random() * ordinary.length), 1)
    building!.special = ids[Math.floor(random() * ids.length)]!
  }
}

/** All buildings of a plot, at any depth. */
export function buildingsOf(plot: Plot): BuildingPlot[] {
  return plot.type === 'building' ? [plot] : plot.children.flatMap(buildingsOf)
}

function infoFor(id: string, size: number, fileCount: number): Plot['info'] {
  const path = id.slice(id.lastIndexOf('|') + 1)
  const name = path.slice(path.lastIndexOf('\\') + 1)
  return { name, path, size, fileCount, createdMs: 1000, modifiedMs: 2000, denied: false }
}
