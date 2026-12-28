import { createRandom } from '../core/random'
import { config } from '../shared/config'
import type { Pieces } from './shapes'
import { windowGrid } from './walls'

export interface ModelInput {
  width: number
  depth: number
  height: number
  /** The more files, the more windows. */
  files: number
  /** The same seed always gives the same look. */
  seed: number
  /** The main one of its kind in the city; only the fun park looks different then. */
  isMain?: boolean
}

/** Stands on y = 0, its front looks to -z. */
export type Model = (pieces: Pieces, input: ModelInput) => void

export const WALL = [
  '#efe3cc', '#e6cfa6', '#e9b999', '#d99c7f', '#f2ead9', '#c9d3cf', '#d9dfe0', '#e8c7b4', '#b7c6c9', '#f0d9a8'
] as const
export const TILE = ['#b9573c', '#c56a47', '#a34a36', '#8f4a3a', '#c98a4b', '#6f7f86', '#7d5a4a'] as const
const BLOCK_WALL = ['#cdd5d6', '#e3ddd0', '#b9c7cd', '#d8c4b0'] as const
const CHIMNEY = '#8d5a48'
const CORNICE = '#f1eadb'
const METAL = '#8f979a'
const STONE = '#d9d4c8'
const GLASS = '#86a3ad'
const LIGHT_GLASS = '#94b0b9'
const GOLD = '#e0b04a'
const LOCKED_WALL = '#6b6a6b'
const LOCKED_ROOF = '#4b4a4e'
const DARK_WOOD = '#3a2a22'
const PLANK = '#a5834f'

/** The main colors of every model, for the glossary. */
export const houseColors = {
  house: [WALL[1], TILE[0], WALL[3], TILE[5]],
  skyscraper: [GLASS, GOLD],
  locked: [LOCKED_WALL, LOCKED_ROOF]
} as const

/** The roof with its eaves is wider than the walls. */
const EAVES = 1.08
const { foundation } = config.ground

/** The top of the walls; the cursor finds a building up to here. */
export function wallTop(height: number): number {
  return Math.max(config.houses.minWall, height)
}

/** The highest point in the middle of the roof of a house, without its antenna. */
export function roofTop({ width, depth, height }: Pick<ModelInput, 'width' | 'depth' | 'height'>): number {
  const { corniceFrom, stepsFrom } = config.houses
  if (height < corniceFrom) return wallTop(height) + tiledRoof(width, depth)
  return height < stepsFrom ? height + 2.9 : height + 0.4
}

/** How high a tile roof is. */
function tiledRoof(width: number, depth: number): number {
  return Math.min(width, depth) * 0.48
}

export const house: Model = (pieces, input) => {
  const { corniceFrom, stepsFrom } = config.houses
  if (input.height < corniceFrom) tiledHouse(pieces, input)
  else if (input.height < stepsFrom) corniceHouse(pieces, input)
  else steppedHouse(pieces, input)
}

/** A tile roof, often with a chimney. */
function tiledHouse(pieces: Pieces, { width, depth, height, files, seed }: ModelInput): void {
  const random = createRandom(seed)
  const wall = pick(WALL, random())
  const tile = pick(TILE, random())
  const top = wallTop(height)
  const share = windowShare(files, placesOn(width, depth, top))
  pieces.wall([0, -foundation, 0], [width, top + foundation, depth], wall, { share, style: 'house' })

  const roof = tiledRoof(width, depth)
  if (random() < 0.2) pieces.add('pyramid', [0, top, 0], [width * EAVES, roof, depth * EAVES], tile)
  // The ridge goes along the longer side.
  else if (width >= depth) pieces.add('gable', [0, top, 0], [width * EAVES, roof, depth * EAVES], tile)
  else pieces.add('gable', [0, top, 0], [depth * EAVES, roof, width * EAVES], tile, [0, Math.PI / 2, 0])
  if (random() < 2 / 3) {
    pieces.add('box', [width * 0.22, top + roof * 0.25, depth * 0.12], [0.65, roof * 0.85, 0.65], CHIMNEY)
  }
}

