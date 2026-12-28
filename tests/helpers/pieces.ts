import { Box3, type Mesh, type Object3D } from 'three'
import { geometryOf, type PieceList, type Shape } from '../../src/renderer/shapes'
import type { Building } from '../../src/shared/types'

/** What the pieces really cover, turned ones too. */
export function boundsOf({ parts, walls }: Pick<PieceList, 'parts' | 'walls'>): Box3 {
  const bounds = new Box3()
  const add = (shape: Shape, matrix: PieceList['parts'][number]['matrix']): void => {
    const geometry = geometryOf(shape).applyMatrix4(matrix)
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
  }
  for (const { shape, matrix } of parts) add(shape, matrix)
  for (const { matrix } of walls) add('box', matrix)
  return bounds
}

export function buildingOf(id: string, more: Partial<Building> = {}): Building {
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

export function visibleMeshes(object: Object3D): Mesh[] {
  const found: Mesh[] = []
  object.traverseVisible((child) => {
    if ('isMesh' in child) found.push(child as Mesh)
  })
  return found
}
