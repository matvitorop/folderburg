import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type Object3D,
  type Raycaster
} from 'three'
import type { HeightAt } from '../core/ground'
import { hashOf } from '../core/random'
import { config } from '../shared/config'
import type { Building } from '../shared/types'

export const buildingColors = {
  ordinary: ['#d8cfc0', '#c9b8a2', '#bfc4c6', '#a9b2b8'],
  tower: '#6f7f8f',
  denied: '#5a5a5a'
} as const
const HIGHLIGHT = '#e0a030'

export interface BuildingView {
  object: Object3D
  /** The first building on the way of the ray. */
  hit(raycaster: Raycaster): { building: Building; distance: number } | null
  /** Null removes the highlight. */
  highlight(id: string | null): void
  /** The middle of the roof. */
  roofOf(id: string): Vector3 | null
  dispose(): void
}

/** One mesh for all buildings; every building is an instance of the same box. */
export function createBuildingView(buildings: Building[], heightAt: HeightAt): BuildingView {
  const geometry = new BoxGeometry(1, 1, 1)
  const material = new MeshLambertMaterial()
  const mesh = new InstancedMesh(geometry, material, buildings.length)
  // Culling is not worth it: the city is almost always in view.
  mesh.frustumCulled = false

  const indexes = new Map(buildings.map(({ id }, index) => [id, index]))
  const { foundation } = config.ground
  const matrix = new Matrix4()
  const rotation = new Quaternion()
  const up = new Vector3(0, 1, 0)
  buildings.forEach((building, index) => {
    const { lot, height } = building
    // Lots turn from +x towards +z, three.js turns the other way.
    rotation.setFromAxisAngle(up, -lot.turn)
    const middle = heightAt(lot.x, lot.z) + (height - foundation) / 2
    const size = new Vector3(lot.width, height + foundation, lot.depth)
    mesh.setMatrixAt(index, matrix.compose(new Vector3(lot.x, middle, lot.z), rotation, size))
    mesh.setColorAt(index, new Color(colorOf(building)))
  })

  let highlighted: number | null = null
  function paint(index: number, color: string): void {
    mesh.setColorAt(index, new Color(color))
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  return {
    object: mesh,

    hit(raycaster) {
      const [hit] = raycaster.intersectObject(mesh)
      const building = hit?.instanceId === undefined ? undefined : buildings[hit.instanceId]
      return hit && building ? { building, distance: hit.distance } : null
    },

    highlight(id) {
      const next = id === null ? null : (indexes.get(id) ?? null)
      if (next === highlighted) return
      if (highlighted !== null) paint(highlighted, colorOf(buildings[highlighted]!))
      if (next !== null) paint(next, HIGHLIGHT)
      highlighted = next
    },

    roofOf(id) {
      const building = buildings[indexes.get(id) ?? -1]
      if (!building) return null
      const { lot, height } = building
      return new Vector3(lot.x, heightAt(lot.x, lot.z) + height, lot.z)
    },

    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    }
  }
}

function colorOf({ id, kind, info }: Building): string {
  if (info.denied) return buildingColors.denied
  if (kind === 'tower') return buildingColors.tower
  // The color depends only on the id, so it stays the same after every scan.
  return buildingColors.ordinary[hashOf(id) % buildingColors.ordinary.length]!
}
