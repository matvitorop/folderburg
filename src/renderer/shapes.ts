import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3
} from 'three'

export const shapes = ['box', 'cylinder', 'cone', 'ball', 'dome', 'gable', 'pyramid', 'ring', 'arch'] as const
export type Shape = (typeof shapes)[number]
export type Vec3 = readonly [x: number, y: number, z: number]
export type WindowStyle = 'house' | 'block' | 'glass'

export interface Windows {
  /** The share of the places for windows that have one. */
  share: number
  style: WindowStyle
}

/** Collects the parts of models. */
export interface Pieces {
  /** The position is the middle of the bottom; of a ball and a ring it is the center. */
  add(shape: Shape, position: Vec3, size: Vec3, color: string, rotation?: Vec3): void
  /** A box with windows. The part below 0 is under the ground; only such a wall has a door, towards -z. */
  wall(position: Vec3, size: Vec3, color: string, windows: Windows): void
}

export interface Part {
  shape: Shape
  /** From the shape of size 1 to its place in the city. */
  matrix: Matrix4
  color: string
}

export interface Wall {
  /** From a box of size 1 to its place in the city. */
  matrix: Matrix4
  size: Vec3
  /** How much of the wall is under the ground. */
  buried: number
  color: string
  windows: Windows
}

export interface PieceList extends Pieces {
  readonly parts: Part[]
  readonly walls: Wall[]
  /** The next pieces stand here; the turn is from +x towards +z, the scale is for whole models. */
  moveTo(position: Vec3, turn: number, scale?: number): void
}

const UP = new Vector3(0, 1, 0)
const NO_TURN = new Quaternion()
/** Their edges would be visible with flat shading. */
const ROUND: readonly Shape[] = ['cylinder', 'dome', 'ring']
/** They have no bottom. Shadows come from the sides away from the sun, and the light would shine through these. */
const OPEN: readonly Shape[] = ['gable', 'dome', 'arch']

export function createPieces(): PieceList {
  const parts: Part[] = []
  const walls: Wall[] = []
  const base = new Matrix4()
  const placed = (position: Vec3, turn: Quaternion, size: Vec3): Matrix4 =>
    new Matrix4().compose(new Vector3(...position), turn, new Vector3(...size)).premultiply(base)
  return {
    parts,
    walls,
    moveTo(position, turn, scale = 1) {
      // three.js turns the other way.
      const rotation = new Quaternion().setFromAxisAngle(UP, -turn)
      base.compose(new Vector3(...position), rotation, new Vector3(scale, scale, scale))
    },
    add(shape, position, size, color, rotation) {
      const turn = rotation ? new Quaternion().setFromEuler(new Euler(...rotation)) : NO_TURN
      parts.push({ shape, matrix: placed(position, turn, size), color })
    },
    wall(position, size, color, windows) {
      walls.push({ matrix: placed(position, NO_TURN, size), size, buried: Math.max(0, -position[1]), color, windows })
    }
  }
}

/** A new geometry that fills a cube of size 1; see `Pieces.add` for where its zero is. */
export function geometryOf(shape: Shape): BufferGeometry {
  switch (shape) {
    case 'box':
      return new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
    case 'cylinder':
      return new CylinderGeometry(0.5, 0.5, 1, 20).translate(0, 0.5, 0)
    case 'cone':
      return new ConeGeometry(0.5, 1, 20).translate(0, 0.5, 0)
    case 'ball':
      return new IcosahedronGeometry(0.5, 1)
    case 'dome':
      return new SphereGeometry(0.5, 20, 10, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 2, 1)
    case 'gable':
      return gableGeometry()
    case 'pyramid':
      return new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0)
    case 'ring':
      return new TorusGeometry(0.5, 0.028, 8, 40)
    case 'arch':
      // Half of a cylinder that lies along z.
      return new CylinderGeometry(0.5, 0.5, 1, 18, 1, false, 0, Math.PI)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.PI / 2)
        .scale(1, 2, 1)
  }
}

/** Two slopes with the ridge along x. The camera is always above the ground, so there is no bottom. */
function gableGeometry(): BufferGeometry {
  const [a, b, c, d] = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]] as const
  const [left, right] = [[-0.5, 1, 0], [0.5, 1, 0]] as const
  const triangles = [d, c, right, d, right, left, b, a, left, b, left, right, a, d, left, c, b, right]
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(triangles.flat(), 3))
  geometry.computeVertexNormals()
  return geometry
}

/** One mesh for every shape in use, named after it. */
export function partMeshes(parts: Part[]): InstancedMesh<BufferGeometry, MeshLambertMaterial>[] {
  const color = new Color()
  return shapes.flatMap((shape) => {
    const same = parts.filter((part) => part.shape === shape)
    if (same.length === 0) return []
    const material = new MeshLambertMaterial({ flatShading: !ROUND.includes(shape) })
    if (OPEN.includes(shape)) material.shadowSide = DoubleSide
    const mesh = new InstancedMesh(geometryOf(shape), material, same.length)
    mesh.name = shape
    // Culling is not worth it: the city is almost always in view.
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    same.forEach((part, index) => {
      mesh.setMatrixAt(index, part.matrix)
      mesh.setColorAt(index, color.set(part.color))
    })
    return [mesh]
  })
}
