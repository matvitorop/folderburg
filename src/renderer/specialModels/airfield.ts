import { config } from '../../shared/config'
import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { ground } from './details'

const RED = '#c9553f'
const LIGHT = '#e6e2d6'
/** The height of the middle of the airship. */
const FLIGHT = 15.5

const { foundation } = config.ground

/** An airship moored to a mast, and its hangar. */
export const airfield: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.2, '#b9c98a')
  const hangar = { x: width * 0.22, z: depth * 0.2 }
  const walls = [width * 0.4, foundation + 4.2, depth * 0.4] as const
  pieces.wall([hangar.x, -foundation, hangar.z], walls, LIGHT, { share: 1, style: 'house' })
  const roof = [depth * 0.4, depth * 0.15, width * 0.4] as const
  pieces.add('arch', [hangar.x, 4.2, hangar.z], roof, '#7fa3b3', [0, Math.PI / 2, 0])

  const mast = -width * 0.2
  pieces.add('cylinder', [mast, 0.2, 0], [1.6, 9, 1.6], LIGHT)
  pieces.add('cone', [mast, 9.2, 0], [2.4, 1.6, 2.4], RED)
  pieces.add('cylinder', [mast, 10.4, 0], [0.12, 2.8, 0.12], '#555555')
  airship(pieces, width, -depth * 0.05)
}

function airship(pieces: Pieces, width: number, z: number): void {
  for (let i = 0; i < 9; i += 1) {
    const along = (i - 4) / 4.6
    const thickness = 6 * Math.sqrt(1 - along * along)
    const position = [along * width * 0.46, FLIGHT, z] as const
    pieces.add('ball', position, [width * 0.21, thickness, thickness], i % 2 ? '#f4f0e6' : '#6fa9c4')
  }
  pieces.add('box', [0, FLIGHT - 4.1, z], [width * 0.24, 1.3, 1.8], '#8c6a48')
  for (let i = 0; i < 4; i += 1) {
    pieces.add('box', [(i - 1.5) * width * 0.05, FLIGHT - 3.6, z - 0.92], [0.7, 0.5, 0.1], '#d6eaf0')
  }
  const tail = width * 0.44
  for (const side of [-2.2, 2.2]) {
    pieces.add('box', [tail, FLIGHT + side - 1.1, z], [3, 2.2, 0.25], RED)
    pieces.add('box', [tail, FLIGHT - 0.1, z + side], [3, 0.25, 2.4], RED)
  }
}
