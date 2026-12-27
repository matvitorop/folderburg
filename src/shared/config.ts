/** All numeric thresholds of the app. */
export const config = {
  /** A file larger than this gets its own tower. */
  towerBytes: 5 * 1024 ** 3,
  /** Buildings across all fixed volumes. The last split may slightly exceed it. */
  maxBuildings: 3000,
  /** Keeps a small volume visible next to a large one. */
  minBuildingsPerVolume: 150,
  /** With more subfolders than this, the smallest are merged into one building. */
  maxChildren: 60,
  /** Folders in the root of the system drive that stand on the system bank; case does not matter. */
  systemFolders: [
    'Windows',
    'Program Files',
    'Program Files (x86)',
    'ProgramData',
    '$Recycle.Bin',
    'System Volume Information',
    'Recovery',
    'PerfLogs',
    '$WinREAgent'
  ],
  /** Gaps between neighbors by their level: 0 is between volumes. */
  streetWidths: [14, 7, 4, 2.5],
  /** The gap on all deeper levels. */
  deepStreetWidth: 1.5,
  /** Sides of the smallest and the largest building. */
  minFootprint: 3,
  maxFootprint: 14,
  /** Each district level is raised by this much above the previous one. */
  districtThickness: 0.2,
  /** File dates outside these limits are shown as unknown. */
  dates: {
    minYear: 1980,
    /** Clocks of other computers may be slightly ahead. */
    maxFutureMs: 86_400_000
  },
  camera: {
    /** Tilt is measured from the vertical: 0 looks straight down. */
    minTiltDegrees: 10,
    maxTiltDegrees: 80,
    /** First view: how high and how far back the camera is, in longest sides of the map. */
    startHeightInSides: 0.6,
    startBackInSides: 0.75,
    minDistance: 8,
    /** The farthest distance, in longest sides of the map, but never less than minMaxDistance. */
    maxDistanceFactor: 1.5,
    minMaxDistance: 60,
    /** The camera may look this far beyond the city, as a share of its size. */
    edgeMargin: 0.1,
    /** How long the camera moves back to the first view. */
    homeMs: 700
  }
}

export type Config = typeof config
