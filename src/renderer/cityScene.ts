import {
  Box3,
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { config } from '../shared/config'
import type { Building, City, District, Rect } from '../shared/types'

export type Place = { type: 'building'; building: Building } | { type: 'district'; district: District }

export interface CityScene {
  setCity(city: City): void
  /** The building under the cursor, otherwise the deepest district. */
  pick(clientX: number, clientY: number): Place | null
  highlight(place: Place | null): void
  /** Where the middle of the roof is in the window; null if it is out of view. */
  screenPointOf(id: string): { x: number; y: number } | null
  dispose(): void
}

declare global {
  interface Window {
    /** Only in tests. */
    cityScene?: CityScene
  }
}

/** One instance of a mesh and the place it stands for. */
interface Block {
  place: Place
  box: Box3
  color: Color
  mesh: InstancedMesh
  index: number
}

const SKY = '#cfe3ee'
const GROUND = '#d9d4c7'
const BUILDING = '#8f959b'
const TOWER = '#6f7f8f'
const DENIED = '#5a5a5a'
const HIGHLIGHT = '#e0a030'
const WHITE = new Color('#ffffff')

const FIELD_OF_VIEW = 45
/** The ground continues a little beyond the city. */
const GROUND_FACTOR = 1.2
const FIT_MARGIN = 1.05

export function createCityScene(canvas: HTMLCanvasElement): CityScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  const scene = new Scene()
  scene.background = new Color(SKY)
  const sun = new DirectionalLight('#ffffff', 2)
  sun.position.set(-1, 2, 1.5)
  scene.add(sun, new HemisphereLight('#ffffff', GROUND, 1.8))

  const geometry = new BoxGeometry(1, 1, 1)
  const material = new MeshLambertMaterial()
  const ground = new Mesh(geometry, new MeshLambertMaterial({ color: GROUND }))
  ground.visible = false
  scene.add(ground)

  const camera = new PerspectiveCamera(FIELD_OF_VIEW)
  const controls = new MapControls(camera, canvas)
  controls.enableDamping = false
  controls.zoomToCursor = true
  controls.minPolarAngle = MathUtils.degToRad(config.camera.minTiltDegrees)
  controls.maxPolarAngle = MathUtils.degToRad(config.camera.maxTiltDegrees)
  controls.minDistance = config.camera.minDistance

  let side = 0
  let tallest = 0
  let meshes: InstancedMesh[] = []
  let blocks = new Map<string, Block>()
  let highlighted: Block | null = null
  let frame = 0
  let userIsMoving = false
  let userMovedCamera = false

  function render(): void {
    cancelAnimationFrame(frame)
    frame = 0
    // Depth precision is limited: a near plane that is too close makes distant plates flicker.
    const distance = controls.getDistance()
    camera.near = Math.max(0.5, distance / 50)
    camera.far = distance + 4 * side + 100
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  }

  /** Several changes within one frame are drawn once. */
  function requestRender(): void {
    if (frame === 0) frame = requestAnimationFrame(render)
  }

  /** Looks at the center so that the whole city, roofs included, fits in the window. */
  function showWholeCity(): void {
    const tilt = MathUtils.degToRad(config.camera.startTiltDegrees)
    const towardsCamera = new Vector3(0, Math.cos(tilt), Math.sin(tilt))
    const up = new Vector3(0, Math.sin(tilt), -Math.cos(tilt))
    const tanY = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2))
    const tanX = tanY * camera.aspect

    let distance = config.camera.minDistance
    for (const x of [-side / 2, side / 2]) {
      for (const y of [0, tallest]) {
        for (const z of [-side / 2, side / 2]) {
          const corner = new Vector3(x, y, z)
          const needed = Math.max(Math.abs(corner.x) / tanX, Math.abs(corner.dot(up)) / tanY)
          distance = Math.max(distance, (needed + corner.dot(towardsCamera)) * FIT_MARGIN)
        }
      }
    }
    // A narrow window or a very tall tower may need more than the usual limit.
    controls.maxDistance = Math.max(config.camera.maxDistanceInSides * side, distance)
    controls.target.set(0, 0, 0)
    camera.position.copy(towardsCamera).multiplyScalar(distance)
    controls.update()
  }

  function resize(): void {
    const { clientWidth, clientHeight } = canvas
    // A minimized window has no size.
    if (clientWidth === 0 || clientHeight === 0) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(clientWidth, clientHeight, false)
    camera.aspect = clientWidth / clientHeight
    camera.updateProjectionMatrix()
    if (side > 0 && !userMovedCamera) showWholeCity()
    // Resizing clears the canvas, so waiting for the next frame would show a flash.
    render()
  }

  function addBlocks(items: Omit<Block, 'mesh' | 'index'>[]): void {
    const mesh = new InstancedMesh(geometry, material, items.length)
    // The bounding sphere is not worth computing: the city is almost always in view.
    mesh.frustumCulled = false
    const matrix = new Matrix4()
    const noRotation = new Quaternion()
    items.forEach((item, index) => {
      const center = item.box.getCenter(new Vector3())
      mesh.setMatrixAt(index, matrix.compose(center, noRotation, item.box.getSize(new Vector3())))
      mesh.setColorAt(index, item.color)
      blocks.set(idOf(item.place), { ...item, mesh, index })
    })
    meshes.push(mesh)
    scene.add(mesh)
  }

  function removeBlocks(): void {
    for (const mesh of meshes) {
      scene.remove(mesh)
      mesh.dispose()
    }
    meshes = []
    blocks = new Map()
    highlighted = null
  }

  function paint(block: Block, color: Color): void {
    block.mesh.setColorAt(block.index, color)
    if (block.mesh.instanceColor) block.mesh.instanceColor.needsUpdate = true
  }

  controls.addEventListener('start', () => {
    userIsMoving = true
  })
  controls.addEventListener('end', () => {
    userIsMoving = false
  })
  controls.addEventListener('change', () => {
    if (userIsMoving) userMovedCamera = true
    requestRender()
  })
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  resize()

  return {
    setCity(city) {
      removeBlocks()
      side = city.side
      const plates = city.districts.map((district) => plateOf(district, side))
      const buildings = city.buildings.map((building) =>
        blockOf(building, side, groundLevelUnder(building, city.districts))
      )
      addBlocks(plates)
      addBlocks(buildings)
      tallest = buildings.reduce((max, { box }) => Math.max(max, box.max.y), 0)

      ground.visible = side > 0
      ground.scale.set(side * GROUND_FACTOR, 1, side * GROUND_FACTOR)
      ground.position.y = -0.5

      if (userMovedCamera) controls.maxDistance = Math.max(controls.maxDistance, config.camera.maxDistanceInSides * side)
      else showWholeCity()
      render()
    },

    pick(clientX, clientY) {
      const { left, top, width, height } = canvas.getBoundingClientRect()
      const pointer = new Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2)
      camera.updateMatrixWorld()
      const raycaster = new Raycaster()
      raycaster.setFromCamera(pointer, camera)

      // Every place is a box, and a deeper plate lies higher, so the nearest box is the answer.
      const hit = new Vector3()
      let nearest: Place | null = null
      let nearestDistance = Infinity
      for (const { box, place } of blocks.values()) {
        if (!raycaster.ray.intersectBox(box, hit)) continue
        const distance = hit.distanceTo(raycaster.ray.origin)
        if (distance < nearestDistance) {
          nearest = place
          nearestDistance = distance
        }
      }
      return nearest
    },

    highlight(place) {
      const next = place ? (blocks.get(idOf(place)) ?? null) : null
      if (next === highlighted) return
      if (highlighted) paint(highlighted, highlighted.color)
      if (next) paint(next, new Color(HIGHLIGHT))
      highlighted = next
      requestRender()
    },

    screenPointOf(id) {
      const block = blocks.get(id)
      if (!block) return null
      camera.updateMatrixWorld()
      const point = block.box.getCenter(new Vector3())
      point.y = block.box.max.y
      point.project(camera)
      if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) return null
      const { left, top, width, height } = canvas.getBoundingClientRect()
      return { x: left + ((point.x + 1) / 2) * width, y: top + ((1 - point.y) / 2) * height }
    },

    dispose() {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      controls.dispose()
      removeBlocks()
      geometry.dispose()
      material.dispose()
      ground.material.dispose()
      renderer.dispose()
    }
  }
}

