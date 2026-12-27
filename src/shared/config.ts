import type { CityStyle } from './types'

interface StyleSettings {
  /** Street widths by the level of the districts they separate: 0 is between volumes. */
  streets: number[]
  /** How far cuts may turn away from the regular direction, in radians. */
  jitter: number
  /** Bends of the streets: how far and how often. */
  warp: { amplitude: number; length: number }
  river: { meander: number; length: number; halfWidth: number; maxAngleDegrees: number }
  /** Depth of the bay. */
  bay: number
  /** Width of the city : its depth. */
  proportion: number
  plazaRadius: number
}

const styles: Record<CityStyle, StyleSettings> = {
  old: {
    streets: [12, 8, 5, 3],
    jitter: 0.5,
    warp: { amplitude: 21, length: 230 },
    river: { meander: 34, length: 170, halfWidth: 15, maxAngleDegrees: 60 },
    bay: 0,
    proportion: 1.05,
    plazaRadius: 15
  },
  port: {
    streets: [15, 9, 5, 3],
    jitter: 0.13,
    warp: { amplitude: 7, length: 330 },
    river: { meander: 16, length: 260, halfWidth: 20, maxAngleDegrees: 45 },
    bay: 150,
    proportion: 2.5,
    plazaRadius: 17
  },
  avenues: {
    streets: [21, 13, 6, 3],
    jitter: 0.08,
    warp: { amplitude: 4, length: 420 },
    river: { meander: 24, length: 340, halfWidth: 19, maxAngleDegrees: 60 },
    bay: 0,
    proportion: 1.15,
    plazaRadius: 34
  }
}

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
  /** The three characters of a city. */
  styles,
  land: {
    /** Street width on the levels that a style does not list. */
    deepStreet: 2.2,
    /** A building needs (footprint + buildingMargin)² × spareLand. */
    buildingMargin: 2.1,
    spareLand: 1.75,
    /** Extra land of every block. */
    blockLand: 60,
    /** Buildings that stand directly in a district are grouped into blocks of this many. */
    minBlockBuildings: 11,
    maxBlockBuildings: 17,
    /** A district with this many buildings gets a park. */
    parkFrom: 25,
    parkShare: 0.05,
    minParkLand: 260,
    /** Smaller pieces of land are not used. */
    minPieceArea: 12,
    /** Outlines get a point at least this often, so that they can bend. */
    pointEvery: 9,
    /** Free land between the city and the sea, and between the city and the river. */
    shoreMargin: 16,
    riverMargin: 9,
    /** Bends may narrow the river margin, but never below this. */
    minRiverMargin: 3,
    /** The plaza is never wider than this share of the side of its bank. */
    maxPlazaShare: 0.12,
    /** Belts of spare blocks around the city; `gap` is to the city and between belts. */
    suburbs: { belts: 3, gap: 7, depth: 40, width: 42, street: 4, riverMargin: 9, shoreMargin: 12 }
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
