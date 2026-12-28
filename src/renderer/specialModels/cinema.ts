import { config } from '../../shared/config'
import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { disc } from './details'

const WALL = '#7d3646'
const LIGHT = '#f6d873'
const CREAM = '#fff3d6'

const { foundation } = config.ground

/** A dark red hall with a glowing canopy, a tall sign and two reels of film on the roof. */
export const cinema: Model = (pieces, { width, depth }) => {
  // The hall stands back, so that the canopy is still on the lot.
  const front = -depth * 0.32
  const middle = depth * 0.08
  pieces.add('box', [0, -foundation, middle], [width, foundation + 7, depth * 0.8], WALL)
  pieces.add('box', [0, 7, middle], [width * 1.04, 0.7, depth * 0.84], '#f2e3c4')
  pieces.add('arch', [0, 7.5, depth * 0.11], [width * 0.9, width * 0.21, depth * 0.7], '#93424f')

  pieces.add('box', [0, 0, front], [width * 0.7, 3, 0.5], '#2d2430')
  pieces.add('box', [0, 3, -depth * 0.42], [width * 0.86, 1.7, depth * 0.2], LIGHT)
  for (let i = 0; i < 9; i += 1) {
    pieces.add('ball', [(i - 4) * width * 0.095, 3.1, -depth * 0.52], [0.5, 0.5, 0.5], '#fff7d0')
  }

  const sign = { x: width * 0.38, z: front - 1.1 }
  pieces.add('box', [sign.x, 3, sign.z], [1.5, 12.5, 1.5], '#e4574c')
  for (let i = 0; i < 5; i += 1) {
    pieces.add('box', [sign.x, 5 + i * 2, sign.z - 0.8], [1, 1.2, 0.15], CREAM)
  }

  const reelZ = -depth * 0.29
  reel(pieces, -width * 0.23, 7.7, reelZ, 3.4)
  reel(pieces, width * 0.11, 7.7, reelZ, 2.6)
}

function reel(pieces: Pieces, x: number, bottom: number, z: number, radius: number): void {
  const y = bottom + radius
  disc(pieces, [x, y, z], 2 * radius, 0.8, '#3a3440')
  for (let i = 0; i < 5; i += 1) {
    const angle = (i * 2 * Math.PI) / 5 + 0.3
    const hole = [x + Math.cos(angle) * radius * 0.58, y + Math.sin(angle) * radius * 0.58, z] as const
    disc(pieces, hole, radius * 0.52, 1, LIGHT)
  }
}
