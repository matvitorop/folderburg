import { buildCity, type CityPlan } from '../../core/buildCity'
import { config } from '../../shared/config'
import type { City, CityDesign, KnownFolders, ScannedVolume, ScanProgress, Volume } from '../../shared/types'
import { scanVolume } from './scanVolume'

/** Scans volumes one by one and builds the city. An unavailable volume is skipped. */
export function scanAll(
  volumes: Volume[],
  plan: CityPlan,
  options: {
    scan?: typeof scanVolume
    onProgress?: (progress: ScanProgress) => void
    known?: KnownFolders
    nowMs?: number
  } = {}
): { city: City; design: CityDesign } {
  const { scan = scanVolume, onProgress, known = { cloud: [] }, nowMs = Date.now() } = options
  const scanned: ScannedVolume[] = []
  for (const volume of volumes) {
    try {
      const tree = scan(volume.root, {
        onProgress: (folders, files) => onProgress?.({ volumeLabel: volume.label, folders, files })
      })
      if (!tree.denied) scanned.push({ volume, tree })
    } catch {
      // The volume disappeared during the scan.
    }
  }
  return buildCity(scanned, config, plan, { known, nowMs })
}
