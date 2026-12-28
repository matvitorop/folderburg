import type { Model } from '../houses'
import { ground } from './details'

const HALLS = ['#7f98a3', '#c98a4b', '#8aa07a']
const CRATES = ['#b98a56', '#a57848', '#c79a66']

/** Three round halls with crates in front of their gates. */
export const warehouse: Model = (pieces, { width, depth }) => {
  ground(pieces, width, depth, 0.2, '#c5bba4')
  HALLS.forEach((color, index) => {
    const x = (index - 1) * width * 0.33
    pieces.add('arch', [x, 0.2, depth * 0.08], [width * 0.29, width * 0.17, depth * 0.78], color)
    pieces.add('arch', [x, 0.2, -depth * 0.315], [width * 0.25, width * 0.145, 0.3], '#efe6d2')
    pieces.add('box', [x, 0.2, -depth * 0.33], [width * 0.13, 2.7, 0.3], '#5d4a3c')
    pieces.add('box', [x, 3.05, -depth * 0.335], [1.2, 0.5, 0.2], color)
  })
  // Five crates in a row, and four on top of them.
  for (let i = 0; i < 9; i += 1) {
    const isUpper = i > 4
    const x = ((i % 5) - 2) * width * 0.17 + (isUpper ? 1 : 0)
    const position = [x, isUpper ? 1.7 : 0.2, -depth * 0.45] as const
    pieces.add('box', position, [1.6, 1.5, 1.6], CRATES[i % CRATES.length]!, [0, i * 0.2, 0])
  }
}