function idOf(place: Place): string {
  return place.type === 'building' ? place.building.id : place.district.id
}

/** The top of a district plate: each level is one plate higher than the previous one. */
function plateTop(level: number): number {
  return (level + 1) * config.districtThickness
}

function plateOf(district: District, side: number): Omit<Block, 'mesh' | 'index'> {
  const top = plateTop(district.level)
  return {
    place: { type: 'district', district },
    box: boxOver(district.rect, side, top - config.districtThickness, top),
    color: new Color(GROUND).lerp(WHITE, Math.min(0.8, 0.15 * (district.level + 1)))
  }
}

function blockOf(building: Building, side: number, bottom: number): Omit<Block, 'mesh' | 'index'> {
  return {
    place: { type: 'building', building },
    box: boxOver(building.rect, side, bottom, bottom + building.height),
    color: new Color(building.info.denied ? DENIED : building.kind === 'tower' ? TOWER : BUILDING)
  }
}

/** Buildings stand on the plate of their own district; otherwise deep plates would bury low ones. */
function groundLevelUnder({ rect }: Building, districts: District[]): number {
  const x = rect.x + rect.width / 2
  const z = rect.z + rect.depth / 2
  let level = -1
  for (const district of districts) {
    const { x: left, z: top, width, depth } = district.rect
    if (district.level > level && x >= left && x <= left + width && z >= top && z <= top + depth) {
      level = district.level
    }
  }
  return plateTop(level)
}

/** The city is described from its corner, but the center of the map is at (0, 0). */
function boxOver(rect: Rect, side: number, bottom: number, top: number): Box3 {
  const x = rect.x - side / 2
  const z = rect.z - side / 2
  return new Box3(new Vector3(x, bottom, z), new Vector3(x + rect.width, top, z + rect.depth))
}
