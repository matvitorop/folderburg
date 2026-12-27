import type { Config } from '../shared/config'
import type { Building, City, District, Plot, Rect } from '../shared/types'

/** A plot with a known size; its position is relative to the parent district. */
interface Block {
  plot: Plot
  x: number
  z: number
  width: number
  depth: number
  children: Block[]
}

const MIB = 1024 ** 2
/** Rounding must not reject a corner that is exactly one street away. */
const TOLERANCE = 1e-6

export function heightFor(bytes: number): number {
  return 1 + 2 * Math.log2(1 + bytes / MIB)
}

/** The side of a square building. */
export function footprintFor(bytes: number, config: Config): number {
  return Math.min(config.maxFootprint, config.minFootprint + 0.7 * Math.log2(1 + bytes / MIB))
}

/** Builds the city from the buildings up: every district is only as big as its contents. */
export function layoutCity(volumes: Plot[], config: Config): City {
  const inhabited = volumes.filter(hasBuildings)
  if (inhabited.length === 0) return { width: 0, depth: 0, districts: [], buildings: [] }

  const blocks = inhabited.map((plot) => measure(plot, 0, config))
  const size = pack(blocks, streetWidth(0, config))

  const districts: District[] = []
  const buildings: Building[] = []
  /** Turns positions inside the parent into positions on the map. */
  function place(block: Block, level: number, parentX: number, parentZ: number): void {
    const { plot, width, depth } = block
    const rect: Rect = { x: parentX + block.x, z: parentZ + block.z, width, depth }
    if (plot.type === 'building') {
      buildings.push({ id: plot.id, kind: plot.kind, rect, height: heightFor(plot.info.size), info: plot.info })
      return
    }
    districts.push({ id: plot.id, level, rect, info: plot.info })
    for (const child of block.children) place(child, level + 1, rect.x, rect.z)
  }
  for (const block of blocks) place(block, 0, 0, 0)
  return { ...size, districts, buildings }
}

function hasBuildings(plot: Plot): boolean {
  return plot.type === 'building' || plot.children.some(hasBuildings)
}

function streetWidth(level: number, config: Config): number {
  return config.streetWidths[level] ?? config.deepStreetWidth
}

function measure(plot: Plot, level: number, config: Config): Block {
  if (plot.type === 'building') {
    const side = footprintFor(plot.info.size, config)
    return { plot, x: 0, z: 0, width: side, depth: side, children: [] }
  }
  const children = plot.children.map((child) => measure(child, level + 1, config))
  return { plot, x: 0, z: 0, ...pack(children, streetWidth(level + 1, config)), children }
}

/** Positions the blocks compactly, a street apart, and returns the size of the land they need. */
function pack(blocks: Block[], gap: number): { width: number; depth: number } {
  const placed: Block[] = []
  let width = 0
  let depth = 0
  for (const block of [...blocks].sort(largestFirst)) {
    const corners = [
      { x: 0, z: 0 },
      ...placed.flatMap((p) => [
        { x: p.x + p.width + gap, z: p.z },
        { x: p.x, z: p.z + p.depth + gap },
        { x: p.x + p.width + gap, z: 0 },
        { x: 0, z: p.z + p.depth + gap }
      ])
    ]
    let best: { x: number; z: number; score: number[] } | null = null
    for (const { x, z } of corners) {
      const newWidth = Math.max(width, x + block.width)
      const newDepth = Math.max(depth, z + block.depth)
      const score = [Math.max(newWidth, newDepth), newWidth * newDepth, z, x]
      if (best && compare(score, best.score) >= 0) continue
      if (placed.some((p) => tooClose(p, { x, z, width: block.width, depth: block.depth }, gap))) continue
      best = { x, z, score }
    }
    // The corner beyond the farthest block is always free, so there is always a best one.
    if (!best) throw new Error('No free corner for a block')
    block.x = best.x
    block.z = best.z
    width = Math.max(width, block.x + block.width)
    depth = Math.max(depth, block.z + block.depth)
    placed.push(block)
  }
  for (const block of blocks) {
    block.x += gap
    block.z += gap
  }
  return { width: width + 2 * gap, depth: depth + 2 * gap }
}

function largestFirst(a: Block, b: Block): number {
  const bySize =
    Math.max(b.width, b.depth) - Math.max(a.width, a.depth) || b.width * b.depth - a.width * a.depth
  if (bySize !== 0) return bySize
  // Plain string comparison: localeCompare depends on the system language.
  return a.plot.id < b.plot.id ? -1 : a.plot.id > b.plot.id ? 1 : 0
}

/** Compares lists of the same length, the first difference decides. */
function compare(a: number[], b: number[]): number {
  for (const [index, value] of a.entries()) {
    const difference = value - (b[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

function tooClose(a: Rect, b: Rect, gap: number): boolean {
  const distance = gap - TOLERANCE
  return (
    a.x < b.x + b.width + distance &&
    b.x < a.x + a.width + distance &&
    a.z < b.z + b.depth + distance &&
    b.z < a.z + a.depth + distance
  )
}
