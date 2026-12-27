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
  /** Gaps between plots by district level; deeper levels get 1. */
  streetWidths: [12, 6, 3],
  /** The map grows until every building is at least this wide. */
  minBuildingSide: 1,
  /** On a larger plot the building stands in the center. */
  maxBuildingSide: 24,
  /** Each district level is raised by this much above the previous one. */
  districtThickness: 0.2,
  camera: {
    /** Tilt is measured from the vertical: 0 looks straight down. */
    minTiltDegrees: 10,
    maxTiltDegrees: 80,
    startTiltDegrees: 45,
    minDistance: 8,
    /** The farthest distance, in sides of the map. */
    maxDistanceInSides: 2
  }
}

export type Config = typeof config
