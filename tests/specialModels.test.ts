import { Box3, Color, InstancedMesh, Matrix4, Raycaster, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { createBuildingView, type BuildingView } from '../src/renderer/buildingView'
import type { ModelInput } from '../src/renderer/houses'
import { createPieces, type PieceList } from '../src/renderer/shapes'
import { gearColor } from '../src/renderer/specialModels/details'
import { specialColors, specialModels } from '../src/renderer/specialModels'
import { config } from '../src/shared/config'
import type { Building, SpecialId } from '../src/shared/types'
import { boundsOf, buildingOf, visibleMeshes } from './helpers/pieces'

const { foundation } = config.ground
const { heights, minScale } = config.specialModels
const ids = Object.keys(config.specials) as SpecialId[]
/** Enough to see every color and every ride of the fun park. */
const looks = [
  { seed: 0, isMain: true },
  ...Array.from({ length: 12 }, (_, index) => ({ seed: index * 104_729_123, isMain: false }))
]
/** These have parts in the air: the airship and the smoke. */
const FLYING: SpecialId[] = ['airfield', 'workshop']
const FLYING_FROM = 8

function build(id: SpecialId, look: Pick<ModelInput, 'seed' | 'isMain'>): PieceList {
  const pieces = createPieces()
  specialModels[id](pieces, { ...config.specials[id], height: heights[id], files: 100, ...look })
  return pieces
}

/** On a lot of its own size, or a smaller one. */
function placeOf(id: string, special: SpecialId, scale = 1, more: Partial<Building> = {}): Building {
  const { width, depth } = config.specials[special]
  return buildingOf(id, { special, lot: { x: 0, z: 0, width: width * scale, depth: depth * scale, turn: 0 }, ...more })
}

function sized(size: number): Pick<Building, 'info'> {
  return { info: { ...buildingOf('x').info, size } }
}

interface Instance {
  shape: string
  color: string
  bounds: Box3
}

function instancesOf(view: BuildingView): Instance[] {
  return visibleMeshes(view.object).flatMap((mesh) => {
    if (!(mesh instanceof InstancedMesh)) return []
    mesh.geometry.computeBoundingBox()
    return Array.from({ length: mesh.count }, (_, index) => {
      const matrix = new Matrix4()
      const color = new Color()
      mesh.getMatrixAt(index, matrix)
      mesh.getColorAt(index, color)
      const bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(matrix)
      return { shape: mesh.name, color: `#${color.getHexString()}`, bounds }
    })
  })
}

function around(instances: Instance[]): Box3 {
  return instances.reduce((all, { bounds }) => all.union(bounds), new Box3())
}

test('every special place has a model and a color', () => {
  for (const id of ids) {
    expect(build(id, looks[0]!).parts.length, id).toBeGreaterThan(5)
    expect(specialColors[id], id).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('a model stays inside its footprint, only the airship and the smoke fly beyond it', () => {
  for (const id of ids) {
    const { width, depth } = config.specials[id]
    for (const look of looks) {
      const { parts, walls } = build(id, look)
      const onGround = parts.filter((part) => {
        const isHigh = boundsOf({ parts: [part], walls: [] }).min.y > FLYING_FROM
        return !(isHigh && FLYING.includes(id))
      })
      const { min, max } = boundsOf({ parts: onGround, walls })
      expect(Math.max(-min.x, max.x), `${id}, width`).toBeLessThanOrEqual((width / 2) * 1.1)
      expect(Math.max(-min.z, max.z), `${id}, depth`).toBeLessThanOrEqual((depth / 2) * 1.1)
    }
  }
})

test('a model goes into the ground, so that it does not hang over a slope', () => {
  for (const id of ids) {
    for (const look of looks) expect(boundsOf(build(id, look)).min.y, id).toBeCloseTo(-foundation)
  }
})

test('the same special place always gets the same pieces', () => {
  for (const id of ids) {
    for (const look of looks) {
      const [first, second] = [build(id, look), build(id, look)]
      expect(first.parts).toEqual(second.parts)
      expect(first.walls).toEqual(second.walls)
    }
  }
})

test('models are not too detailed', () => {
  for (const id of ids) {
    const limit = id === 'garden' || id === 'market' ? 330 : 260
    for (const look of looks) {
      const { parts, walls } = build(id, look)
      expect(parts.length + walls.length, id).toBeLessThanOrEqual(limit)
    }
  }
})

test('the fun park has four rides, and its coaster stays on the lot', () => {
  const { width, depth } = config.specials.funPark
  const signature = ({ parts }: PieceList): string => parts.map(({ shape }) => shape).join()
  const rides = new Map(looks.map((look) => [signature(build('funPark', look)), look]))
  expect(rides.size).toBe(4)
  // Of all rides only the coaster has no roof and no wheel.
  const coasters = [...rides.values()].map((look) => build('funPark', look)).filter(
    ({ parts }) => !parts.some(({ shape }) => shape === 'cone' || shape === 'ring')
  )
  expect(coasters).toHaveLength(1)
  const { min, max } = boundsOf(coasters[0]!)
  expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(width / 2)
  expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(depth / 2)
})

test('there are three gardens, and each is as high as its highlight', () => {
  const gardens = new Map<string, PieceList>()
  for (const look of looks) {
    const pieces = build('garden', look)
    // The largest flat box is the ground.
    const colors = pieces.parts.filter(({ shape }) => shape === 'box').map((part) => {
      const size = boundsOf({ parts: [part], walls: [] }).getSize(new Vector3())
      return { color: part.color, area: size.x * size.z }
    })
    gardens.set(colors.sort((a, b) => b.area - a.area)[0]!.color, pieces)
  }
  expect([...gardens.keys()].sort()).toEqual(['#9dbf72', '#a9c777', '#b7cc84'])
  const signatures = [...gardens.values()].map(({ parts }) => parts.map(({ shape }) => shape).join())
  expect(new Set(signatures).size).toBe(3)
  for (const [color, pieces] of gardens) expect(boundsOf(pieces).max.y, color).toBeGreaterThanOrEqual(heights.garden)
})

test('the cursor box is not higher than the model', () => {
  for (const id of ids) {
    // The rides of the fun park share one height, so the highest of them counts.
    const top = Math.max(...looks.map((look) => boundsOf(build(id, look)).max.y))
    expect(heights[id], id).toBeLessThanOrEqual(top)
  }
})

test('the largest game is the wheel when the fun park has no landmark', () => {
  const at = (x: number): Building['lot'] => ({ x, z: 0, width: 18, depth: 16, turn: 0 })
  const games = [100, 300, 200].map((size, i) => placeOf(`g${i}`, 'funPark', 1, { ...sized(size), lot: at(i * 100) }))
  const wheels = (buildings: Building[]): Box3 =>
    around(instancesOf(createBuildingView(buildings, () => 0)).filter(({ shape }) => shape === 'ring'))
  expect(wheels(games).getCenter(new Vector3()).x).toBeCloseTo(100)

  // A landmark is the wheel, however small it is.
  const landmark = placeOf('p|landmark', 'funPark', 1, { ...sized(1), kind: 'landmark', lot: at(300) })
  expect(wheels([...games, landmark]).getCenter(new Vector3()).x).toBeCloseTo(300)
  expect(wheels([...games, landmark]).getSize(new Vector3()).x).toBeLessThan(20)
})

test('on a smaller lot the whole model is smaller', () => {
  const boxAt = (scale: number): Vector3 =>
    around(instancesOf(createBuildingView([placeOf('a', 'cinema', scale)], () => 0))).getSize(new Vector3())
  const full = boxAt(1)
  const half = boxAt(0.5)
  for (const axis of ['x', 'y', 'z'] as const) expect(half[axis]).toBeCloseTo(full[axis] / 2)
  // Never larger than its own size.
  expect(boxAt(2)).toEqual(full)

  // The tighter side decides.
  const lot = { x: 0, z: 0, width: 18, depth: 7, turn: 0 }
  const narrow = around(instancesOf(createBuildingView([placeOf('a', 'cinema', 1, { lot })], () => 0)))
  expect(narrow.getSize(new Vector3()).z).toBeCloseTo(half.z)
})

test('on a tiny lot a special place is a house with a sign in its color', () => {
  const instancesAt = (scale: number): Instance[] =>
    instancesOf(createBuildingView([placeOf('a', 'cinema', scale)], () => 0))
  const plain = instancesOf(createBuildingView([{ ...placeOf('a', 'cinema', minScale - 0.01), special: null }], () => 0))
  const tiny = instancesAt(minScale - 0.01)
  const signs = tiny.filter(({ color }) => color === specialColors.cinema)
  expect(signs).toHaveLength(1)
  expect(tiny.length).toBeGreaterThan(plain.length)
  expect(tiny.filter(({ shape }) => shape === 'wall')).toEqual(plain.filter(({ shape }) => shape === 'wall'))
  // On the front, and above the door.
  expect(signs[0]!.bounds.min.z).toBeLessThan(-(config.specials.cinema.depth * (minScale - 0.01)) / 2)
  expect(signs[0]!.bounds.min.y).toBeGreaterThan(1.7)
  expect(instancesAt(minScale + 0.01).length).toBeGreaterThan(tiny.length)
})

test('a house with projects inside has a golden gear on its roof', () => {
  for (const height of [1, 10, 20, 40]) {
    const gears = (projects: number): Instance[] =>
      instancesOf(createBuildingView([buildingOf('a', { height, projects })], () => 0)).filter(
        ({ color }) => color === gearColor
      )
    expect(gears(0)).toEqual([])
    expect(gears(3).length).toBeGreaterThan(5)
    const gear = around(gears(3))
    expect(gear.min.y).toBeGreaterThan(Math.max(config.houses.minWall, height))
    expect(gear.getSize(new Vector3()).x).toBeLessThan(3)
  }
})

test('a closed special folder is still a closed house', () => {
  const denied = { info: { ...buildingOf('x').info, denied: true } }
  const closed = (special: SpecialId | null): Instance[] =>
    instancesOf(createBuildingView([placeOf('a', 'cinema', 1, { ...denied, special })], () => 0))
  expect(closed('cinema')).toEqual(closed(null))
})

test('the cursor and the highlight know how high a special place is, whatever the size of its folder', () => {
  for (const scale of [1, 0.5]) {
    const view = createBuildingView([placeOf('a', 'garden', scale, { height: 40 })], () => 5)
    const top = 5 + heights.garden * scale
    expect(view.roofOf('a')!.y).toBeCloseTo(top)
    const hitAt = (y: number): string | undefined =>
      view.hit(new Raycaster(new Vector3(0, y, 100), new Vector3(0, 0, -1)))?.building.id
    expect(hitAt(top - 0.1)).toBe('a')
    expect(hitAt(top + 0.1)).toBeUndefined()
    const plain = visibleMeshes(view.object)
    view.highlight('a')
    const [frame] = visibleMeshes(view.object).filter((mesh) => !plain.includes(mesh))
    const bounds = new Box3().setFromObject(frame!)
    expect(bounds.max.y).toBeGreaterThan(top)
    expect(bounds.max.y).toBeLessThan(top + 1)
  }
  // On a tiny lot it is a house, and a house is as high as its folder is large.
  const tiny = createBuildingView([placeOf('a', 'garden', minScale - 0.01, { height: 20 })], () => 0)
  expect(tiny.roofOf('a')!.y).toBe(20)
})

test('on a slope a special place stands on a plinth, so that the ground does not cover it', () => {
  const slope = (x: number): number => 20 + x * 0.15
  for (const scale of [1, 0.5]) {
    const { width } = config.specials.market
    const view = createBuildingView([placeOf('a', 'market', scale)], slope)
    const highest = slope((width * scale) / 2)
    const lowest = slope((-width * scale) / 2)
    const instances = instancesOf(view)
    // The awnings, the goods and everything else but the ground itself are above the highest point.
    expect(around(instances.filter(({ shape }) => shape !== 'box')).min.y).toBeGreaterThan(highest)
    expect(around(instances).min.y).toBeLessThan(lowest)
    expect(view.roofOf('a')!.y).toBeCloseTo(highest + heights.market * scale)
    // The cursor finds the plinth too.
    const ray = new Raycaster(new Vector3(0, lowest + 0.1, 100), new Vector3(0, 0, -1))
    expect(view.hit(ray)?.building.id).toBe('a')
  }
  // An ordinary house is small, and stays where it was.
  expect(createBuildingView([buildingOf('a')], slope).roofOf('a')!.y).toBeCloseTo(30)
})

test('all special places together need few draw calls', () => {
  const buildings = [
    ...ids.map((id) => placeOf(id, id)),
    buildingOf('tower', { kind: 'tower', height: 30 }),
    buildingOf('house', { projects: 1 })
  ]
  const view = createBuildingView(buildings, () => 0)
  view.highlight('house')
  expect(visibleMeshes(view.object).length).toBeLessThanOrEqual(12)
})

/** Horizontal rays through a point given in the units of the model, from both sides. */
function foundAt(view: BuildingView, building: Building, scale: number, [x, y, z]: readonly [number, number, number]): boolean {
  const turn = building.front + Math.PI / 2
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const point = new Vector3((x * cos - z * sin) * scale, y * scale, (x * sin + z * cos) * scale)
  const found = [1, -1].map((side) => {
    const direction = new Vector3(-sin, 0, cos).multiplyScalar(side)
    return view.hit(new Raycaster(point.clone().addScaledVector(direction, -100), direction)) !== null
  })
  expect(found[0]).toBe(found[1])
  return found[0]!
}

/** The place on a full and on a smaller lot, looking forward and turned to the side. */
function everyPlaceOf(special: SpecialId): { view: BuildingView; building: Building; scale: number }[] {
  return [1, 0.5].flatMap((scale) =>
    [0, 0.7].map((turn) => {
      const { width, depth } = config.specials[special]
      const lot = { x: 0, z: 0, width: width * scale, depth: depth * scale, turn }
      const building = placeOf('a', special, scale, { lot, front: turn - Math.PI / 2, kind: 'landmark' })
      return { view: createBuildingView([building], () => 0), building, scale }
    })
  )
}

/** The middles and almost the tops of all parts of the model that match. */
function pointsOf(special: SpecialId, matches: (shape: string, bounds: Box3) => boolean): (readonly [number, number, number])[] {
  return build(special, looks[0]!).parts.flatMap((part) => {
    const bounds = boundsOf({ parts: [part], walls: [] })
    if (!matches(part.shape, bounds)) return []
    const { x, y, z } = bounds.getCenter(new Vector3())
    return [[x, y, z], [x, bounds.max.y - 0.2, z]] as const
  })
}

test.each([
  ['the top of the wheel', 'funPark', 2, (shape, { max }) => shape === 'cone' && max.y > 18],
  ['the spire of the town hall', 'townHall', 1, (shape) => shape === 'cone'],
  ['the towers of the fortress', 'fortress', 4, (shape, { max }) => shape === 'cone' && max.y > 12],
  ['the airship', 'airfield', 9, (shape) => shape === 'ball'],
  ['the chimneys of the factory', 'factory', 3, (shape, { max }) => shape === 'cylinder' && max.y > 13.9 && max.y < 17],
  ['the chimney of the workshop', 'workshop', 1, (shape, { max }) => shape === 'cylinder' && max.y > 14.5],
  ['the chimney of the recycling yard', 'recycling', 1, (shape, { min, max }) => shape === 'cylinder' && min.y > 6.9 && max.y > 12]
] as [string, SpecialId, number, (shape: string, bounds: Box3) => boolean][])(
  'the cursor finds %s',
  (_name, special, atLeast, matches) => {
    const points = pointsOf(special, matches)
    expect(points.length / 2).toBeGreaterThanOrEqual(atLeast)
    for (const { view, building, scale } of everyPlaceOf(special)) {
      for (const point of points) expect(foundAt(view, building, scale, point), point.join()).toBe(true)
    }
  }
)

test.each([
  ['over the trees of the garden', 'garden', [-0.44, 0, 0.44], 4.7],
  ['over the stalls of the market', 'market', [-0.36, -0.2, 0.2, 0.36], 3.6],
  ['over the well of the market', 'market', [0], 6],
  ['next to the tower of the town hall', 'townHall', [-0.4, 0.4], 20],
  ['between the airship and its hangar', 'airfield', [0.1, 0.4], 9]
] as [string, SpecialId, number[], number][])('the cursor finds nothing %s', (_name, special, shares, y) => {
  const { width } = config.specials[special]
  for (const { view, building, scale } of everyPlaceOf(special)) {
    for (const share of shares) expect(foundAt(view, building, scale, [share * width, y, 0]), `${share}`).toBe(false)
  }
})

test('a model has at most three boxes for the cursor, and none is higher than the model', () => {
  for (const [id, { lot, more }] of Object.entries(config.specialModels.cursorBoxes)) {
    expect(1 + more.length, id).toBeLessThanOrEqual(3)
    const isWheel = id === 'wheel'
    const top = boundsOf(build(isWheel ? 'funPark' : (id as SpecialId), looks[0]!)).max.y
    for (const height of [lot, ...more.map((box) => box.top)]) expect(height, id).toBeLessThanOrEqual(top)
  }
})
