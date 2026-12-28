import type { Model } from '../houses'
import { ground } from './details'

const SHELLS = [
  { scale: 1, color: '#fffaf0' },
  { scale: 0.8, color: '#efe8da' },
  { scale: 0.6, color: '#fffaf0' }
]
const NOTE = '#33302c'

/** White shells that lean over a glass front, and a note next to them. */
export const concertHall: Model = (pieces, { width, depth }) => {
  ground(pieces, width * 1.05, depth * 1.05, 0.6, '#cfc4ae')
  SHELLS.forEach(({ scale, color }, index) => {
    for (const side of [-1, 1]) {
      // Leaning lifts the back edge, so the shells begin a little lower than the ground.
      const position = [side * width * 0.2, -0.4, depth * (index * 0.25 - 0.22)] as const
      const size = [width * 0.44 * (1.05 - index * 0.08), width * 0.475 * scale, depth * 0.42] as const
      pieces.add('dome', position, size, color, [-0.32, 0, side * -0.13])
    }
  })
  pieces.add('box', [0, 0.6, -depth * 0.46], [width * 0.62, 2.3, 0.5], '#5f8fa3')
  pieces.add('box', [0, 2.9, -depth * 0.47], [width * 0.7, 0.35, 0.9], '#e0b04a')

  const [x, z] = [width * 0.43, -depth * 0.42]
  pieces.add('cylinder', [x, 0.6, z], [0.3, 6, 0.3], NOTE)
  pieces.add('ball', [x - 0.75, 1.5, z], [2, 1.5, 1.3], NOTE)
  pieces.add('box', [x + 0.7, 5.4, z], [1.6, 1.1, 0.25], NOTE, [0, 0, -0.4])
}
