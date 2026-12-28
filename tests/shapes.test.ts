import { Box3, InstancedMesh, Raycaster, Vector3, type Mesh, type Object3D } from 'three'
import { expect, test } from 'vitest'
import { createBuildingView } from '../src/renderer/buildingView'
import { house, lockedHouse, skyscraper, type Model } from '../src/renderer/houses'
import { createPieces, geometryOf, shapes, type PieceList } from '../src/renderer/shapes'
import { windowGrid } from '../src/renderer/walls'
import { config } from '../src/shared/config'
import type { Building } from '../src/shared/types'

interface Size {
  width: number
  depth: number
  height: number
}

const { foundation } = config.ground
const sizes: Size[] = [1, 2.3, 8, 14.9, 15, 23.9, 24, 45].flatMap((height) => [
  { width: 3, depth: 3, height },
  { width: 9, depth: 5, height },
  { width: 5, depth: 9, height }
])
const seeds = Array.from({ length: 40 }, (_, index) => index * 104_729_123)

function build(model: Model, size: Size, seed = 1, files = 20): PieceList {
  const pieces = createPieces()
  model(pieces, { ...size, files, seed })
  return pieces
}

/** What the pieces really cover, turned ones too. */
function boundsOf({ parts, walls }: PieceList): Box3 {
  const bounds = new Box3()
  const add = (shape: (typeof shapes)[number], matrix: PieceList['parts'][number]['matrix']): void => {
    const geometry = geometryOf(shape).applyMatrix4(matrix)
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
  }
  for (const { shape, matrix } of parts) add(shape, matrix)
  for (const { matrix } of walls) add('box', matrix)
  return bounds
}

function buildingOf(id: string, more: Partial<Building> = {}): Building {
  return {
    id,
    kind: 'folder',
    lot: { x: 0, z: 0, width: 8, depth: 4, turn: 0 },
    front: -Math.PI / 2,
    height: 10,
    info: { name: id, path: `X:\\${id}`, size: 1, fileCount: 1, createdMs: 0, modifiedMs: 0, denied: false },
    special: null,
    windows: 20,
    projects: 0,
    ...more
  }
}

function visibleMeshes(object: Object3D): Mesh[] {
  const found: Mesh[] = []
  object.traverseVisible((child) => {
    if ('isMesh' in child) found.push(child as Mesh)
  })
  return found
}

test('every shape fills a cube of size 1, so that sizes mean the same for all of them', () => {
  for (const shape of shapes) {
    const geometry = geometryOf(shape)
    geometry.computeBoundingBox()
    const size = geometry.boundingBox!.getSize(new Vector3())
    // A ring is flat, and a round shape may miss the cube by the length of an edge.
    for (const side of shape === 'ring' ? [size.x, size.y] : size.toArray()) {
      expect(side, shape).toBeGreaterThan(0.9)
      expect(side, shape).toBeLessThan(1.07)
    }
  }
})

test('the same building always gets the same pieces', () => {
  for (const model of [house, skyscraper, lockedHouse]) {
    for (const size of sizes) {
      const [first, second] = [build(model, size, 77), build(model, size, 77)]
      expect(first.parts).toEqual(second.parts)
      expect(first.walls).toEqual(second.walls)
    }
  }
})

test('houses differ in walls and roofs', () => {
  const looks = seeds.map((seed) => build(house, sizes[6]!, seed))
  expect(new Set(looks.map(({ walls }) => walls[0]!.color)).size).toBeGreaterThan(5)
  expect(new Set(looks.map(({ parts }) => parts[0]!.color)).size).toBeGreaterThan(4)
  expect(new Set(looks.map(({ parts }) => parts[0]!.shape))).toEqual(new Set(['gable', 'pyramid']))
  const chimneys = looks.filter(({ parts }) => parts.length > 1).length
  expect(chimneys).toBeGreaterThan(seeds.length * 0.45)
  expect(chimneys).toBeLessThan(seeds.length * 0.9)
})

test('a house stays on its lot, only the eaves go a little beyond it', () => {
  for (const size of sizes) {
    for (const seed of seeds) {
      const { min, max } = boundsOf(build(house, size, seed))
      expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual((size.width / 2) * 1.08 + 1e-6)
      expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual((size.depth / 2) * 1.08 + 1e-6)
    }
  }
})

test('walls go into the ground, and their top is the height of the building', () => {
  for (const model of [house, skyscraper, lockedHouse]) {
    for (const size of sizes) {
      const walls = boundsOf({ ...build(model, size), parts: [] })
      expect(walls.min.y).toBeCloseTo(-foundation)
      expect(walls.max.y).toBeCloseTo(Math.max(config.houses.minWall, size.height))
    }
  }
})

test('taller houses have other roofs', () => {
  const shapesAt = (height: number): string[] => build(house, { width: 9, depth: 5, height }).parts.map(({ shape }) => shape)
  expect(shapesAt(24)).toContain('cylinder')
  expect(shapesAt(24)).not.toContain('pyramid')
  expect(shapesAt(23.9)).toContain('pyramid')
  expect(shapesAt(23.9)).not.toContain('cylinder')
  expect(build(house, { width: 9, depth: 5, height: 23.9 }).walls).toHaveLength(1)
  expect(build(house, { width: 9, depth: 5, height: 24 }).walls).toHaveLength(2)
})

