import { config } from '../../shared/config'
import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { ground } from './details'

const STONE = '#b9b4aa'
const EDGE = '#a8a398'
const ROOF = '#4f7fa3'
const SHIELD = '#3f78a8'
const WHITE = '#fffdf5'
const GATE = '#5a4636'

const { foundation } = config.ground

/** A castle: walls with four round towers, and a keep with a shield. */
export const fortress: Model = (pieces, { width, depth }) => {
  ground(pieces, width * 1.02, depth * 1.02, 0.2, '#9fb07a')
  const [x, z] = [width * 0.4, depth * 0.4]
  for (const side of [-1, 1]) {
    pieces.add('box', [0, 0.2, side * z], [width * 0.8, 4.6, 1.4], STONE)
    pieces.add('box', [side * x, 0.2, 0], [1.4, 4.6, depth * 0.8], STONE)
    for (let i = 0; i < 8; i += 1) {
      pieces.add('box', [(i - 3.5) * width * 0.1, 4.8, side * z], [width * 0.05, 0.9, 1.4], EDGE)
    }
    for (let i = 0; i < 7; i += 1) {
      pieces.add('box', [side * x, 4.8, (i - 3) * depth * 0.11], [1.4, 0.9, depth * 0.055], EDGE)
    }
    for (const end of [-1, 1]) {
      pieces.add('cylinder', [side * x, 0, end * z], [3.8, 8, 3.8], STONE)
      pieces.add('cylinder', [side * x, 8, end * z], [4.4, 0.9, 4.4], EDGE)
      pieces.add('cone', [side * x, 8.9, end * z], [4.6, 4, 4.6], ROOF)
    }
  }
  pieces.add('box', [0, 0.2, -z - 0.1], [3.2, 3.8, 1.6], GATE)
  keep(pieces, width, depth, depth * 0.06)
}

function keep(pieces: Pieces, width: number, depth: number, z: number): void {
  const size = [width * 0.34, foundation + 11.2, depth * 0.34] as const
  pieces.wall([0, -foundation, z], size, '#c5c0b4', { share: 0.35, style: 'house' })
  for (let i = 0; i < 4; i += 1) {
    for (const side of [-1, 1]) {
      pieces.add('box', [(i - 1.5) * width * 0.095, 11.2, z + side * depth * 0.155], [width * 0.05, 1, 0.7], EDGE)
    }
  }
  pieces.add('pyramid', [0, 11.2, z], [width * 0.27, 4.6, depth * 0.27], ROOF)
  pieces.add('cylinder', [0, 15.6, z], [0.16, 3, 0.16], '#e6e2d6')
  pieces.add('box', [1.1, 17.3, z], [2.2, 1.2, 0.1], '#d9483f')

  const front = z - depth * 0.17 - 0.1
  pieces.add('box', [0, 7.4, front], [3.2, 2.6, 0.3], SHIELD)
  // The point of the shield looks down.
  pieces.add('cone', [0, 7.4, front], [3.2, 1.7, 0.3], SHIELD, [Math.PI, 0, 0])
  pieces.add('box', [0, 7, front - 0.18], [0.5, 2.6, 0.1], WHITE)
  pieces.add('box', [0, 8.1, front - 0.18], [2, 0.5, 0.1], WHITE)
}