/** A cornice under a low roof. */
function corniceHouse(pieces: Pieces, { width, depth, height, files, seed }: ModelInput): void {
  const random = createRandom(seed)
  const wall = pick(WALL, random())
  const tile = pick(TILE, random())
  const share = windowShare(files, placesOn(width, depth, height))
  pieces.wall([0, -foundation, 0], [width, height + foundation, depth], wall, { share, style: 'house' })
  pieces.add('box', [0, height, 0], [width * 1.05, 0.5, depth * 1.05], CORNICE)
  pieces.add('pyramid', [0, height + 0.5, 0], [width * 0.98, 2.4, depth * 0.98], tile)
  pieces.add('box', [0, height + 1.7, 0], [width * 0.4, 0.5, depth * 0.4], tile)
}

/** Two steps with flat roofs and an antenna. */
function steppedHouse(pieces: Pieces, { width, depth, height, files, seed }: ModelInput): void {
  const wall = pick(BLOCK_WALL, createRandom(seed)())
  const step = height * 0.8
  const [upperWidth, upperDepth] = [width * 0.74, depth * 0.74]
  const places = placesOn(width, depth, step) + placesOn(upperWidth, upperDepth, height - step)
  const windows = { share: windowShare(files, places), style: 'block' } as const
  pieces.wall([0, -foundation, 0], [width, step + foundation, depth], wall, windows)
  pieces.wall([0, step, 0], [upperWidth, height - step, upperDepth], wall, windows)
  pieces.add('box', [0, step, 0], [width * 1.03, 0.45, depth * 1.03], CORNICE)
  pieces.add('box', [0, height, 0], [width * 0.78, 0.4, depth * 0.78], CORNICE)
  pieces.add('box', [width * 0.12, height, 0], [1.6, 1.5, 1.6], METAL)
  pieces.add('cylinder', [-width * 0.16, height, depth * 0.1], [0.22, 4, 0.22], METAL)
}

/** Glass steps with a golden top. It is one large file, so the number of files does not matter. */
export const skyscraper: Model = (pieces, { width, depth, height }) => {
  const top = wallTop(height)
  const lobby = Math.min(5, top * 0.25)
  const middle = lobby + (top - lobby) * 0.66
  pieces.wall([0, -foundation, 0], [width, lobby + foundation, depth], STONE, { share: 1, style: 'block' })
  pieces.wall([0, lobby, 0], [width * 0.82, middle - lobby, depth * 0.82], GLASS, { share: 1, style: 'glass' })
  pieces.wall([0, middle, 0], [width * 0.62, top - middle, depth * 0.62], LIGHT_GLASS, { share: 1, style: 'glass' })
  pieces.add('pyramid', [0, top, 0], [width * 0.62, 6, depth * 0.62], GOLD)
  pieces.add('cylinder', [0, top + 5, 0], [0.25, 6, 0.25], STONE)
}

/** No windows, and planks across the door. */
export const lockedHouse: Model = (pieces, { width, depth, height }) => {
  const top = wallTop(height)
  const front = -depth / 2
  pieces.wall([0, -foundation, 0], [width, top + foundation, depth], LOCKED_WALL, { share: 0, style: 'house' })
  pieces.add('box', [0, 0, front - 0.05], [1.7, 2, 0.2], DARK_WOOD)
  for (const tilt of [0.5, -0.5]) {
    pieces.add('box', [0, 1, front - 0.2], [2.4, 0.35, 0.15], PLANK, [0, 0, tilt])
  }
  pieces.add('pyramid', [0, top, 0], [width * EAVES, 2, depth * EAVES], LOCKED_ROOF)
}

function placesOn(width: number, depth: number, height: number): number {
  const { front, side, rows } = windowGrid(width, depth, height, 'house')
  return 2 * (front + side) * rows
}

function windowShare(files: number, places: number): number {
  return Math.min(1, config.houses.minWindowShare + files / places)
}

/** `share` is from 0 to 1. */
function pick(colors: readonly string[], share: number): string {
  return colors[Math.floor(share * colors.length)]!
}
