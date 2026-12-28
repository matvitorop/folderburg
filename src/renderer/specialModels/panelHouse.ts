import { config } from '../../shared/config'
import type { Model } from '../houses'

const HEIGHT = 15.5
/** The windows of the wall have this many rows. */
const FLOORS = 7
const DOORS = ['#5f8fa3', '#c98a4b', '#7a9a63']
const BALCONIES = ['#e9e2d2', '#bcd0d6', '#e0c79a']

const { foundation } = config.ground

/** A long block of flats made of equal sections, each with its own entrance and balconies. */
export const panelHouse: Model = (pieces, { width, depth }) => {
  const sections = Math.max(3, Math.round(width / 7))
  const step = width / sections
  const d = depth * 0.84
  // The block stands back, so that the entrances are still on the lot.
  const middle = depth * 0.06
  const front = middle - d / 2
  for (let i = 0; i < sections; i += 1) {
    const x = (i - (sections - 1) / 2) * step
    const size = [step - 0.12, foundation + HEIGHT, d] as const
    pieces.wall([x, -foundation, middle], size, i % 2 ? '#d3d6d1' : '#dcd8cb', { share: 1, style: 'block' })
    pieces.add('box', [x, HEIGHT, middle], [step, 0.5, d * 1.05], '#a9aca8')
    pieces.add('box', [x, HEIGHT + 0.5, middle], [1.8, 1.5, 1.8], '#b9bbb6')
    pieces.add('cylinder', [x + 1.7, HEIGHT, middle + 0.6], [0.12, 3.2, 0.12], '#77797a')
    pieces.add('box', [x, 0, front - 0.6], [2, 2.2, 1.2], DOORS[i % DOORS.length]!)
    for (let floor = 1; floor < FLOORS; floor += 1) {
      const y = floor * ((HEIGHT - 0.3) / FLOORS) + 0.2
      pieces.add('box', [x + step * 0.28, y, front - 0.35], [1.5, 0.8, 0.7], BALCONIES[(floor + i) % BALCONIES.length]!)
    }
  }
}
