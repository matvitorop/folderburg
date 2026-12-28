import { config } from '../../shared/config'
import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { disc, ground } from './details'

const STONE = '#f0e4c9'
const LIGHT_STONE = '#fff8e6'
const COPPER = '#5fa08f'
const GOLD = '#e0b04a'
const HAND = '#33302c'

const { foundation } = config.ground

/** Two wings, a portico with columns, and a clock tower with a flag. */
export const townHall: Model = (pieces, { width, depth }) => {
  const unit = Math.min(width, depth * 1.3) / 18
  const [w, d] = [18 * unit, 13 * unit]
  const floor = 0.5
  ground(pieces, w * 1.12, d * 1.16, floor, '#c9bda4')
  pieces.add('box', [0, floor, -d * 0.48], [w * 0.42, 0.4, d * 0.18], '#d8cdb5')

  const windows = { share: 1, style: 'block' } as const
  const roof = floor + 6.5 * unit
  pieces.wall([0, -foundation, 0], [w, foundation + roof, d * 0.72], STONE, windows)
  pieces.add('gable', [0, roof, 0], [w * 0.62, 3.2 * unit, d * 0.78], COPPER)
  const wingRoof = floor + 8 * unit
  for (const x of [-0.4 * w, 0.4 * w]) {
    pieces.wall([x, -foundation, 0], [w * 0.24, foundation + wingRoof, d * 0.92], STONE, windows)
    pieces.add('pyramid', [x, wingRoof, 0], [w * 0.27, 4.4 * unit, d * 0.98], COPPER)
    pieces.add('cylinder', [x, wingRoof + 4 * unit, 0], [0.16, 1.8 * unit, 0.16], GOLD)
  }

  for (let i = 0; i < 6; i += 1) {
    pieces.add('cylinder', [(i - 2.5) * w * 0.072, floor, -d * 0.43], [0.8 * unit, 6 * unit, 0.8 * unit], LIGHT_STONE)
  }
  pieces.add('box', [0, floor + 6 * unit, -d * 0.42], [w * 0.46, 0.7 * unit, d * 0.13], LIGHT_STONE)
  pieces.add('gable', [0, floor + 6.7 * unit, -d * 0.42], [w * 0.46, 2.2 * unit, d * 0.15], '#fff3d6')

  tower(pieces, unit, floor, -d * 0.08)
}

function tower(pieces: Pieces, unit: number, floor: number, z: number): void {
  const at = (height: number): number => floor + height * unit
  const box = (y: number, size: number, height: number, color: string): void =>
    pieces.add('box', [0, at(y), z], [size * unit, height * unit, size * unit], color)

  pieces.wall([0, at(6), z], [5 * unit, 14 * unit, 5 * unit], STONE, { share: 0.6, style: 'house' })
  box(20, 6, 0.8, LIGHT_STONE)
  box(20.8, 4.8, 4.4, '#f7ecd2')
  for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]] as const) clock(pieces, unit, at(23), z, dx, dz)

  pieces.add('pyramid', [0, at(25.2), z], [6 * unit, 3 * unit, 6 * unit], COPPER)
  pieces.add('cone', [0, at(27), z], [2.6 * unit, 8 * unit, 2.6 * unit], COPPER)
  pieces.add('ball', [0, at(35.3), z], [unit, unit, unit], '#f0c048')
  pieces.add('cylinder', [0, at(35), z], [0.14, 4 * unit, 0.14], GOLD)
  pieces.add('box', [1.1 * unit, at(38.1), z], [2.2 * unit, 0.7 * unit, 0.1], '#3f78c4')
  pieces.add('box', [1.1 * unit, at(37.4), z], [2.2 * unit, 0.7 * unit, 0.1], '#f2cf4a')
}

/** On the side of the tower that looks to (dx, dz). It is always three o'clock. */
function clock(pieces: Pieces, unit: number, y: number, z: number, dx: number, dz: number): void {
  const face = 2.44 * unit
  disc(pieces, [dx * face, y, z + dz * face], 3.5 * unit, 0.18, '#fffdf5', dx === 0 ? 'z' : 'x')
  const front = face + 0.13
  /** The size along the wall, whichever way it looks. */
  const flat = (along: number): readonly [number, number] => (dx === 0 ? [along * unit, 0.1] : [0.1, along * unit])
  const [minuteWidth, minuteDepth] = flat(0.25)
  pieces.add('box', [dx * front, y, z + dz * front], [minuteWidth, 1.4 * unit, minuteDepth], HAND)
  const [hourWidth, hourDepth] = flat(1.1)
  // To the right of somebody who looks at the clock.
  const right = 0.5 * unit
  pieces.add(
    'box',
    [dx * front + dz * right, y - 0.11 * unit, z + dz * front - dx * right],
    [hourWidth, 0.22 * unit, hourDepth],
    HAND
  )
}
