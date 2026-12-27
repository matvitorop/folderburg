import type { Config } from '../shared/config'
import type { City, ScannedVolume } from '../shared/types'
import { layoutCity } from './layout'
import { allocateQuotas, splitVolume } from './split'

/** Turns scanned volumes into a complete description of the city. */
export function buildCity(scanned: ScannedVolume[], config: Config): City {
  const quotas = allocateQuotas(
    scanned.map(({ tree }) => tree.size),
    config.maxBuildings,
    config.minBuildingsPerVolume
  )
  const volumes = scanned.map((volume, index) =>
    splitVolume(volume, quotas[index] ?? config.minBuildingsPerVolume, config)
  )
  return layoutCity(volumes, config)
}
