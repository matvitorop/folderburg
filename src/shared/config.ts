import type { CityStyle, FileKind, SpecialId } from './types'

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

/** Extensions in lower case, without the dot. */
const fileKinds: Record<FileKind, string[]> = {
  photo: words('jpg jpeg png heic heif webp gif raw cr2 cr3 nef arw dng tif tiff bmp'),
  video: words('mp4 mkv avi mov wmv webm m4v mts mpg mpeg'),
  music: words('mp3 flac wav ogg m4a aac wma opus'),
  document: words('pdf doc docx odt rtf txt xls xlsx ods csv ppt pptx odp epub fb2 djvu'),
  archive: words('zip rar 7z tar gz iso cab')
}

/**
 * Names of the folders that are special places; case does not matter.
 * `A\\B` is a folder B directly in A, and `*` at the end of a name stands for any ending.
 */
const specialNames = {
  townHall: ['Windows'],
  airfield: ['OneDrive*', 'Dropbox', 'Google Drive', 'My Drive', 'iCloudDrive', 'MEGA'],
  funPark: [
    'steamapps',
    'steamapps\\common\\*',
    'Epic Games',
    'GOG Games',
    'Riot Games',
    'Ubisoft Game Launcher',
    'XboxGames'
  ],
  panelHouse: ['node_modules'],
  fortress: [
    'Windows Defender',
    'ESET',
    'Avast Software',
    'AVG',
    'Bitdefender',
    'Malwarebytes',
    'Kaspersky Lab',
    'McAfee',
    'Norton'
  ],
  station: [
    'Google\\Chrome',
    'Microsoft\\Edge',
    'Mozilla',
    'Mozilla Firefox',
    'BraveSoftware',
    'Opera Software',
    'Vivaldi'
  ],
  post: [
    'Telegram Desktop',
    'Viber',
    'ViberPC',
    'WhatsApp',
    'Discord',
    'Slack',
    'Signal',
    'Thunderbird',
    'Microsoft\\Teams',
    'Microsoft\\Outlook'
  ],
  factory: [
    'dotnet',
    'nodejs',
    'Microsoft Visual Studio',
    'Microsoft SDKs',
    'Windows Kits',
    'JetBrains',
    'Docker',
    'Java',
    'Android\\Sdk',
    '.nuget',
    '.cargo',
    '.rustup',
    '.gradle'
  ],
  recycling: ['$Recycle.Bin', 'temp', 'tmp', 'cache', 'caches', '.cache', 'npm-cache']
} satisfies Partial<Record<SpecialId, string[]>>

/** A folder is judged by its files from this many files of the kind. */
const enoughFiles: Record<FileKind, number> = { photo: 30, video: 5, music: 30, document: 30, archive: 10 }

/** Sides of the lot of every special place: along the street and away from it. */
const specials: Record<SpecialId, { width: number; depth: number }> = {
  townHall: { width: 27, depth: 20 },
  funPark: { width: 18, depth: 16 },
  garden: { width: 24, depth: 20 },
  cinema: { width: 18, depth: 14 },
  concertHall: { width: 20, depth: 15 },
  library: { width: 19, depth: 15 },
  workshop: { width: 20, depth: 14 },
  panelHouse: { width: 34, depth: 9 },
  port: { width: 18, depth: 15 },
  market: { width: 24, depth: 18 },
  post: { width: 18, depth: 13 },
  station: { width: 27, depth: 18 },
  warehouse: { width: 26, depth: 18 },
  recycling: { width: 25, depth: 18 },
  airfield: { width: 26, depth: 18 },
  museum: { width: 25, depth: 19 },
  fortress: { width: 23, depth: 21 },
  factory: { width: 26, depth: 18 }
}

/** A smaller folder has a smaller place: its lot and its model are scaled as a whole. */
const specialSizes: { under: number; scale: number }[] = [
  { under: 100 * 1024 ** 2, scale: 0.6 },
  { under: 2 * 1024 ** 3, scale: 0.8 }
]

/** A city has one of each, so they have their full size whatever is inside. */
const alwaysFullSize: SpecialId[] = ['townHall', 'market', 'museum', 'fortress']

/**
 * How high the highlight of a special place is, on a lot of full size: the main part of its model.
 * The model is always the same, so the size of the folder does not matter here.
 */
