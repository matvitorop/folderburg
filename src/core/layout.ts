import { hierarchy, treemap, type HierarchyRectangularNode } from 'd3-hierarchy'
import type { Config } from '../shared/config'
import type { Building, City, District, Plot, Rect } from '../shared/types'

type PlotNode = HierarchyRectangularNode<Plot | CityRoot>

/** Holds all volumes together; it is not a district itself. */
interface CityRoot {
  type: 'city'
  children: Plot[]
}

const MIB = 1024 ** 2
const DEEP_STREET_WIDTH = 1
const START_SIDE_FACTOR = 4
const SIDE_GROWTH = 1.25
const MAX_GROWTH_STEPS = 40

export function heightFor(bytes: number): number {
  return 1 + 2 * Math.log2(1 + bytes / MIB)
}

/** The share of land a building gets. */
export function footprintWeight(bytes: number): number {
  return 1 + Math.log2(1 + bytes / MIB) / 4
}

/** Places districts and buildings on a square map. */
export function layoutCity(volumes: Plot[], config: Config): City {
  const inhabited = volumes.filter(hasBuildings)
  if (inhabited.length === 0) return { side: 0, districts: [], buildings: [] }

  const city: CityRoot = { type: 'city', children: inhabited }
  const root = hierarchy<Plot | CityRoot>(city, (plot) =>
    plot.type === 'building' ? undefined : plot.children
  ).sum((plot) => (plot.type === 'building' ? footprintWeight(plot.info.size) : 0))

  // Volumes have depth 1 and level 0. The streets between volumes are as wide as inside them.
  const streetWidth = (node: PlotNode): number =>
    config.streetWidths[Math.max(0, node.depth - 1)] ?? DEEP_STREET_WIDTH
  const place = (side: number): PlotNode =>
    treemap<Plot | CityRoot>().size([side, side]).paddingOuter(streetWidth).paddingInner(streetWidth)(root)

  // Streets take a fixed width, so on a small map they leave no room for buildings.
  let side = Math.sqrt(root.value ?? 0) * START_SIDE_FACTOR
  let placed = place(side)
  for (let step = 0; step < MAX_GROWTH_STEPS && smallestSide(placed) < config.minBuildingSide; step += 1) {
    side *= SIDE_GROWTH
    placed = place(side)
  }

  const districts: District[] = []
  const buildings: Building[] = []
  placed.each((node) => {
    const plot = node.data
    if (plot.type === 'district') {
      districts.push({ id: plot.id, level: node.depth - 1, rect: rectOf(node), info: plot.info })
    } else if (plot.type === 'building') {
      buildings.push({
        id: plot.id,
        kind: plot.kind,
        rect: shrinkToCenter(rectOf(node), config.maxBuildingSide),
        height: heightFor(plot.info.size),
        info: plot.info
      })
    }
  })
  return { side, districts, buildings }
}

function hasBuildings(plot: Plot): boolean {
  return plot.type === 'building' || plot.children.some(hasBuildings)
}

function smallestSide(root: PlotNode): number {
  return root.leaves().reduce((min, { x0, x1, y0, y1 }) => Math.min(min, x1 - x0, y1 - y0), Infinity)
}

function rectOf({ x0, x1, y0, y1 }: PlotNode): Rect {
  return { x: x0, z: y0, width: x1 - x0, depth: y1 - y0 }
}

function shrinkToCenter(plot: Rect, maxSide: number): Rect {
  const width = Math.min(plot.width, maxSide)
  const depth = Math.min(plot.depth, maxSide)
  return {
    x: plot.x + (plot.width - width) / 2,
    z: plot.z + (plot.depth - depth) / 2,
    width,
    depth
  }
}
