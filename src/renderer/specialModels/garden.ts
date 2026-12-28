import type { Model } from '../houses'
import type { Pieces } from '../shapes'
import { ground } from './details'

const FLOWERS = ['#e0567a', '#f2b33d', '#b06fc0', '#f7f1e4', '#e4574c', '#6fa3d8']
const CROWNS = ['#f0a8bd', '#86b25a', '#f4c3d0']
const ORCHARD = ['#86b25a', '#79a552', '#94bd62']
const APPLE = '#d9483f'
const HEDGE = '#5f8f4a'
const PATH = '#e8d9b5'
const STONE = '#e9e2d2'
const WATER = '#7fc0d0'
const TRUNK = '#7a5f45'

/** One of three, so that a district of photos does not repeat itself. */
export const garden: Model = (pieces, input) => {
  const gardens = [flowerGarden, orchard, park]
  gardens[input.seed % gardens.length]!(pieces, input)
}

/** Rows of round trees with apples on both sides of a path. */
const orchard: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.25, '#b7cc84')
  ground(pieces, width * 0.96, 1.8, 0.32, PATH)
  for (const [row, z] of [-0.36, -0.17, 0.17, 0.36].entries()) {
    for (let column = 0; column < 6; column += 1) {
      const x = (column - 2.5) * width * 0.155
      tree(pieces, x, z * depth, ORCHARD[(row + column) % ORCHARD.length]!)
      for (let i = 0; i < 3; i += 1) {
        const angle = (i * 2 * Math.PI) / 3 + row + column
        pieces.add('ball', [x + Math.cos(angle) * 1.3, 2.7 + i * 0.3, z * depth + Math.sin(angle) * 1.3], [0.45, 0.45, 0.45], APPLE)
      }
    }
  }
  for (const x of [-0.3, 0.05, 0.33]) {
    pieces.add('box', [x * width, 0.3, 0.3], [1.3, 0.6, 0.9], '#b98a55')
    pieces.add('box', [x * width, 0.9, 0.3], [1.1, 0.15, 0.7], APPLE)
  }
}

/** A pond with water lilies, a pavilion and a hedge around them, open at the street. */
const park: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.25, '#9dbf72')
  const [sideX, sideZ] = [width * 0.47, depth * 0.47]
  const hedge = (x: number, z: number, sizeX: number, sizeZ: number): void =>
    pieces.add('box', [x, 0.2, z], [sizeX, 1.3, sizeZ], HEDGE)
  hedge(0, sideZ, 2 * sideX, 0.9)
  for (const side of [-1, 1]) {
    hedge(side * sideX, 0, 0.9, 2 * sideZ)
    hedge(side * sideX * 0.58, -sideZ, sideX * 0.84, 0.9)
  }
  // From the entrance to the pavilion.
  const pavilion = { x: width * 0.2, z: depth * 0.16 }
  pieces.add('box', [0, 0, (pavilion.z - sideZ) / 2], [1.6, 0.31, pavilion.z + sideZ], PATH)
  pieces.add('box', [pavilion.x / 2, 0, pavilion.z], [pavilion.x + 1.6, 0.33, 1.6], PATH)

  pieces.add('cylinder', [pavilion.x, 0, pavilion.z], [6.4, 0.6, 6.4], STONE)
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i + 0.5) * Math.PI) / 3
    const position = [pavilion.x + Math.cos(angle) * 2.6, 0.6, pavilion.z + Math.sin(angle) * 2.6] as const
    pieces.add('cylinder', position, [0.4, 2.6, 0.4], '#ffffff')
  }
  pieces.add('cone', [pavilion.x, 3.2, pavilion.z], [7, 2, 7], '#b8664c')

  const pond = { x: -width * 0.24, z: -depth * 0.08 }
  pieces.add('cylinder', [pond.x, 0, pond.z], [8.8, 0.4, 8.2], STONE)
  pieces.add('cylinder', [pond.x, 0, pond.z], [8, 0.46, 7.4], WATER)
  for (const [index, [x, z]] of ([[-1.9, 1.2], [1.4, 1.9], [0.6, -1.7], [-1.2, -1.5]] as const).entries()) {
    pieces.add('cylinder', [pond.x + x, 0.4, pond.z + z], [1, 0.12, 1], '#6f9d5b')
    if (index % 2 === 0) pieces.add('ball', [pond.x + x, 0.65, pond.z + z], [0.45, 0.4, 0.45], CROWNS[0]!)
  }

  for (const [index, [x, z]] of ([[-0.36, 0.33], [-0.14, 0.34], [0.38, -0.3], [0.2, -0.3]] as const).entries()) {
    tree(pieces, x * width, z * depth, ORCHARD[index % ORCHARD.length]!)
  }
}

function tree(pieces: Pieces, x: number, z: number, crown: string): void {
  pieces.add('cylinder', [x, 0, z], [0.4, 1.8, 0.4], TRUNK)
  pieces.add('ball', [x, 3, z], [2.9, 2.9, 2.9], crown)
}

/** Flower beds between paths, a fountain, blooming trees and a greenhouse. */
const flowerGarden: Model = (pieces, { width, depth }) => {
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
  pieces.add('cylinder', [0, 0.5, 0], [3.8, 0.35, 3.8], WATER)
  pieces.add('cylinder', [0, 0.6, 0], [0.7, 1.8, 0.7], STONE)
  pieces.add('cylinder', [0, 2.2, 0], [2, 0.3, 2], STONE)
  pieces.add('cone', [0, 2.4, 0], [1, 1.7, 1], '#c5e6ee')

  for (const [index, z] of [-0.42, 0, 0.42].entries()) {
    for (const [side, x] of [-0.44, 0.44].entries()) {
      tree(pieces, x * width, z * depth, CROWNS[(index + side) % CROWNS.length]!)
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