const specialHeights: Record<SpecialId, number> = {
  townHall: 30,
  funPark: 12,
  garden: 4,
  cinema: 14,
  concertHall: 8,
  library: 14,
  workshop: 8,
  panelHouse: 16,
  port: 13,
  market: 5,
  post: 15,
  station: 11,
  warehouse: 4.5,
  recycling: 8,
  airfield: 18,
  museum: 10.5,
  fortress: 12,
  factory: 11
}

/** A box around a part of a model, in the units of the model on a lot of full size. x and z are its middle. */
export interface CursorBox {
  x: number
  z: number
  width: number
  depth: number
  bottom: number
  top: number
}

/**
 * Where the cursor finds a special place: over the whole lot up to `lot`, and in at most two more boxes for high parts.
 * A place that is missing here has only the box of its lot, as high as its highlight.
 * The wheel is the main ride of the fun park; the other rides are lower.
 */
const cursorBoxes: Partial<Record<SpecialId | 'wheel', { lot: number; more: CursorBox[] }>> = {
  townHall: {
    lot: 16,
    more: [
      { x: 0, z: -1.5, width: 8.7, depth: 8.7, bottom: 0, top: 41 },
      { x: 0, z: -1.5, width: 3.8, depth: 3.8, bottom: 41, top: 52 }
    ]
  },
  // Narrower at the top, because the corners around a wheel are empty.
  wheel: {
    lot: 2,
    more: [
      { x: 0, z: 0, width: 19, depth: 5, bottom: 0, top: 16 },
      { x: 0, z: 0, width: 13, depth: 5, bottom: 16, top: 19.5 }
    ]
  },
  market: { lot: 3.2, more: [{ x: 0, z: 0, width: 4.4, depth: 3.4, bottom: 0, top: 5.8 }] },
  // The four towers are at the corners; the keep in the middle is higher.
  fortress: { lot: 12.9, more: [{ x: 0, z: 1.3, width: 7.8, depth: 7.2, bottom: 0, top: 16 }] },
  // The airship and its mast.
  airfield: {
    lot: 7,
    more: [
      { x: 0, z: -0.9, width: 26.4, depth: 6.8, bottom: 11.4, top: 18.6 },
      { x: -5.2, z: 0, width: 2.4, depth: 2.4, bottom: 0, top: 11.4 }
    ]
  },
  // The three chimneys, and the tools on the roof.
  factory: {
    lot: 9.6,
    more: [
      { x: -3.9, z: 3.6, width: 10.7, depth: 1.8, bottom: 0, top: 16.8 },
      { x: -3.1, z: -1.8, width: 11, depth: 2.8, bottom: 0, top: 13.2 }
    ]
  },
  workshop: { lot: 8, more: [{ x: 7.2, z: 4.2, width: 2.4, depth: 2.4, bottom: 0, top: 15 }] },
  recycling: { lot: 8, more: [{ x: -9, z: 5.4, width: 1.6, depth: 1.6, bottom: 0, top: 13 }] }
}

function words(list: string): string[] {
  return list.split(' ')
}

