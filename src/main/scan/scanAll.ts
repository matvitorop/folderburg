import { buildCity, type CityPlan } from '../../core/buildCity'
import { config } from '../../shared/config'
import type { City, CityDesign, KnownFolders, ScannedVolume, ScanProgress, Volume } from '../../shared/types'
import { scanVolume } from './scanVolume'

/**
 * How much of the scan is done. When the size is unknown (0), every call adds a little less than the one before,
 * so the share grows with the number of folders.
 */
export function shareOf(scannedBytes: number, usedBytes: number, previous: number): number {
  const { maxShare, maxUnknownShare, unknownStep } = config.progress
  const share =
    usedBytes > 0
      ? Math.min(maxShare, scannedBytes / usedBytes)
      : previous + (maxUnknownShare - previous) * unknownStep
  return Math.max(previous, share)
}

/** Adds up the reports about single drives and sends them on, but not too often. */
function trackProgress(volumes: Volume[], send: (progress: ScanProgress) => void, clock: () => number) {
  const states: ScanProgress['volumes'] = volumes.map(({ label }) => ({ label, state: 'waiting' }))
  const usedBytes = volumes.every((volume) => volume.usedBytes > 0)
    ? volumes.reduce((sum, volume) => sum + volume.usedBytes, 0)
    : 0
  /** Totals of the drives that are done, and of the current one. */
  const done = { folders: 0, files: 0, bytes: 0 }
  let current = { folders: 0, files: 0 }
  let share = 0
  let sentAt = -Infinity

  function sendNow(): void {
    sentAt = clock()
    send({
      volumes: states.map((state) => ({ ...state })),
      folders: done.folders + current.folders,
      files: done.files + current.files,
      share
    })
  }

  return {
    begin(index: number): void {
      states[index]!.state = 'scanning'
      sendNow()
    },
    report(index: number, folders: number, files: number, bytes: number): void {
      current = { folders, files }
      share = shareOf(done.bytes + Math.min(bytes, volumes[index]!.usedBytes), usedBytes, share)
      if (clock() - sentAt >= config.progress.minIntervalMs) sendNow()
    },
    finish(index: number): void {
      states[index]!.state = 'done'
      done.folders += current.folders
      done.files += current.files
      // Closed folders are never counted, so a drive that is done counts as a whole.
      done.bytes += volumes[index]!.usedBytes
      current = { folders: 0, files: 0 }
      if (usedBytes > 0) share = shareOf(done.bytes, usedBytes, share)
      // Otherwise the beginning of the next drive says it.
      if (index === volumes.length - 1) sendNow()
    }
  }
}

/** Scans volumes one by one and builds the city. An unavailable volume is skipped. */
export function scanAll(
  volumes: Volume[],
  plan: CityPlan,
  options: {
    scan?: typeof scanVolume
    onProgress?: (progress: ScanProgress) => void
    known?: KnownFolders
    nowMs?: number
    /** Milliseconds from any moment. */
    clock?: () => number
  } = {}
): { city: City; design: CityDesign } {
  const { scan = scanVolume, onProgress, known = { cloud: [] }, nowMs = Date.now() } = options
  const { clock = () => performance.now() } = options
  const progress = trackProgress(volumes, (message) => onProgress?.(message), clock)
  const scanned: ScannedVolume[] = []
  for (const [index, volume] of volumes.entries()) {
    progress.begin(index)
    try {
      const tree = scan(volume.root, {
        onProgress: (folders, files, bytes) => progress.report(index, folders, files, bytes)
      })
      if (!tree.denied) scanned.push({ volume, tree })
    } catch {
      // The volume disappeared during the scan.
    }
    progress.finish(index)
  }
  return buildCity(scanned, config, plan, { known, nowMs })
}
