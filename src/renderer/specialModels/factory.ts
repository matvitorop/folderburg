import { config } from '../../shared/config'
import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { gearColor, ground } from './details'

const PIPE = '#c98a4b'
const RED = '#c9553f'
const LIGHT = '#d9d4c8'

const { foundation } = config.ground

/** A hall with three chimneys and two tanks; a wrench and a hammer cross on its roof. */
export const factory: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.2, '#c9bfa9')
  const hall = { x: -width * 0.12, z: depth * 0.1 }
  const walls = [width * 0.62, foundation + 6.2, depth * 0.6] as const
  pieces.wall([hall.x, -foundation, hall.z], walls, '#8fa9b3', { share: 1, style: 'block' })
  pieces.add('box', [hall.x, 6.2, hall.z], [width * 0.65, 0.5, depth * 0.63], '#f1eadb')
  for (let i = 0; i < 3; i += 1) {
    const x = (i * 0.17 - 0.32) * width
    pieces.add('cylinder', [x, 6, depth * 0.2], [1.5, 9 + i * 1.4, 1.5], LIGHT)
    pieces.add('cylinder', [x, 13 + i * 1.4, depth * 0.2], [1.7, 1, 1.7], RED)
  }

  const tank = { size: 4.6, height: 8 }
  for (const z of [-0.16 * depth, 0.26 * depth]) {
    const x = width * 0.32
    pieces.add('cylinder', [x, 0.2, z], [tank.size, tank.height, tank.size], '#e6e2d6')
    pieces.add('dome', [x, 0.2 + tank.height, z], [tank.size, 1.4, tank.size], PIPE)
    pieces.add('cylinder', [x, tank.height / 2, z], [tank.size * 1.04, 0.5, tank.size * 1.04], PIPE)
  }
  pieces.add('cylinder', [width * 0.12, 4, -depth * 0.1], [0.7, width * 0.18, 0.7], PIPE, [0, 0, -Math.PI / 2])
  tools(pieces, hall.x, 8.2, -depth * 0.1)
}

function tools(pieces: Pieces, x: number, y: number, z: number): void {
  const wrench = z - 0.6
  pieces.add('box', [x, y, wrench], [8.4, 1.3, 0.8], gearColor, [0, 0, 0.6])
  pieces.add('ring', [x + 4.1, y + 3.6, wrench], [2.8, 2.8, 12], gearColor)
  const hammer = z + 0.6
  pieces.add('box', [x, y, hammer], [8.4, 1.1, 0.8], '#5f7078', [0, 0, -0.6])
  pieces.add('box', [x - 3.4, y + 2.3, hammer], [1.9, 3.6, 1.7], RED, [0, 0, -0.6])
}
