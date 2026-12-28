import { config } from '../../shared/config'
import type { Model } from '../houses'

const RED = '#c9553f'
const BLUE = '#3f78a8'

const { foundation } = config.ground

/** A yellow office with a huge envelope on the roof and a mailbox at the door. */
export const post: Model = (pieces, { width, depth }) => {
  // The office stands back, so that the mailbox is still on the lot.
  const middle = depth * 0.11
  const front = middle - depth * 0.39
  const size = [width, foundation + 7, depth * 0.78] as const
  pieces.wall([0, -foundation, middle], size, '#f0c65a', { share: 0.9, style: 'house' })
  pieces.add('box', [0, 7, middle], [width * 1.05, 0.6, depth * 0.83], '#fff6e2')
  pieces.add('box', [0, 7.6, middle], [width * 0.5, 1, depth * 0.4], '#e0b04a')

  const [bottom, w] = [8.4, width * 0.62]
  const h = w * 0.6
  pieces.add('box', [0, bottom, 0], [w, h, 1.1], '#fffdf5')
  for (const side of [-1, 1]) {
    pieces.add('box', [side * w * 0.25, bottom + h * 0.68, -0.6], [w * 0.55, 0.35, 0.3], RED, [0, 0, side * 0.5])
    pieces.add('box', [side * w * 0.26, bottom + h * 0.24, -0.6], [w * 0.52, 0.25, 0.2], '#d8cdb5', [0, 0, side * -0.62])
  }
  pieces.add('ball', [0, bottom + h * 0.45, -0.7], [1.7, 1.7, 0.7], RED)

  pieces.add('box', [0, 0, front - 0.1], [3, 3.6, 0.4], '#6b4a32')
  pieces.add('box', [0, 4, front - 1], [4.6, 0.35, 2], BLUE)
  const box = { x: width * 0.34, z: front - 1.6 }
  pieces.add('box', [box.x, 0, box.z], [1.8, 3, 1.6], BLUE)
  pieces.add('arch', [box.x, 3, box.z], [1.8, 0.9, 1.6], BLUE)
  pieces.add('box', [box.x, 2.2, box.z - 0.8], [1.2, 0.3, 0.1], '#1f3a52')
}
