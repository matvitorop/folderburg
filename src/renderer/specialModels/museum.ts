import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { ground } from './details'

const BONE = '#fffaf0'
const EARTH = '#6f5b48'

/** A hall with a green dome, and the skeleton of a dinosaur in front of it. */
export const museum: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.2, '#d8cdb5')
  pieces.add('box', [0, 0.2, depth * 0.2], [width * 0.84, 5.6, depth * 0.44], '#e3d3b0')
  pieces.add('box', [0, 5.8, depth * 0.18], [width * 0.88, 0.7, depth * 0.54], '#fff3d6')
  pieces.add('dome', [0, 6.5, depth * 0.2], [width * 0.36, 4, width * 0.36], '#6fa39a')
  pieces.add('cone', [0, 10.3, depth * 0.2], [0.6, 2.2, 0.6], '#e0b04a')
  for (let i = 0; i < 8; i += 1) {
    // The door is between the two in the middle.
    if (i === 3 || i === 4) continue
    pieces.add('cylinder', [(i - 3.5) * width * 0.105, 0.2, -depth * 0.05], [0.8, 5.6, 0.8], '#fff8e6')
  }
  pieces.add('box', [0, 0.2, -depth * 0.03], [2.6, 3.8, 0.3], '#5a4636')
  skeleton(pieces, width, depth, -depth * 0.36)
}

/** The head is at -x, the tail at +x. */
function skeleton(pieces: Pieces, width: number, depth: number, z: number): void {
  pieces.add('box', [0, 0.2, z], [width * 0.86, 0.5, depth * 0.22], EARTH)
  for (let i = 0; i < 17; i += 1) {
    const share = i / 16
    const x = (share - 0.52) * width * 0.8
    const back = 5.2 + Math.sin(share * Math.PI) * 1.5
    const neck = Math.max(0, 0.24 - share) * 24
    const tail = Math.max(0, share - 0.7) * 13
    const y = back + neck - tail
    pieces.add('ball', [x, y, z], [1.5, 1.25, 1.3], BONE)
    if (i <= 5 || i >= 12) continue
    for (const side of [-1, 1]) {
      pieces.add('cylinder', [x, y - 2.9, z + side * 1.15], [0.38, 2.8, 0.38], BONE, [side * 0.3, 0, 0])
    }
  }
  for (const x of [-0.1 * width, 0.12 * width]) {
    for (const side of [-1, 1]) pieces.add('cylinder', [x, 0.6, z + side], [0.75, 5, 0.75], BONE)
  }
  pieces.add('box', [-width * 0.45, 10.8, z], [4, 1.9, 2], BONE, [0, 0, 0.12])
  pieces.add('box', [-width * 0.455, 9.9, z], [3.4, 0.7, 1.7], BONE, [0, 0, -0.18])
  pieces.add('box', [-width * 0.42, 11.7, z - 1.02], [0.6, 0.6, 0.1], EARTH)
}
