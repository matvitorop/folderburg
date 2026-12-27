import type { Config } from '../shared/config'
import type {
  Building,
  City,
  CityDesign,
  CityStyle,
  District,
  Land,
  LandBlock,
  Lot,
  Plot,
  ScannedVolume
} from '../shared/types'
import { boxOf, cornersOf } from './geometry'
import { createLand } from './land'
import { assignLots, heightFor } from './lots'
import { partitionVolume } from './partition'
import { styleFor } from './site'
import { allocateQuotas, splitVolume } from './split'

/** A seed starts a new city; with a saved design every known place stays where it is. */
export type CityPlan = { seed: number; previousStyle?: CityStyle } | { design: CityDesign }

/** Turns scanned volumes into a complete description of the city and the design to save. */
export function buildCity(
  scanned: ScannedVolume[],
  config: Config,
  plan: CityPlan
): { city: City; design: CityDesign } {
  const saved = 'design' in plan ? plan.design : null
  const parts = scanned.flatMap((volume) => partitionVolume(volume, config))
  const quotas = allocateQuotas(
    parts.map((part) => part.scanned.tree.size),
    config.maxBuildings,
    config.minBuildingsPerVolume
  )
  const plots = parts.map((part, index) => ({
    bank: part.bank,
    plot: splitVolume(part.scanned, quotas[index] ?? config.minBuildingsPerVolume, config, saved)
  }))

  const land =
    'design' in plan
      ? plan.design.land
      : createLand(plots, plan.seed, styleFor(plan.seed, plan.previousStyle), config)
  const known = saved ? lotsToKeep(saved.lots, scanned, plots.map(({ plot }) => plot)) : {}
  const lots = assignLots(plots, land, known, config)
  const city = describeCity(plots.map(({ plot }) => plot), land, lots)
  return { city, design: { version: 1, land, lots } }
}

/** A building that is gone frees its lot, but a drive that was not scanned may come back. */
function lotsToKeep(lots: Record<string, Lot>, scanned: ScannedVolume[], plots: Plot[]): Record<string, Lot> {
  const existing = new Set(plots.flatMap(buildingIds))
  const scannedPrefixes = scanned.map(({ volume }) => `${volume.id}|`)
  return Object.fromEntries(
    Object.entries(lots).filter(
      ([id]) => existing.has(id) || !scannedPrefixes.some((prefix) => id.startsWith(prefix))
    )
  )
}

function buildingIds(plot: Plot): string[] {
  return plot.type === 'building' ? [plot.id] : plot.children.flatMap(buildingIds)
}

function describeCity(plots: Plot[], land: Land, lots: Record<string, Lot>): City {
  const landOfDistrict = new Map(land.districts.map((district) => [district.id, district]))
  const districts: District[] = []
  const buildings: Building[] = []
  const usedBlocks = new Set<string | null>()

  function visit(plot: Plot): void {
    if (plot.type === 'building') {
      const lot = lots[plot.id]
      if (!lot) throw new Error('A building has no lot')
      const { x, z, width, depth, turn, blockId } = lot
      usedBlocks.add(blockId)
      buildings.push({
        id: plot.id,
        kind: plot.kind,
        lot: { x, z, width, depth, turn },
        height: heightFor(plot.info.size),
        info: plot.info
      })
      return
    }
    // A tiny district or a new drive has buildings, but no land of its own.
    const district = landOfDistrict.get(plot.id)
    if (district && hasBuildings(plot)) {
      districts.push({ id: plot.id, level: district.level, outline: district.outline, info: plot.info })
    }
    plot.children.forEach(visit)
  }
  plots.forEach(visit)

  const isShown = ({ id, kind }: LandBlock): boolean => kind !== 'suburb' || usedBlocks.has(id)
  const points = [...districts.flatMap(({ outline }) => outline), ...buildings.flatMap(({ lot }) => cornersOf(lot))]
  return {
    site: land.site,
    bounds: boxOf(points.length > 0 ? points : [land.site.center]),
    districts,
    buildings,
    blocks: land.blocks.filter(isShown).map(({ kind, outline }) => ({ kind, outline }))
  }
}

function hasBuildings(plot: Plot): boolean {
  return plot.type === 'building' || plot.children.some(hasBuildings)
}
