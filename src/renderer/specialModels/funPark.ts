import { createRandom, type Random } from '../../core/random'
import { config } from '../../shared/config'
import type { Model, ModelInput } from '../houses'
import type { Pieces } from '../shapes'
import { disc, ground } from './details'

type Ride = (pieces: Pieces, input: ModelInput, random: Random) => void

const WHITE = '#f7f1e4'
const CREAM = '#fff3d6'
const RED = '#d9483f'
const BLUE = '#3f86b8'
const YELLOW = '#f2c14a'

const { foundation } = config.ground

/** The main one is the wheel; the others are smaller rides, so that a park does not repeat itself. */
export const funPark: Model = (pieces, input) => {
  const random = createRandom(input.seed)
  const ride = input.isMain ? wheel : pick([tent, coaster, carousel], random)
  ride(pieces, input, random)
}

const wheel: Ride = (pieces, { width, depth }) => {
  const cabins = ['#e4574c', '#f2b33d', '#4fa9c9', '#6cb36a', '#b06fc0', '#f08a4b']
  const radius = Math.min(width * 0.48, depth * 0.54)
  const hub = radius + 1.8
  ground(pieces, width * 0.9, depth * 0.6, 0.3, '#d8c8a8')
  for (const side of [-1, 1]) {
    const z = side * 1.1
    for (const share of [1, 0.75]) {
      const size = 2 * radius * share
      pieces.add('ring', [0, hub, z], [size, size, size], WHITE)
    }
    for (let i = 0; i < 6; i += 1) {
      pieces.add('box', [0, hub, z], [2 * radius, 0.16, 0.16], WHITE, [0, 0, (i * Math.PI) / 6])
    }
    for (const foot of [-0.45 * radius, 0.45 * radius]) {
      const length = Math.hypot(foot, hub)
      pieces.add('box', [foot, 0, side * 2], [0.45, length, 0.4], '#d3574b', [0, 0, Math.atan2(foot, hub)])
    }
  }
  disc(pieces, [0, hub, 0], 1.6, 4.6, '#f2b33d')
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI) / 6 + 0.13
    const [x, y] = [Math.cos(angle) * radius, hub + Math.sin(angle) * radius]
    pieces.add('box', [x, y - 1.5, 0], [1.5, 1.3, 1.3], cabins[i % cabins.length]!)
    pieces.add('cone', [x, y - 0.2, 0], [1.9, 0.7, 1.9], '#fff6e0')
  }
}

const carousel: Ride = (pieces, { width, depth }, random) => {
  const color = pick(['#e4574c', '#4fa9c9', '#e58fb0'], random)
  const horses = ['#ffffff', '#f2b33d', '#8c5a3c', '#dddddd']
  const size = Math.min(width, depth) * 0.95
  const roof = { radius: size * 0.56, height: 3.4, bottom: 4.6 }
  pieces.add('cylinder', [0, -foundation, 0], [size, foundation + 0.7, size], '#e9d7b4')
  pieces.add('cylinder', [0, 0.7, 0], [size * 0.24, 4, size * 0.24], '#f7e9c8')
  pieces.add('cylinder', [0, 4.1, 0], [2 * roof.radius, 0.6, 2 * roof.radius], CREAM)
  pieces.add('cone', [0, roof.bottom, 0], [2 * roof.radius, roof.height, 2 * roof.radius], color)
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4
    const [x, z] = [Math.cos(angle), Math.sin(angle)]
    // A stripe lies on the slope of the roof.
    const slope = Math.atan2(roof.height, roof.radius)
    pieces.add(
      'box',
      [(x * roof.radius) / 2, roof.bottom + roof.height / 2, (z * roof.radius) / 2],
      [Math.hypot(roof.height, roof.radius) * 0.94, 0.12, size * 0.09],
      CREAM,
      [0, -angle, -slope]
    )
    pieces.add('cylinder', [x * size * 0.4, 0.7, z * size * 0.4], [0.16, 3.5, 0.16], YELLOW)
    pieces.add('box', [x * size * 0.4, 1.6, z * size * 0.4], [0.5, 0.8, 1.3], horses[i % 4]!, [0, -angle, 0])
  }
  pieces.add('ball', [0, 8.2, 0], [0.9, 0.9, 0.9], YELLOW)
}

const tent: Ride = (pieces, { width, depth }, random) => {
  const color = pick([RED, BLUE, '#e39a34'], random)
  const size = Math.min(width, depth) * 0.97
  const top = 4 + size * 0.6
  pieces.add('cylinder', [0, -foundation, 0], [size, foundation + 4, size], '#fff3dc')
  for (let i = 0; i < 10; i += 1) {
    const angle = (i * Math.PI) / 5
    const position = [Math.cos(angle) * size * 0.497, -1, Math.sin(angle) * size * 0.497] as const
    pieces.add('box', position, [0.25, 5, size * 0.16], color, [0, -angle, 0])
  }
  pieces.add('cone', [0, 4, 0], [size * 1.12, size * 0.62, size * 1.12], color)
  pieces.add('cylinder', [0, top, 0], [0.16, 2.4, 0.16], '#ffffff')
  pieces.add('box', [0.9, top + 1.4, 0], [1.7, 0.9, 0.08], YELLOW)
  pieces.add('box', [0, 0, -size * 0.5], [2.4, 3, 0.5], '#5a2d25')
}

/** A closed track on posts. Unlike the other rides it is open, so it keeps strictly to its lot. */
const coaster: Ride = (pieces, { width, depth }, random) => {
  const color = pick([RED, '#8c5fb0', '#e08a2e'], random)
  const steps = 26
  const margin = 1.1
  const [radiusX, radiusZ] = [width / 2 - margin, depth / 2 - margin]
  const pointAt = (step: number): { x: number; y: number; z: number } => {
    const angle = (step / steps) * 2 * Math.PI
    const hill = step % steps > 3 && step % steps < 8 ? 3 : 0
    return {
      x: Math.cos(angle) * radiusX,
      y: 2 + 3.4 * (1 + Math.sin(angle * 3 + 0.6)) + hill,
      z: Math.sin(angle) * radiusZ
    }
  }
  for (let i = 0; i < steps; i += 1) {
    const [a, b] = [pointAt(i), pointAt(i + 1)]
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z]
    const turn = -Math.atan2(dz, dx)
    pieces.add(
      'box',
      [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2],
      [Math.hypot(dx, dy, dz) * 1.06, 0.35, 1],
      color,
      [0, turn, Math.atan2(dy, Math.hypot(dx, dz))]
    )
    pieces.add('cylinder', [a.x, -foundation, a.z], [0.22, foundation + a.y, 0.22], WHITE)
    if (i >= 9 && i < 12) pieces.add('box', [a.x, a.y + 0.3, a.z], [1.4, 0.9, 1.1], BLUE, [0, turn, 0])
  }
}

function pick<Item>(items: readonly Item[], random: Random): Item {
  return items[Math.floor(random() * items.length)]!
}
