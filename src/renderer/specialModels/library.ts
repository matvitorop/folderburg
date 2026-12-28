import { config } from '../../shared/config'
import type { Model } from '../houses'
import { ground } from './details'

const BOOKS = [
  { height: 1.7, turn: 0.08, color: '#b4493f' },
  { height: 1.4, turn: -0.12, color: '#3f7391' },
  { height: 2, turn: 0.16, color: '#d8a441' },
  { height: 1.5, turn: -0.06, color: '#5f8a5a' }
]
const PAPER = '#fff8e6'

const { foundation } = config.ground

/** Columns under a pile of huge books; the one on top is open. */
export const library: Model = (pieces, { width, depth }) => {
  ground(pieces, width * 1.08, depth * 1.08, 0.8, '#d8cdb5')
  const walls = [width * 0.9, foundation + 6.8, depth * 0.72] as const
  pieces.wall([0, -foundation, depth * 0.08], walls, '#efe3cc', { share: 1, style: 'block' })
  for (let i = 0; i < 7; i += 1) {
    pieces.add('cylinder', [(i - 3) * width * 0.135, 0.8, -depth * 0.4], [0.95, 5.8, 0.95], '#fffaf0')
  }
  pieces.add('box', [0, 6.6, -depth * 0.02], [width, 0.9, depth * 0.94], '#fff3d6')

  let y = 7.5
  BOOKS.forEach(({ height, turn, color }, index) => {
    const scale = 0.9 - index * 0.09
    const rotation = [0, turn, 0] as const
    pieces.add('box', [0, y, 0], [width * 0.86 * scale, height, depth * 0.76 * scale], color, rotation)
    // The pages look out of the cover on one side.
    const out = width * 0.03
    const pages = [width * 0.87 * scale, height - 0.4, depth * 0.7 * scale] as const
    pieces.add('box', [Math.cos(turn) * out, y + 0.2, -Math.sin(turn) * out], pages, PAPER, rotation)
    y += height
  })
  for (const side of [-1, 1]) {
    const tilt = [0, 0, side * 0.2] as const
    pieces.add('box', [side * width * 0.16, y + 0.45, 0], [width * 0.35, 0.25, depth * 0.45], '#7a5587', tilt)
    pieces.add('box', [side * width * 0.16, y + 0.75, 0], [width * 0.33, 0.3, depth * 0.42], '#fffdf5', tilt)
  }
}