test('a building with few files has few windows', () => {
  const size = { width: 9, depth: 5, height: 14 }
  const shareWith = (files: number): number => build(house, size, 1, files).walls[0]!.windows.share
  const { front, side, rows } = windowGrid(size.width, size.depth, size.height, 'house')
  const places = 2 * (front + side) * rows
  expect(shareWith(0)).toBe(0.25)
  expect(shareWith(places / 2)).toBeCloseTo(0.75)
  expect(shareWith(1_000_000)).toBe(1)
})

test('the skyscraper is glass, and the locked house has no windows', () => {
  expect(build(skyscraper, sizes[23]!).walls.map(({ windows }) => windows.style)).toContain('glass')
  for (const size of sizes) {
    expect(build(lockedHouse, size).walls.every(({ windows }) => windows.share === 0)).toBe(true)
  }
})

test('the city needs few draw calls, also while a building is highlighted', () => {
  const kinds: Partial<Building>[] = [
    {},
    { height: 20 },
    { height: 30 },
    { kind: 'tower', height: 30 },
    { info: { ...buildingOf('x').info, denied: true } }
  ]
  const buildings = Array.from({ length: 200 }, (_, i) => buildingOf(`b${i}`, kinds[i % kinds.length]))
  const view = createBuildingView(buildings, () => 0)
  view.highlight('b0')
  const meshes = visibleMeshes(view.object)
  // Only models: the boxes for the cursor would hide them.
  const models = meshes.filter((mesh) => mesh instanceof InstancedMesh).map(({ name }) => name)
  expect(models).toContain('wall')
  expect(['wall', ...shapes]).toEqual(expect.arrayContaining(models))
  expect(meshes.length).toBeLessThanOrEqual(12)
})

test('the cursor finds the plain box of a building, not its roof', () => {
  const lot = { x: 20, z: -30, width: 8, depth: 4, turn: 0.4 }
  const view = createBuildingView([buildingOf('a', { lot, front: 0.4 + Math.PI / 2 })], () => 5)
  const hitAt = (y: number): string | undefined =>
    view.hit(new Raycaster(new Vector3(20, y, 100), new Vector3(0, 0, -1)))?.building.id
  expect(hitAt(14.9)).toBe('a')
  expect(hitAt(15.1)).toBeUndefined()
  expect(view.roofOf('a')).toEqual(new Vector3(20, 15, -30))
  expect(view.roofOf('nothing')).toBeNull()
})

test('the cursor finds the lowest house up to the top of its wall', () => {
  const view = createBuildingView([buildingOf('a', { height: 1 })], () => 0)
  expect(view.roofOf('a')!.y).toBe(config.houses.minWall)
  const ray = new Raycaster(new Vector3(0, config.houses.minWall - 0.1, 100), new Vector3(0, 0, -1))
  expect(view.hit(ray)?.building.id).toBe('a')
})

test('the highlight surrounds one building and disappears', () => {
  const lot = { x: 20, z: -30, width: 8, depth: 4, turn: 0 }
  const view = createBuildingView([buildingOf('a', { lot }), buildingOf('b')], () => 5)
  const plain = visibleMeshes(view.object)
  view.highlight('a')
  const added = visibleMeshes(view.object).filter((mesh) => !plain.includes(mesh))
  expect(added).toHaveLength(1)
  const bounds = new Box3().setFromObject(added[0]!)
  const walls = new Box3(new Vector3(16, 2, -32), new Vector3(24, 15, -28))
  expect(bounds.containsBox(walls)).toBe(true)
  expect(bounds.getSize(new Vector3()).x).toBeLessThan(10)
  view.highlight(null)
  expect(visibleMeshes(view.object)).toEqual(plain)
})

test('the front of a model looks where the front of the building looks, on any side of the lot', () => {
  for (const turn of [0, 0.7, -2]) {
    for (const quarter of [0, 1, 2, 3]) {
      const front = turn + (quarter * Math.PI) / 2
      const lot = { x: 3, z: 4, width: 8, depth: 4, turn }
      const info = { ...buildingOf('x').info, denied: true }
      const view = createBuildingView([buildingOf('a', { lot, front, info })], () => 0)
      const boxes = visibleMeshes(view.object).filter((mesh): mesh is InstancedMesh => mesh instanceof InstancedMesh)
      // The door and its planks are the only plain boxes of a locked house.
      const doors = boxes.find((mesh) => mesh.name === 'box')!
      const matrix = doors.matrixWorld.clone()
      doors.getMatrixAt(0, matrix)
      const door = new Vector3().setFromMatrixPosition(matrix).sub(new Vector3(lot.x, 0, lot.z))
      const half = (quarter % 2 === 0 ? lot.width : lot.depth) / 2
      expect(door.x * Math.cos(front) + door.z * Math.sin(front)).toBeGreaterThan(half - 0.01)
      expect(door.x * Math.cos(front) + door.z * Math.sin(front)).toBeLessThan(half + 0.3)
      expect(door.x * Math.sin(front) - door.z * Math.cos(front)).toBeCloseTo(0)
    }
  }
})
