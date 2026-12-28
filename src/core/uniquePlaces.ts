import type { Config } from '../shared/config'
import { isPossibleDate } from '../shared/dates'
import type { Bank, Plot, SpecialId } from '../shared/types'

type BuildingPlot = Extract<Plot, { type: 'building' }>

interface PlotOnBank {
  bank: Bank
  plot: Plot
}

/** A city has at most one of each: the largest. The museum is chosen by its age. */
const ONE_PER_CITY: readonly SpecialId[] = ['townHall', 'market', 'fortress']

/** Keeps one place of each unique kind and chooses the museum. Needs the plots of the whole city. */
export function settleUniquePlaces<Part extends PlotOnBank>(parts: Part[], nowMs: number, config: Config): Part[] {
  const largest = new Map<SpecialId, BuildingPlot>()
  let museum: BuildingPlot | null = null
  for (const { bank, plot } of parts) {
    for (const building of buildingPlots(plot)) {
      const { special } = building
      if (special && ONE_PER_CITY.includes(special)) {
        const leader = largest.get(special)
        if (!leader || comesFirst(building, leader, building.info.size - leader.info.size)) {
          largest.set(special, building)
        }
      }
      if (bank !== 'user' || !canBeMuseum(building, nowMs, config)) continue
      if (!museum || comesFirst(building, museum, museum.info.modifiedMs - building.info.modifiedMs)) museum = building
    }
  }

  function refine(plot: Plot): Plot[] {
    if (plot.type === 'district') return [{ ...plot, children: plot.children.flatMap(refine) }]
    if (plot === museum) return [{ ...plot, special: 'museum' }]
    const { special } = plot
    if (!special || !ONE_PER_CITY.includes(special) || largest.get(special) === plot) return [plot]
    // A landmark has nothing else to show.
    return plot.kind === 'landmark' ? [] : [{ ...plot, special: null }]
  }
  return parts.map((part) => ({ ...part, plot: refine(part.plot)[0] ?? part.plot }))
}

function canBeMuseum({ kind, special, info, isPersonal }: BuildingPlot, nowMs: number, config: Config): boolean {
  return (
    kind === 'folder' &&
    isPersonal === true &&
    special === null &&
    info.fileCount >= config.special.minMuseumFiles &&
    isPossibleDate(info.modifiedMs, nowMs)
  )
}

/** By `advantage`; equal ones by id, so that the order of folders does not matter. */
function comesFirst(a: BuildingPlot, b: BuildingPlot, advantage: number): boolean {
  return advantage > 0 || (advantage === 0 && a.id < b.id)
}

function buildingPlots(plot: Plot): BuildingPlot[] {
  return plot.type === 'building' ? [plot] : plot.children.flatMap(buildingPlots)
}
