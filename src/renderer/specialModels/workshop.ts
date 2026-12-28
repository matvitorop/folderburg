import { config } from '../../shared/config'
import type { Model } from '../houses'
import { gear } from './details'

const ROOFS = 4

const { foundation } = config.ground

/** A brick hall with a zigzag roof, a big gear and a smoking chimney. */
export const workshop: Model = (pieces, { width, depth }) => {
  const [w, d] = [width * 0.98, depth * 0.88]
  // The hall stands back, so that the gear is still on the lot.
  const middle = depth * 0.04
  const front = middle - d / 2
  const top = 5.4
  pieces.wall([0, -foundation, middle], [w, foundation + top, d], '#b8664c', { share: 0.9, style: 'house' })
  const step = w / ROOFS
  for (let i = 0; i < ROOFS; i += 1) {
    const x = (i - (ROOFS - 1) / 2) * step
    pieces.add('gable', [x, top, middle], [d, 2.6, step], i % 2 ? '#74868c' : '#8396a0', [0, Math.PI / 2, 0])
    pieces.add('box', [x, top + 0.4, front], [step * 0.35, 0.9, 0.12], '#cfe9ea')
  }
  pieces.add('box', [width * 0.2, 0, front - 0.1], [3, 3.4, 0.3], '#4e6a74')
  gear(pieces, [-width * 0.2, 6.2, front - 0.45], 2.9)

  const chimney = { x: width * 0.36, z: depth * 0.3 }
  pieces.add('cylinder', [chimney.x, 0, chimney.z], [2, 15, 2], '#a5543d')
  pieces.add('cylinder', [chimney.x, 13.4, chimney.z], [2.3, 0.8, 2.3], '#f1eadb')
  for (let i = 0; i < 3; i += 1) {
    const puff = 1.9 + i * 0.9
    const position = [chimney.x + i * 1.3, 17 + i * 1.9, chimney.z + i * 0.4] as const
    pieces.add('ball', position, [puff, puff * 0.85, puff], '#f4f2ee')
  }
}
