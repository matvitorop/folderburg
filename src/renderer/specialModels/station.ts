import { config } from '../../shared/config'
import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { disc, ground } from './details'

const BRICK = '#d99c7f'
const TILE = '#8f4a3a'
const DARK = '#333333'
const ALONG_X = [0, Math.PI / 2, 0] as const

const { foundation } = config.ground

/** A glass hall over the rails, a brick house with a clock tower, and a train that leaves. */
export const station: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.3, '#c9bfa9')
  const rails = depth * 0.12
  const hall = { from: -width * 0.48, to: width * 0.2 }
  const length = hall.to - hall.from
  const middle = (hall.from + hall.to) / 2
  pieces.add('arch', [middle, 0.3, rails], [depth * 0.72, depth * 0.475, length], '#9fc3cd', ALONG_X)
  for (let i = 0; i < 6; i += 1) {
    const x = hall.from + 0.3 + (i * (length - 0.6)) / 5
    pieces.add('arch', [x, 0.3, rails], [depth * 0.75, depth * 0.5, 0.5], '#5f7078', ALONG_X)
  }
  // The dark gate from which the train comes.
  pieces.add('arch', [hall.to, 0.3, rails], [depth * 0.6, depth * 0.38, 0.3], '#3d4a50', ALONG_X)

  const house = -depth * 0.36
  const block = { share: 1, style: 'block' } as const
  pieces.wall([0, -foundation, house], [width * 0.6, foundation + 6.8, depth * 0.2], BRICK, block)
  pieces.add('gable', [0, 6.8, house], [width * 0.63, 2.4, depth * 0.24], TILE)
  clockTower(pieces, -width * 0.36, house)
  train(pieces, width * 0.11, rails)
  for (const z of [-0.7, 0.7]) pieces.add('box', [width * 0.26, 0.3, rails + z], [width * 0.53, 0.2, 0.2], '#6b6f72')
}

function clockTower(pieces: Pieces, x: number, z: number): void {
  pieces.wall([x, -foundation, z], [4, foundation + 12.3, 4], BRICK, { share: 0.7, style: 'house' })
  pieces.add('pyramid', [x, 12.3, z], [4.8, 4, 4.8], TILE)
  const front = z - 2.05
  disc(pieces, [x, 10.4, front], 2.6, 0.25, '#fffdf5')
  pieces.add('box', [x, 10.4, front - 0.17], [0.2, 1, 0.1], DARK)
  // Three o'clock: +x is on the left of somebody who looks at the front.
  pieces.add('box', [x - 0.35, 10.3, front - 0.17], [0.8, 0.18, 0.1], DARK)
}

function train(pieces: Pieces, start: number, z: number): void {
  for (let i = 0; i < 3; i += 1) {
    const x = start + i * 4.7
    pieces.add('box', [x, 0.9, z], [4.4, 2.6, 2.6], i === 2 ? '#d9483f' : '#3f78a8')
    for (const side of [-1, 1]) {
      pieces.add('box', [x, 2.2, z + side * 1.33], [3.7, 0.7, 0.08], '#d6eaf0')
      for (const wheel of [-1.3, 1.3]) disc(pieces, [x + wheel, 0.9, z + side * 1.3], 1, 0.2, DARK)
    }
  }
}
