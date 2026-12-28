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
import { cornersOf, type Point } from '../core/geometry'
import type { HeightAt } from '../core/ground'
import { hashOf } from '../core/random'
import { config } from '../shared/config'
import type { Building } from '../shared/types'
import { house, lockedHouse, roofTop, skyscraper, wallTop, type Model, type ModelInput } from './houses'
import { createPieces, partMeshes, type Pieces } from './shapes'
import { specialColors, specialModels } from './specialModels'
import { gear } from './specialModels/details'
import { wallMesh } from './walls'

const HIGHLIGHT = '#e0a030'
/** The highlight is this much larger than the walls. */
const HIGHLIGHT_MARGIN = 0.4
const GEAR_RADIUS = 1.1
const PLINTH = '#c9bda4'
/** Wider than the walls of the models: two walls in one place flicker. */
const PLINTH_MARGIN = 1.04
/** On even ground a plinth would flicker through it. */
const MIN_PLINTH = 0.05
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
  const wheels = mainRides(buildings)
  for (const building of buildings) {
    const { id, lot, front, height, windows, special } = building
    const input = { files: windows, seed: hashOf(id), isMain: wheels.has(id) }
    const { floor, lowest } = standOf(building, heightAt)
    const position = [lot.x, floor, lot.z] as const
    // A model looks to -z, and its width is across that direction.
    const turn = front + Math.PI / 2
    const scale = specialScale(building)
    if (special && scale !== null) {
      pieces.moveTo(position, turn, scale)
      if (floor - lowest > MIN_PLINTH) plinth(pieces, config.specials[special], (floor - lowest) / scale)
      specialModels[special](pieces, { ...input, ...config.specials[special], height: config.specialModels.heights[special] })
      continue
    }
    pieces.moveTo(position, turn)
    const isTurned = Math.abs(Math.cos(front - lot.turn)) > 0.5
    const [width, depth] = isTurned ? [lot.depth, lot.width] : [lot.width, lot.depth]
    drawHouse(pieces, building, { ...input, width, depth, height })
  }
  const models = [wallMesh(pieces.walls), ...partMeshes(pieces.parts)]

  // The cursor looks for a few plain boxes, and not for every piece of a model.
  const boxes = buildings.flatMap((building) =>
    cursorBoxesOf(building, heightAt, wheels.has(building.id)).map((matrix) => ({ building, matrix }))
  )
  const targets = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), boxes.length)
  boxes.forEach(({ matrix }, index) => targets.setMatrixAt(index, matrix))
  targets.visible = false

  const frame = new Mesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: HIGHLIGHT, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false })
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
      const building = hit?.instanceId === undefined ? undefined : boxes[hit.instanceId]?.building
      return hit && building ? { building, distance: hit.distance } : null
    },

    highlight(id) {
      const building = id === null ? undefined : byId.get(id)
      frame.visible = building !== undefined
      if (!building) return
      frame.matrix.copy(boxAround(building, heightAt, topOf(building), HIGHLIGHT_MARGIN))
      frame.matrixWorldNeedsUpdate = true
    },

    roofOf(id) {
      const building = byId.get(id)
      if (!building) return null
      const { lot } = building
      return new Vector3(lot.x, standOf(building, heightAt).floor + topOf(building), lot.z)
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

/**
 * The rides that are wheels: every landmark of a fun park, or the largest game when there is none.
 * Only one of many games is, otherwise the whole park would be wheels.
 */
function mainRides(buildings: Building[]): Set<string> {
  const rides = buildings.filter(({ special }) => special === 'funPark')
  const landmarks = rides.filter(({ kind }) => kind === 'landmark')
  const largest = rides.reduce<Building[]>(([best], ride) => {
    if (!best || ride.info.size > best.info.size) return [ride]
    return [best]
  }, [])
  return new Set((landmarks.length > 0 ? landmarks : largest).map(({ id }) => id))
}

/** How much smaller than its full size a special place is; null if there stands a house. */
function specialScale({ special, lot, info }: Building): number | null {
  if (!special || info.denied) return null
  const { width, depth } = config.specials[special]
  const scale = Math.min(1, lot.width / width, lot.depth / depth)
  return scale < config.specialModels.minScale ? null : scale
}

function drawHouse(pieces: Pieces, building: Building, input: ModelInput): void {
  const { info, kind, special, projects } = building
  const model: Model = info.denied ? lockedHouse : kind === 'tower' ? skyscraper : house
  model(pieces, input)
  if (model !== house) return
  if (special) sign(pieces, input, specialColors[special])
  if (projects > 0) gear(pieces, [0, roofTop(input) + GEAR_RADIUS, 0], GEAR_RADIUS)
}

/** A board over the door. */
function sign(pieces: Pieces, { width, depth, height }: ModelInput, color: string): void {
  const y = Math.max(1.9, Math.min(wallTop(height) - 1, 3))
  pieces.add('box', [0, y, -depth / 2 - 0.1], [Math.min(2, width * 0.6), 0.9, 0.2], color)
}

/** Even ground under a special place on a slope. The model itself covers most of it. */
function plinth(pieces: Pieces, { width, depth }: { width: number; depth: number }, height: number): void {
  const { foundation } = config.ground
  pieces.add('box', [0, -height - foundation, 0], [width * PLINTH_MARGIN, height + foundation, depth * PLINTH_MARGIN], PLINTH)
}

/**
 * The height on which a building stands, and the lowest ground that it must reach.
 * A special place is large, and in the middle of a slope the ground would cover its flat parts:
 * it stands as high as the highest ground of its lot.
 */
function standOf(building: Building, heightAt: HeightAt): { floor: number; lowest: number } {
  const { lot } = building
  const middle = heightAt(lot.x, lot.z)
  if (specialScale(building) === null) return { floor: middle, lowest: middle }
  const corners = cornersOf(lot)
  const edges = corners.map((corner, i) => middleOf(corner, corners[(i + 1) % corners.length]!))
  const heights = [...corners, ...edges].map(({ x, z }) => heightAt(x, z))
  return { floor: Math.max(middle, ...heights), lowest: Math.min(middle, ...heights) }
}

function middleOf(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
}

/** The height of the highlight. */
function topOf(building: Building): number {
  const { special, height } = building
  const scale = specialScale(building)
  return special && scale !== null ? config.specialModels.heights[special] * scale : wallTop(height)
}

/** From a cube of size 1 to every box in which the cursor finds a building. */
function cursorBoxesOf(building: Building, heightAt: HeightAt, isWheel: boolean): Matrix4[] {
  const { special, lot, front } = building
  const scale = specialScale(building)
  const boxes = special && scale !== null ? config.specialModels.cursorBoxes[isWheel ? 'wheel' : special] : undefined
  if (!boxes || scale === null) return [boxAround(building, heightAt, topOf(building), 0)]
  // The other boxes turn and shrink together with the model.
  const rotation = new Quaternion().setFromAxisAngle(UP, -(front + Math.PI / 2))
  const position = new Vector3(lot.x, standOf(building, heightAt).floor, lot.z)
  const model = new Matrix4().compose(position, rotation, new Vector3(scale, scale, scale))
  const more = boxes.more.map(({ x, z, width, depth, bottom, top }) =>
    new Matrix4()
      .makeTranslation(x, (bottom + top) / 2, z)
      .scale(new Vector3(width, top - bottom, depth))
      .premultiply(model)
  )
  return [boxAround(building, heightAt, boxes.lot * scale, 0), ...more]
}

/** From a cube of size 1 to a box over the lot, `height` above the floor and larger by the margin on every side. */
function boxAround(building: Building, heightAt: HeightAt, height: number, margin: number): Matrix4 {
  const { lot } = building
  const { foundation } = config.ground
  const { floor, lowest } = standOf(building, heightAt)
  const top = floor + height
  const bottom = lowest - foundation
  const middle = (top + bottom) / 2
  const size = new Vector3(lot.width, top - bottom, lot.depth).addScalar(2 * margin)
  // Lots turn from +x towards +z, three.js turns the other way.
  const rotation = new Quaternion().setFromAxisAngle(UP, -lot.turn)
  return new Matrix4().compose(new Vector3(lot.x, middle, lot.z), rotation, size)
}
