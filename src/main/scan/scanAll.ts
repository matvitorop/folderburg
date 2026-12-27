import { buildCity } from '../../core/buildCity'
import { config } from '../../shared/config'
import type { City, ScannedVolume, ScanProgress, Volume } from '../../shared/types'
import { scanVolume } from './scanVolume'

/** Until the design is saved, the same folders must give the same city on every start. */
const SEED = 1

/** Scans volumes one by one and builds the city. An unavailable volume is skipped. */
export function scanAll(
  volumes: Volume[],
  options: {
    scan?: typeof scanVolume
    onProgress?: (progress: ScanProgress) => void
  } = {}
): City {
  const { scan = scanVolume, onProgress } = options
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
  return buildCity(scanned, config, { seed: SEED }).city
}
