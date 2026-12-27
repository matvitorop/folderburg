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
  /** Height of the waves of the ground under the city, and of the hill at the plaza. */
  relief: number
  plazaHill: number
}

const styles: Record<CityStyle, StyleSettings> = {
  old: {
    streets: [12, 8, 5, 3],
    jitter: 0.5,
    warp: { amplitude: 21, length: 230 },
    river: { meander: 34, length: 170, halfWidth: 15, maxAngleDegrees: 60 },
    bay: 0,
    proportion: 1.05,
    plazaRadius: 15,
    relief: 10,
    plazaHill: 30
  },
  port: {
    streets: [15, 9, 5, 3],
    jitter: 0.13,
    warp: { amplitude: 7, length: 330 },
    river: { meander: 16, length: 260, halfWidth: 20, maxAngleDegrees: 45 },
    bay: 150,
    proportion: 2.5,
    plazaRadius: 17,
    relief: 9,
    plazaHill: 0
  },
  avenues: {
    streets: [21, 13, 6, 3],
    jitter: 0.08,
    warp: { amplitude: 4, length: 420 },
    river: { meander: 24, length: 340, halfWidth: 19, maxAngleDegrees: 60 },
    bay: 0,
    proportion: 1.15,
    plazaRadius: 34,
    relief: 7,
    plazaHill: 0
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
  /** Sides of the smallest and the largest building, if they were square. */
  minFootprint: 3,
  maxFootprint: 14,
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
  lots: {
    /** Long side : short side of a building is between 1 and this. */
    maxRatio: 1.55,
    /** The smallest distance between two buildings. */
    gap: 0.55,
    /** From the street to the front of a building. */
    setback: 0.7,
    /** How often along the street a place is tried. */
    step: 1.6,
    /** Rows of buildings from the street inwards, and the space between them. */
    rows: 5,
    rowGap: 2.6,
    /** The front is straight: its ends are at least this share of its length apart along the street. */
    straightness: 0.99,
    /** Places tried from the center of a block outwards when the rows are full. */
    spiralPoints: 200,
    spiralStep: 0.24,
    /** Distance between places tried outside the city, in sides of the building. */
    openLandStep: 1.2,
    /** Dry land between a building and the water. */
    riverMargin: 2,
    shoreMargin: 3,
    /** Only in blocks closer to the water than this every place is checked for it. */
    nearWater: 16
  },
  ground: {
    waterLevel: -0.5,
    /** Dry land is never lower, so no ponds appear. */
    dryLevel: 0.6,
    /** The bank rises by this much within this distance from the water. */
    bankRise: 1.6,
    bankWidth: 12,
    /** Under water the ground starts at `bedLevel` and falls by `bankSlope` per unit until the depth. */
    bedLevel: -0.6,
    bankSlope: 0.15,
    waterDepth: 6,
    /** The drawn bank enters the water by this much, so that no building at the water gets wet. */
    bankOverlap: 2,
    /** How wide the hill at the plaza is. */
    plazaHillWidth: 95,
    /** Hills begin this far outside the city. */
    hillsMargin: 70,
    /** The mesh has this many cells on a side; most of them are over the city. */
    cells: 300,
    cellsBeforeCity: 42,
    /** The dense part of the mesh goes this far beyond the city. */
    denseMargin: 130,
    /** The land around the city is as wide as the city, but never less than this. */
    minLandAround: 1600,
    /** The edge of the mesh is stretched to here, far behind the fog. */
    horizon: 30_000,
    /** Side of the picture with streets, in pixels. */
    textureSize: 4096,
    /** The part of the picture on each side for the land around the dense part of the mesh. */
    textureShareAround: 0.14,
    sandWidth: 7,
    /** Paved land around every drive, in widths of the street between drives. */
    pavedShare: 0.6,
    /** Width of the outline of a highlighted district, and its height above the ground. */
    highlightWidth: 1.6,
    highlightLift: 0.4,
    /** Buildings go this deep into the ground, so that they do not hang over a slope. */
    foundation: 3
  },
  fog: {
    /** Where the fog begins and where it hides everything, in longest sides of the map. */
    startInSides: 1,
    endInSides: 3,
    /** The fog of a tiny city is the same as of a city of this size. */
    minSide: 400
  },
  camera: {
    /** Tilt is measured from the vertical: 0 looks straight down. */
    minTiltDegrees: 10,
    maxTiltDegrees: 80,
    /** First view: how high and how far back the camera is, in longest sides of the map. */
    startHeightInSides: 0.6,
    startBackInSides: 0.75,
    minDistance: 8,
    /** The camera is never closer to the ground than this. */
    minAboveGround: 6,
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