/** All thresholds, folder names and extensions of the app. */
export const config = {
  /** A file larger than this gets its own tower. */
  towerBytes: 5 * 1024 ** 3,
  /** Buildings across all fixed volumes. The last split may slightly exceed it. */
  maxBuildings: 3000,
  /** Keeps a small volume visible next to a large one. */
  minBuildingsPerVolume: 150,
  /** With more subfolders than this, the smallest are merged into one building. */
  maxChildren: 60,
  /** This many projects of one folder have buildings of their own, whatever their size; the newest first. */
  maxProjects: 60,
  /** On every bank of a drive this many folders with projects inside are divided before larger ones. */
  maxProjectFolders: 40,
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
  /** What a file is, by its extension. */
  fileKinds,
  /** What makes a folder a special place. */
  special: {
    names: specialNames,
    /** A smaller antivirus, browser, messenger, tool or cache is an ordinary house. */
    minNamedBytes: 50 * 1024 ** 2,
    /** Whatever is inside one of these belongs to a program, as does everything inside a folder that starts with a dot. */
    programFolders: [
      'AppData',
      'Program Files',
      'Program Files (x86)',
      'ProgramData',
      'Windows',
      'node_modules'
    ],
    /** Pictures and videos inside these and inside the folders of `funPark` belong to games. */
    gameFolders: ['Steam'],
    enoughFiles,
    /** The kind must be at least this share of all files. */
    minKindShare: 0.5,
    /** Only this many subfolders of one folder, the largest, are special because of each kind. */
    maxOfKindInFolder: 2,
    /** A folder is the place of its largest child if the child has at least this share of the size. */
    minChildShare: 0.6,
    /** With more subfolders than this a folder is about more than its largest child. */
    maxChildrenOfParent: 5,
    /** In the root of the system drive. It and the home folders in it never take the place of a child. */
    usersFolder: 'Users',
    /** The museum is the oldest personal folder with at least this many files. */
    minMuseumFiles: 10
  },
  specials,
  specialSizes,
  alwaysFullSize,
  specialModels: {
    heights: specialHeights,
    cursorBoxes,
    /** A model is scaled down to a small lot, but never below this: there stands a house with a sign. */
    minScale: 0.35
  },
  /** Sides of the smallest and the largest building, if they were square. */
  minFootprint: 3,
  maxFootprint: 14,
  houses: {
    /** Lower walls would have no room for a door. */
    minWall: 2.3,
    /** From this height on a house has a cornice under a low roof. */
    corniceFrom: 15,
    /** From this height on it has two steps and a flat roof. */
    stepsFrom: 24,
    /** Even an empty house has this share of its windows. */
    minWindowShare: 0.25
  },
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
    /** A special place gets a block of its own of (longest side + specialMargin)² × specialSpareLand. */
    specialMargin: 4,
    specialSpareLand: 1.5,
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
  scenery: {
    /** Together they are the most trees that a city can have. */
    maxCityTrees: 7500,
    maxWoodTrees: 4500,
    /** Trees per square unit before the buildings take their places. */
    blockDensity: 1 / 150,
    parkDensity: 1 / 38,
    /** Radius of a crown: the smallest and the largest. */
    cityTree: [1.6, 3],
    woodTree: [2.6, 5.2],
    /** The trunk is at least this share of the crown away from a wall. */
    treeGap: 0.6,
    /** The woods have at most one tree in a cell of this size. */
    woodCell: 14,
    /** The woods begin at the city and end this many times farther from its middle. */
    woodReach: 1.9,
    woodMargin: 60,
    /** Free land between the woods and the water, and the woods and a street. */
    woodRiverMargin: 7,
    woodShoreMargin: 9,
    woodStreetMargin: 3,
    bridges: {
      /** Where they are along the part of the river inside the city. */
      places: [0.15, 0.5, 0.82],
      /** In widths of the street between drives. */
      width: 0.6,
      /** How far a bridge goes onto the land. */
      landing: 6,
      /** The land of a drive is at the river if it is this close to the water. */
      bankReach: 20,
      /** The three bridges are spread over at least this many points of the river. */
      minSpread: 6
    },
    piers: { count: 7, spacing: 58, width: 5, lengths: [44, 62], onLand: 2.5 },
    /** Distances are from the shore. */
    boats: { port: 16, others: 5, nearest: 25, farthest: 160 }
  },
  progress: {
    /** The scanner reports after this many folders. */
    everyFolders: 100,
    /** Messages to the window are at least this far apart, except when the next drive begins. */
    minIntervalMs: 100,
    /** The end is only when the city is there. */
    maxShare: 0.99,
    /** When the size of a drive is unknown, every report takes this part of the way to `maxUnknownShare`. */
    maxUnknownShare: 0.9,
    unknownStep: 0.0005
  },
  loading: {
    houses: 24,
    /** A house rises for every this many percent. */
    percentPerHouse: 4,
    /** Screen readers hear the counter at most this often. */
    announceEveryMs: 10_000,
    /** How long the screen gives way to the city. */
    fadeMs: 700
  },
  shadows: {
    /** Side of the shadow map of the whole city, in pixels. */
    mapSize: 4096,
    /** Land around the city that also has shadows. */
    margin: 40,
    /** How far a surface is moved out of its own shadow, in pixels of the map: with less, walls get stripes. */
    normalBiasPixels: 3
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
