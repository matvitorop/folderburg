import type { Model } from '../houses'
import { ground } from './details'

const FLOWERS = ['#e0567a', '#f2b33d', '#b06fc0', '#f7f1e4', '#e4574c', '#6fa3d8']
const CROWNS = ['#f0a8bd', '#86b25a', '#f4c3d0']
const PATH = '#e8d9b5'
const STONE = '#e9e2d2'

/** Flower beds between paths, a fountain, blooming trees and a greenhouse. */
export const garden: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.25, '#a9c777')
  ground(pieces, width * 0.94, 1.1, 0.32, PATH)
  ground(pieces, 1.1, depth * 0.94, 0.3, PATH)

  for (const [bed, [sideX, sideZ]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
    for (let row = 0; row < 3; row += 1) {
      // The greenhouse stands behind the first row.
      const isBehind = sideZ === 1 && row > 0
      for (let column = isBehind ? 3 : 0; column < 5; column += 1) {
        const x = sideX! * width * (0.1 + column * 0.075)
        const z = sideZ! * depth * (0.13 + row * 0.105)
        pieces.add('ball', [x, 0.45, z], [0.95, 0.8, 0.95], FLOWERS[(row + bed) % FLOWERS.length]!)
      }
    }
  }

  pieces.add('cylinder', [0, 0, 0], [4.6, 0.8, 4.6], STONE)
  pieces.add('cylinder', [0, 0.5, 0], [3.8, 0.35, 3.8], '#7fc0d0')
  pieces.add('cylinder', [0, 0.6, 0], [0.7, 1.8, 0.7], STONE)
  pieces.add('cylinder', [0, 2.2, 0], [2, 0.3, 2], STONE)
  pieces.add('cone', [0, 2.4, 0], [1, 1.7, 1], '#c5e6ee')

  for (const [index, z] of [-0.42, 0, 0.42].entries()) {
    for (const [side, x] of [-0.44, 0.44].entries()) {
      pieces.add('cylinder', [x * width, 0, z * depth], [0.4, 1.8, 0.4], '#7a5f45')
      pieces.add('ball', [x * width, 3, z * depth], [2.9, 2.9, 2.9], CROWNS[(index + side) % CROWNS.length]!)
    }
  }

  const z = depth * 0.33
  pieces.add('box', [0, 0.2, z], [width * 0.44, 0.5, depth * 0.2], STONE)
  pieces.add('box', [0, 0.7, z], [width * 0.42, 2, depth * 0.18], '#cfe9ea')
  pieces.add('arch', [0, 2.7, z], [depth * 0.18, depth * 0.09, width * 0.42], '#bfe0e4', [0, Math.PI / 2, 0])
  for (let i = 0; i < 6; i += 1) {
    pieces.add('box', [(i - 2.5) * width * 0.082, 0.7, z], [0.14, 2.1, depth * 0.19], '#ffffff')
  }
}
