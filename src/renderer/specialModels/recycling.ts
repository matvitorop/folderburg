import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { ground } from './details'

const WASTE = ['#8d6b52', '#5f8fa3', '#c9a04b', '#aa5555', '#777a78', '#7d9a63']
const CRANE = '#e8a02e'
const WHITE = '#fffdf5'
const IRON = '#5b5f61'

/** A green hall with the sign of recycling, and a crane over a pile of colorful waste. */
export const recycling: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.2, '#b9b6a4')
  const hall = { x: -width * 0.18, z: depth * 0.14 }
  pieces.add('box', [hall.x, 0.2, hall.z], [width * 0.56, 7, depth * 0.6], '#6f9d5b')
  pieces.add('box', [hall.x, 7.2, hall.z], [width * 0.6, 0.6, depth * 0.64], '#e8ecd9')
  pieces.add('cylinder', [-width * 0.36, 7, depth * 0.3], [1.5, 6, 1.5], '#d9d4c8')
  arrows(pieces, hall.x, 3.7, hall.z - depth * 0.3 - 0.15)

  const pile = { x: width * 0.33, z: -depth * 0.12 }
  pieces.add('box', [width * 0.17, 2.6, -depth * 0.02], [width * 0.4, 0.5, 1.6], '#4b4f52', [0, 0, -0.35])
  for (let i = 0; i < 46; i += 1) {
    const distance = Math.sqrt(i / 46) * 4.4
    const angle = i * 2.4
    const position = [
      pile.x + Math.cos(angle) * distance * 0.9,
      0.2 + Math.max(0, 3.4 - distance * 0.8),
      pile.z + Math.sin(angle) * distance
    ] as const
    pieces.add('box', position, [1.3, 1, 1.1], WASTE[i % WASTE.length]!, [i, i * 0.7, i * 0.3])
  }
  crane(pieces, { x: width * 0.14, z: depth * 0.38 }, pile)
}

/** Three arrows that follow each other around the center. */
function arrows(pieces: Pieces, x: number, y: number, z: number): void {
  for (let i = 0; i < 3; i += 1) {
    const angle = (i * 2 * Math.PI) / 3 + Math.PI / 2
    const [outX, outY] = [Math.cos(angle), Math.sin(angle)]
    // The bar grows inwards from its outer side.
    const outer = 1.78
    pieces.add('box', [x + outX * outer, y + outY * outer, z], [2.6, 0.7, 0.3], WHITE, [0, 0, angle + Math.PI / 2])
    const tip = [x + outX * 1.43 - outY * 1.25, y + outY * 1.43 + outX * 1.25, z] as const
    pieces.add('cone', tip, [1.5, 1.2, 0.35], WHITE, [0, 0, angle])
  }
}

function crane(pieces: Pieces, mast: { x: number; z: number }, load: { x: number; z: number }): void {
  const [dx, dz] = [load.x - mast.x, load.z - mast.z]
  pieces.add('box', [mast.x, 0.2, mast.z], [0.8, 11, 0.8], CRANE)
  const boom = [(mast.x + load.x) / 2, 10.6, (mast.z + load.z) / 2] as const
  pieces.add('box', boom, [0.7, 0.7, Math.hypot(dx, dz) + 0.8], CRANE, [0, Math.atan2(dx, dz), 0])
  pieces.add('cylinder', [load.x, 6.6, load.z], [0.12, 4.2, 0.12], IRON)
  for (const side of [-1, 1]) {
    pieces.add('box', [load.x + side * 0.6, 5.3, load.z], [0.35, 1.9, 1], IRON, [0, 0, side * 0.45])
  }
}
