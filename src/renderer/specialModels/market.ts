import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { ground } from './details'

const AWNINGS = ['#d9483f', '#3f86b8', '#e39a34', '#5f9a6a']
const GOODS = ['#e4574c', '#f2b33d', '#7fb04f', '#e08a4b']
const WOOD = '#8c6a48'

/** Stalls with striped awnings around a well. */
export const market: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.2, '#dccfb3')
  let index = 0
  for (const z of [-0.36, 0, 0.36]) {
    for (const x of [-0.36, -0.12, 0.12, 0.36]) {
      // The well is in the middle.
      if (z === 0 && Math.abs(x) < 0.2) continue
      stall(pieces, x * width, z * depth, index)
      index += 1
    }
  }

  pieces.add('cylinder', [0, 0.2, 0], [3.6, 1.2, 3.6], '#cfc4ae')
  pieces.add('cylinder', [0, 1.2, 0], [2.8, 0.25, 2.8], '#7fc0d0')
  for (const x of [-1.5, 1.5]) pieces.add('box', [x, 0.6, 0], [0.3, 3.4, 0.3], WOOD)
  pieces.add('pyramid', [0, 4, 0], [4.4, 1.8, 3.4], '#b9573c')
}

function stall(pieces: Pieces, x: number, z: number, index: number): void {
  for (const dx of [-1.6, 1.6]) {
    for (const dz of [-1.2, 1.2]) pieces.add('cylinder', [x + dx, 0.2, z + dz], [0.16, 2.5, 0.16], WOOD)
  }
  pieces.add('box', [x, 0.2, z], [3.4, 1, 1.8], '#a9794e')
  for (let i = 0; i < 5; i += 1) {
    const color = i % 2 ? '#fff6e2' : AWNINGS[index % AWNINGS.length]!
    // The awning is lower at the front, where the buyers stand.
    pieces.add('box', [x + (i - 2) * 0.78, 2.6, z], [0.78, 0.22, 3.4], color, [-0.22, 0, 0])
  }
  for (let i = 0; i < 4; i += 1) {
    pieces.add('ball', [x + (i - 1.5) * 0.7, 1.4, z], [0.55, 0.5, 0.7], GOODS[(i + index) % GOODS.length]!)
  }
}
