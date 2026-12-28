import type { Box, Point, Polygon, TurnedRect } from '../core/geometry'

export interface BigFile {
  name: string
  size: number
  createdMs: number
  modifiedMs: number
}

/** What a file is, judged by its extension. */
export type FileKind = 'photo' | 'video' | 'music' | 'document' | 'archive'

/** Number of files of each kind; a kind without files is missing. */
export type KindCounts = Partial<Record<FileKind, number>>

export interface FolderNode {
  name: string
  path: string
  /** Bytes, recursive. */
  size: number
  /** Recursive. */
  fileCount: number
  /** Files directly in the folder, excluding bigFiles. */
  ownSize: number
  ownFileCount: number
  /** Files directly in the folder, larger than config.towerBytes. */
  bigFiles: BigFile[]
  /** Recursive. */
  kinds: KindCounts
  /** Files directly in the folder, including bigFiles. */
  ownKinds: KindCounts
  /** An entry named .git is directly inside. */
  hasGit: boolean
  /** A .dll file is directly inside: the folder belongs to a program. */
  hasLibrary: boolean
  createdMs: number
  /** The newest file inside; if there are no files, the folder's own date. */
  modifiedMs: number
  denied: boolean
  children: FolderNode[]
}

export interface Volume {
  /** Volume serial number: the drive letter can change. */
  id: string
  root: string
  label: string
  kind: 'fixed' | 'removable'
  /** Windows runs from this drive. */
  isSystem: boolean
  /** 0 when it is unknown. */
  usedBytes: number
}

/** Folders whose place is known to the system: they can be moved or have a localized name. */
export interface KnownFolders {
  desktop?: string
  downloads?: string
  temp?: string
  /** The folder of the user who runs the app. */
  home?: string
  cloud: string[]
}

/** What a folder looks like in the city when it is not an ordinary one. */
export type SpecialId =
  | 'townHall'
  | 'funPark'
  | 'garden'
  | 'cinema'
  | 'concertHall'
  | 'library'
  | 'workshop'
  | 'panelHouse'
  | 'port'
  | 'market'
  | 'post'
  | 'station'
  | 'warehouse'
  | 'recycling'
  | 'airfield'
  | 'museum'
  | 'fortress'
  | 'factory'

/** What the info window shows about any place in the city. */
export interface PlaceInfo {
  name: string
  path: string
  size: number
  fileCount: number
  createdMs: number
  modifiedMs: number
  denied: boolean
}

/**
 * loose: files directly in a split folder; tower: one big file; merged: surplus small subfolders;
 * landmark: shows which special place the district around it is, and has the info of that district.
 */
export type BuildingKind = 'folder' | 'loose' | 'tower' | 'merged' | 'landmark'

/** What a building shows besides its size. */
export interface BuildingLook {
  /** null for an ordinary building. */
  special: SpecialId | null
  /** The number of its files. */
  windows: number
  /** The user's projects inside; 0 when the building is a project itself. */
  projects: number
}

/** A piece of the city without coordinates. */
export type Plot =
  | { type: 'district'; id: string; info: PlaceInfo; children: Plot[] }
  | ({
      type: 'building'
      id: string
      kind: BuildingKind
      info: PlaceInfo
      /** A folder of the user, not of a program, a game or a project. Only such a folder can be the museum. */
      isPersonal?: boolean
    } & BuildingLook)

export interface ScannedVolume {
  volume: Volume
  tree: FolderNode
}

/** The side of the river. */
export type Bank = 'system' | 'user'

/** A whole drive, or the part of the system drive that stands on one bank. */
export interface ScannedPart {
  bank: Bank
  scanned: ScannedVolume
}

/** The character of a city: an old town, a port, or straight avenues. */
export type CityStyle = 'old' | 'port' | 'avenues'

/** Nature and the center. +z is towards the sea. */
export interface Site {
  seed: number
  style: CityStyle
  /** The center line, from the hills to the sea. */
  river: Point[]
  riverHalfWidth: number
  center: Point
  plazaRadius: number
}

export interface LandDistrict {
  id: string
  parentId: string | null
  /** 0 is a volume. */
  level: number
  outline: Polygon
}

/** suburb: spare land outside the city for folders that appear later. */
export type BlockKind = 'block' | 'park' | 'suburb'

/** Land between streets. */
export interface LandBlock {
  id: string
  /** null for suburbs. */
  districtId: string | null
  bank: Bank
  kind: BlockKind
  outline: Polygon
}

export interface Land {
  site: Site
  districts: LandDistrict[]
  blocks: LandBlock[]
  /** Building id → its first block. A building whose block got no land is missing. */
  seats: Record<string, string>
}

/** The place of one building. */
export interface Lot extends TurnedRect {
  /** null: open land outside the blocks. */
  blockId: string | null
}

/** Everything that must not change between launches until the user rebuilds the city. */
export interface CityDesign {
  version: 1
  land: Land
  /** Building id → its lot. Lots of drives that are not connected stay reserved. */
  lots: Record<string, Lot>
}

export interface District {
  id: string
  /** 0 is a volume. */
  level: number
  outline: Polygon
  info: PlaceInfo
}

export interface Building extends BuildingLook {
  id: string
  kind: BuildingKind
  lot: TurnedRect
  /** The direction in which its front looks, measured like `turn` of the lot: across one of its four sides. */
  front: number
  height: number
  info: PlaceInfo
}

export interface City {
  site: Site
  /** Around all districts and buildings. */
  bounds: Box
  /** Only those with something inside. */
  districts: District[]
  buildings: Building[]
  /** Suburbs only when something stands there. */
  blocks: { kind: BlockKind; outline: Polygon }[]
}

/** What is saved between launches. */
export interface CitySnapshot {
  /** 1 and 2 were cities of rectangles, 3 had no special places. */
  version: 4
  scannedAtMs: number
  city: City
}

export interface ScanProgress {
  volumes: { label: string; state: 'waiting' | 'scanning' | 'done' }[]
  /** Over all drives. */
  folders: number
  files: number
  /** How much is done: from 0 to 0.99, never goes down. */
  share: number
}

export type ScanStatus =
  | { state: 'scanning'; progress: ScanProgress | null }
  | { state: 'done' }
  /** noDrives: nothing was found; crashed: there are drives, but the scan of them stopped. */
  | { state: 'failed'; reason: 'noDrives' | 'crashed' }
