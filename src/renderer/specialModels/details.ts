import { config } from '../../shared/config'
import type { Pieces, Vec3 } from '../shapes'

export const gearColor = '#e0a63c'
const HUB = '#7c5320'
const TEETH = 8

const { foundation } = config.ground

/** The even ground of a place: `top` is above the ground, the rest goes into it. */
export function ground(pieces: Pieces, width: number, depth: number, top: number, color: string): void {
  pieces.add('box', [0, -foundation, 0], [width, foundation + top, depth], color)
}

/** A standing disc around its center; its flat sides look along the axis. */
export function disc(
  pieces: Pieces,
  [x, y, z]: Vec3,
  diameter: number,
  thickness: number,
  color: string,
  axis: 'x' | 'z' = 'z'
): void {
  const size = [diameter, thickness, diameter] as const
  // A cylinder grows from its bottom: after the turn towards -x or towards +z.
  if (axis === 'x') pieces.add('cylinder', [x + thickness / 2, y, z], size, color, [0, 0, Math.PI / 2])
  else pieces.add('cylinder', [x, y, z - thickness / 2], size, color, [Math.PI / 2, 0, 0])
}

/** A standing golden gear around its center. */
export function gear(pieces: Pieces, [x, y, z]: Vec3, radius: number): void {
  const thickness = radius * 0.24
  disc(pieces, [x, y, z], radius * 1.56, thickness, gearColor)
  for (let i = 0; i < TEETH; i += 1) {
    const angle = (i * 2 * Math.PI) / TEETH
    const root = radius * 0.7
    pieces.add(
      'box',
      [x + Math.cos(angle) * root, y + Math.sin(angle) * root, z],
      [radius * 0.34, radius * 0.28, thickness],
      gearColor,
      [0, 0, angle - Math.PI / 2]
    )
  }
  disc(pieces, [x, y, z], radius * 0.58, thickness * 1.4, HUB)
}
