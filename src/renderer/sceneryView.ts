import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Object3D
} from 'three'
import { createScenery, type HeightAt, type Scenery } from '../core/ground'
import { config } from '../shared/config'
import type { City } from '../shared/types'

const CROWNS = ['#588539', '#4b7634', '#679143', '#41672f']
const TRUNK = '#7a5f45'
const STONE = '#cfc6b6'
const DARK_STONE = '#a89f90'
const WOOD = '#a98b68'
const DARK_WOOD = '#7d654b'
const BOAT = '#f2efe8'
const CABIN = '#b5533c'
const UP = new Vector3(0, 1, 0)

export interface SceneryView {
  object: Object3D
  dispose(): void
}

/** A copy of a shape of size 1. */
interface Piece {
  /** The center. */
  x: number
  y: number
  z: number
  width: number
  height: number
  depth: number
  /** From +x towards +z. */
  turn: number
  color: string
}

/** Decorations. They are not places, so the cursor never finds them. */
export function createSceneryView(city: City, heightAt: HeightAt): SceneryView {
  const scenery = createScenery(city)
  // Far from the city the drawn river is wider than the real one.
  const trees = scenery.trees.filter(({ x, z }) => heightAt(x, z) > config.ground.waterLevel + 0.5)
  const boxes = [
    ...scenery.bridges.flatMap((bridge) => bridgePieces(bridge, heightAt)),
    ...scenery.piers.flatMap(pierPieces),
    ...scenery.boats.flatMap(boatPieces),
    ...monumentPieces(city, heightAt)
  ]
  const meshes = [
    piecesMesh(new IcosahedronGeometry(0.5, 0), trees.map((tree) => crownPiece(tree, heightAt))),
    piecesMesh(new CylinderGeometry(0.4, 0.5, 1, 5, 1, true), trees.map((tree) => trunkPiece(tree, heightAt))),
    piecesMesh(new BoxGeometry(1, 1, 1), boxes)
  ]
  const object = new Group()
  object.add(...meshes)
  return {
    object,
    dispose() {
      for (const mesh of meshes) {
        mesh.dispose()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}

function piecesMesh(geometry: BufferGeometry, pieces: Piece[]): InstancedMesh<BufferGeometry, MeshLambertMaterial> {
  const mesh = new InstancedMesh(geometry, new MeshLambertMaterial({ flatShading: true }), pieces.length)
  // Culling is not worth it: the city is almost always in view.
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true
  const matrix = new Matrix4()
  const rotation = new Quaternion()
  const color = new Color()
  pieces.forEach(({ x, y, z, width, height, depth, turn, color: name }, index) => {
    // three.js turns the other way.
    rotation.setFromAxisAngle(UP, -turn)
    mesh.setMatrixAt(index, matrix.compose(new Vector3(x, y, z), rotation, new Vector3(width, height, depth)))
    mesh.setColorAt(index, color.set(name))
  })
  return mesh
}

type Tree = Scenery['trees'][number]

function crownPiece({ x, z, size }: Tree, heightAt: HeightAt): Piece {
  // From the place itself: a tree keeps its look when another one is removed.
  const look = Math.abs(Math.floor(x * 7) + Math.floor(z * 13))
  const side = 2 * size
  const y = heightAt(x, z) + 1.5 * size
  return { x, y, z, width: side, height: 1.1 * side, depth: side, turn: look % 6, color: CROWNS[look % CROWNS.length]! }
}

function trunkPiece({ x, z, size }: Tree, heightAt: HeightAt): Piece {
  // From under the ground, for slopes, into the crown.
  const [bottom, top] = [-1, 0.8 * size]
  const side = 0.35 * size
  const y = heightAt(x, z) + (bottom + top) / 2
  return { x, y, z, width: side, height: top - bottom, depth: side, turn: 0, color: TRUNK }
}

/** Turns a piece described around a center into its place in the city. */
function placed(center: { x: number; z: number; turn: number }, piece: Omit<Piece, 'turn'>): Piece {
  const [cos, sin] = [Math.cos(center.turn), Math.sin(center.turn)]
  return {
    ...piece,
    x: center.x + piece.x * cos - piece.z * sin,
    z: center.z + piece.x * sin + piece.z * cos,
    turn: center.turn
  }
}

/** A flat deck on supports, high enough for both banks. */
function bridgePieces(bridge: Scenery['bridges'][number], heightAt: HeightAt): Piece[] {
  const { length, width, turn } = bridge
  const DECK = 0.8
  const RAILING = 0.9
  const bottom = -config.ground.waterDepth
  const ends = [-0.5, 0, 0.5].flatMap((across) =>
    [-0.5, 0.5].map((along) => {
      const { x, z } = placed(bridge, { x: along * length, z: across * width, y: 0, width: 0, height: 0, depth: 0, color: '' })
      return heightAt(x, z)
    })
  )
  const top = Math.max(config.ground.waterLevel + 2.2, ...ends) + 0.2
  const support = { y: (top - DECK + bottom) / 2, height: top - DECK - bottom, z: 0, color: DARK_STONE }
  return [
    { x: 0, y: top - DECK / 2, z: 0, width: length, height: DECK, depth: width, color: STONE },
    ...[-1, 1].map((side) => ({
      x: 0,
      y: top + RAILING / 2,
      z: (side * (width - 0.5)) / 2,
      width: length,
      height: RAILING,
      depth: 0.5,
      color: DARK_STONE
    })),
    ...[-0.17, 0.17].map((share) => ({ ...support, x: share * length, width: 1.8, depth: 0.8 * width })),
    // Walls under both ends, so that nothing hangs over a low bank.
    ...[-1, 1].map((side) => ({ ...support, x: side * (length / 2 - 1.5), width: 3, depth: width }))
  ].map((piece) => placed({ ...bridge, turn }, piece))
}

function pierPieces(pier: Scenery['piers'][number]): Piece[] {
  const TOP = 1.6
  const bottom = -config.ground.waterDepth
  const rows = Math.floor(pier.depth / 10)
  const piles = Array.from({ length: rows }, (_, row) =>
    [-1, 1].map((side) => ({
      x: side * (pier.width / 2 - 0.4),
      y: (TOP + bottom) / 2,
      z: pier.depth / 2 - 1 - row * 10,
      width: 0.6,
      height: TOP - bottom - 0.1,
      depth: 0.6,
      color: DARK_WOOD
    }))
  ).flat()
  return [
    { x: 0, y: TOP - 0.25, z: 0, width: pier.width, height: 0.5, depth: pier.depth, color: WOOD },
    ...piles
  ].map((piece) => placed(pier, piece))
}

function boatPieces(boat: Scenery['boats'][number]): Piece[] {
  const water = config.ground.waterLevel
  return [
    { x: 0, y: water + 0.4, z: 0, width: 7, height: 1.6, depth: 2.6, color: BOAT },
    { x: -1, y: water + 1.9, z: 0, width: 2.4, height: 1.4, depth: 1.7, color: CABIN }
  ].map((piece) => placed(boat, piece))
}

/** Two steps and a plain column in the middle of the plaza. */
function monumentPieces({ site }: City, heightAt: HeightAt): Piece[] {
  const { center, plazaRadius } = site
  const ground = heightAt(center.x, center.z)
  // Its size follows the plaza, which is small in a small city.
  const part = (side: number, bottom: number, top: number, color: string): Piece => ({
    ...center,
    y: ground + ((bottom + top) / 2) * plazaRadius,
    width: side * plazaRadius,
    height: (top - bottom) * plazaRadius,
    depth: side * plazaRadius,
    turn: 0,
    color
  })
  return [part(0.3, -0.1, 0.06, DARK_STONE), part(0.2, 0.06, 0.14, STONE), part(0.08, 0.14, 0.75, STONE)]
}
