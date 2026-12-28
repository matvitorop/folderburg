import { createRandom } from '../../core/random'
import type { Model } from '../houses'
import { ground } from './details'

const CONTAINERS = ['#d9574a', '#3f86b8', '#e0a63c', '#5f9a6a', '#8c6aa5', '#d97f3f', '#eee6d6']
const CRANE = '#e8a02e'
/** Higher piles would touch the container on the hook. */
const MAX_PILE = 3

/** Piles of containers under a yellow crane. */
export const port: Model = (pieces, { width, depth, seed }) => {
  const random = createRandom(seed)
  const container = (x: number, y: number, z: number): void =>
    pieces.add(
      'box',
      [x, y, z],
      [width * 0.27, 1.8, depth * 0.19],
      CONTAINERS[Math.floor(random() * CONTAINERS.length)]!
    )
  ground(pieces, width * 1.08, depth * 1.05, 0.3, '#bdb7a9')
  for (const row of [-1, 0, 1]) {
    for (const column of [-1, 0, 1]) {
      const pile = 1 + Math.floor(random() * MAX_PILE)
      for (let i = 0; i < pile; i += 1) {
        container((column * 0.29 - 0.05) * width, 0.3 + i * 1.9, (row * 0.24 + 0.08) * depth)
      }
    }
  }

  const top = 13
  for (const z of [-0.47 * depth, 0.47 * depth]) {
    for (const x of [-0.5 * width, 0.5 * width]) pieces.add('box', [x, 0.3, z], [0.55, top, 0.55], CRANE)
    pieces.add('box', [0, top, z], [width * 1.05, 0.8, 0.7], CRANE)
  }
  const hook = { x: width * 0.05, z: -depth * 0.2 }
  pieces.add('box', [hook.x, top + 0.6, 0], [1.5, 1, depth * 1.05], CRANE)
  pieces.add('box', [hook.x, top - 0.6, hook.z], [2, 1.5, 1.8], '#fff3d6')
  pieces.add('cylinder', [hook.x, 8, hook.z], [0.1, 5, 0.1], '#444444')
  container(hook.x, 6.3, hook.z)
}
