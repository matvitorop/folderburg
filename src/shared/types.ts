import type { Point, Polygon } from '../core/geometry'

export interface BigFile {
  name: string
  size: number
  createdMs: number
  modifiedMs: number
}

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
}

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

/** loose: files directly in a split folder; tower: one big file; merged: surplus small subfolders. */
export type BuildingKind = 'folder' | 'loose' | 'tower' | 'merged'

/** A piece of the city without coordinates. */
export type Plot =
  | { type: 'district'; id: string; info: PlaceInfo; children: Plot[] }
  | { type: 'building'; id: string; kind: BuildingKind; info: PlaceInfo }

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

/** A rectangle on the ground; x and z are the corner with the smallest coordinates. */
export interface Rect {
  x: number
  z: number
  width: number
  depth: number
}

export interface District {
  id: string
  /** 0 is a volume. */
  level: number
  rect: Rect
  info: PlaceInfo
}

export interface Building {
  id: string
  kind: BuildingKind
  rect: Rect
  height: number
  info: PlaceInfo
}

export interface City {
  /** The size of the map; its corner is at (0, 0). */
  width: number
  depth: number
  districts: District[]
  buildings: Building[]
}

/** What is saved between launches. */
export interface CitySnapshot {
  /** 1 was the old, sparse layout. */
  version: 2
  scannedAtMs: number
  city: City
}

export interface ScanProgress {
  volumeLabel: string
  folders: number
  files: number
}

export type ScanStatus =
  | { state: 'scanning'; progress: ScanProgress | null }
  | { state: 'done' }
  | { state: 'failed' }
