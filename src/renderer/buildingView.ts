import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Object3D,
  type Raycaster
} from 'three'
import type { HeightAt } from '../core/ground'
import { hashOf } from '../core/random'
import { config } from '../shared/config'
import type { Building } from '../shared/types'
import { house, lockedHouse, skyscraper, wallTop, type Model } from './houses'
import { createPieces, partMeshes } from './shapes'
import { wallMesh } from './walls'

const HIGHLIGHT = '#e0a030'
/** The highlight is this much larger than the walls. */
const HIGHLIGHT_MARGIN = 0.4
const UP = new Vector3(0, 1, 0)

export interface BuildingView {
  object: Object3D
  /** The first building on the way of the ray. */
  hit(raycaster: Raycaster): { building: Building; distance: number } | null
  /** Null removes the highlight. */
  highlight(id: string | null): void
  /** The middle of the top of the walls. */
  roofOf(id: string): Vector3 | null
  dispose(): void
}

/** Models made of shared shapes: one mesh for all walls and one for every shape. */
export function createBuildingView(buildings: Building[], heightAt: HeightAt): BuildingView {
  const pieces = createPieces()
  for (const building of buildings) {
    const { id, lot, front, height, windows } = building
    // A model looks to -z, and its width is across that direction.
    pieces.moveTo([lot.x, heightAt(lot.x, lot.z), lot.z], front + Math.PI / 2)
    const isTurned = Math.abs(Math.cos(front - lot.turn)) > 0.5
    const [width, depth] = isTurned ? [lot.depth, lot.width] : [lot.width, lot.depth]
    modelOf(building)(pieces, { width, depth, height, files: windows, seed: hashOf(id) })
  }
  const models = [wallMesh(pieces.walls), ...partMeshes(pieces.parts)]

  // The cursor looks for plain boxes, so the shape of a model never changes what it finds.
  const targets = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), buildings.length)
  buildings.forEach((building, index) => targets.setMatrixAt(index, boxAround(building, heightAt, 0)))
  targets.visible = false

  const frame = new Mesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: HIGHLIGHT, transparent: true, opacity: 0.55, depthWrite: false })
  )
  frame.matrixAutoUpdate = false
  frame.visible = false

  const object = new Group()
  object.add(...models, targets, frame)
  const byId = new Map(buildings.map((building) => [building.id, building]))

  return {
    object,

    hit(raycaster) {
      const [hit] = raycaster.intersectObject(targets)
      const building = hit?.instanceId === undefined ? undefined : buildings[hit.instanceId]
      return hit && building ? { building, distance: hit.distance } : null
    },

    highlight(id) {
      const building = id === null ? undefined : byId.get(id)
      frame.visible = building !== undefined
      if (!building) return
      frame.matrix.copy(boxAround(building, heightAt, HIGHLIGHT_MARGIN))
      frame.matrixWorldNeedsUpdate = true
    },

    roofOf(id) {
      const building = byId.get(id)
      if (!building) return null
      const { lot, height } = building
      return new Vector3(lot.x, heightAt(lot.x, lot.z) + wallTop(height), lot.z)
    },

    dispose() {
      for (const mesh of [...models, targets]) mesh.dispose()
      for (const { geometry, material } of [...models, targets, frame]) {
        geometry.dispose()
        material.dispose()
      }
    }
  }
}

function modelOf({ kind, info }: Building): Model {
  if (info.denied) return lockedHouse
  return kind === 'tower' ? skyscraper : house
}

/** From a cube of size 1 to the walls of a building, larger by the margin on every side. */
function boxAround({ lot, height }: Building, heightAt: HeightAt, margin: number): Matrix4 {
  const { foundation } = config.ground
  const top = wallTop(height)
  const middle = heightAt(lot.x, lot.z) + (top - foundation) / 2
  const size = new Vector3(lot.width, top + foundation, lot.depth).addScalar(2 * margin)
  // Lots turn from +x towards +z, three.js turns the other way.
  const rotation = new Quaternion().setFromAxisAngle(UP, -lot.turn)
  return new Matrix4().compose(new Vector3(lot.x, middle, lot.z), rotation, size)
}
