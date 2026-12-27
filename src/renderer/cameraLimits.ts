import type { Config } from '../shared/config'

/** The part of the ground the camera may look at. */
export interface GroundArea {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** How close and how far the camera may be; citySize is the longest side of the map. */
export function distanceLimits(citySize: number, { camera }: Config): { min: number; max: number } {
  return { min: camera.minDistance, max: Math.max(camera.minMaxDistance, citySize * camera.maxDistanceFactor) }
}

/** The nearest point of the area. */
export function clampTarget(target: { x: number; z: number }, area: GroundArea): { x: number; z: number } {
  return {
    x: Math.max(area.minX, Math.min(target.x, area.maxX)),
    z: Math.max(area.minZ, Math.min(target.z, area.maxZ))
  }
}
