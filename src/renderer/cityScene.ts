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
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { config } from '../shared/config'
import type { TermId } from '../shared/terms'
import type { Building, City, District, Rect } from '../shared/types'
import { clampTarget, distanceLimits, type GroundArea } from './cameraLimits'

export type Place = { type: 'building'; building: Building } | { type: 'district'; district: District }

export interface CityScene {
  setCity(city: City): void
  /** The building under the cursor, otherwise the deepest district. */
  pick(clientX: number, clientY: number): Place | null
  highlight(place: Place | null): void
  /** Moves the camera back to the first view. */
  goHome(): void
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

/** Where the camera looks, and where it is relative to that point. */
interface View {
  target: Vector3
  offset: Spherical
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
const GROUND = '#b9b29f'
/** District plates by level; deeper levels get the last color. */
const PLATES = ['#8f9a86', '#a3ab97', '#b5b8a6', '#c3c3b4']
const DEEP_PLATE = '#cdccc0'
const BUILDINGS = ['#d8cfc0', '#c9b8a2', '#bfc4c6', '#a9b2b8']
const TOWER = '#6f7f8f'
const DENIED = '#5a5a5a'
const HIGHLIGHT = '#e0a030'

/** The colors in which the scene draws each kind of place; an ordinary building has one of several. */
export const termColors: Record<TermId, readonly string[]> = {
  city: [GROUND],
  okruh: [PLATES[0]!],
  district: [PLATES[1]!],
  quarter: [PLATES[2]!],
  building: BUILDINGS,
  skyscraper: [TOWER],
  dormitory: BUILDINGS,
  suburb: BUILDINGS,
  locked: [DENIED]
}

const FIELD_OF_VIEW = 45
/** The ground continues a little beyond the city. */
const GROUND_FACTOR = 1.2

/** onHomeMove runs after every step of the move home: the city shifts under a cursor that stands still. */
export function createCityScene(canvas: HTMLCanvasElement, onHomeMove: () => void = () => {}): CityScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  const scene = new Scene()
  scene.background = new Color(SKY)
  const sun = new DirectionalLight('#fff4e0', 2.2)
  // Off both axes, so the visible sides of a building differ in brightness.
  sun.position.set(-1, 1.6, 0.7)
  scene.add(sun, new HemisphereLight('#ffffff', '#8a8578', 1.6))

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

  /** The longest side of the map. */
  let side = 0
  let area: GroundArea = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }
  let meshes: InstancedMesh[] = []
  let blocks = new Map<string, Block>()
  let highlighted: Block | null = null
  let frame = 0
  let userIsMoving = false
  let userMovedCamera = false
  /** The next step of the move home; 0 when the camera is not going there. */
  let homeFrame = 0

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

  /** Looks at the center of the city from the south. */
  function homeView(): View {
    const { startHeightInSides, startBackInSides } = config.camera
    const offset = new Vector3(0, startHeightInSides * side, startBackInSides * side)
    return { target: new Vector3(), offset: new Spherical().setFromVector3(offset) }
  }

  function currentView(): View {
    const offset = camera.position.clone().sub(controls.target)
    return { target: controls.target.clone(), offset: new Spherical().setFromVector3(offset) }
  }

  function setView({ target, offset }: View): void {
    controls.target.copy(target)
    camera.position.setFromSpherical(offset).add(target)
    controls.update()
  }

  function showWholeCity(): void {
    const { min, max } = distanceLimits(side, config)
    controls.minDistance = min
    controls.maxDistance = max
    setView(homeView())
  }

  function stopGoingHome(): void {
    cancelAnimationFrame(homeFrame)
    homeFrame = 0
  }

  function arriveHome(): void {
    stopGoingHome()
    // From now on a resized window shows the whole city again.
    userMovedCamera = false
    showWholeCity()
  }

  /** Moves the target back over the city and the camera with it, so that the view does not tilt. */
  function keepOverCity(): void {
    const { x, z } = clampTarget(controls.target, area)
    const shift = new Vector3(x - controls.target.x, 0, z - controls.target.z)
    controls.target.add(shift)
    camera.position.add(shift)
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
    stopGoingHome()
    userIsMoving = true
  })
  controls.addEventListener('end', () => {
    userIsMoving = false
  })
  controls.addEventListener('change', () => {
    if (userIsMoving) {
      userMovedCamera = true
      keepOverCity()
    }
    requestRender()
  })
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  resize()

  return {
    setCity(city) {
      removeBlocks()
      side = Math.max(city.width, city.depth)
      area = areaOver(city)
      const plates = city.districts.map((district) => plateOf(district, city))
      const buildings = city.buildings.map((building) =>
        blockOf(building, city, groundLevelUnder(building, city.districts))
      )
      addBlocks(plates)
      addBlocks(buildings)

      ground.visible = side > 0
      ground.scale.set(side * GROUND_FACTOR, 1, side * GROUND_FACTOR)
      ground.position.y = -0.5

      if (userMovedCamera) controls.maxDistance = Math.max(controls.maxDistance, distanceLimits(side, config).max)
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

    goHome() {
      // While a button is pressed, the camera belongs to the mouse.
      if (side === 0 || userIsMoving) return
      stopGoingHome()
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        arriveHome()
        onHomeMove()
        return
      }
      const from = currentView()
      const startedAt = performance.now()
      const step = (): void => {
        const progress = Math.min(1, (performance.now() - startedAt) / config.camera.homeMs)
        if (progress === 1) {
          arriveHome()
        } else {
          // The city may be updated on the way, so home is found again at every step.
          setView(viewBetween(from, homeView(), MathUtils.smoothstep(progress, 0, 1)))
          homeFrame = requestAnimationFrame(step)
        }
        onHomeMove()
      }
      homeFrame = requestAnimationFrame(step)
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
      stopGoingHome()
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

/** The camera flies around the target, not through it, and turns the short way. */
function viewBetween(from: View, to: View, share: number): View {
  const turn = MathUtils.euclideanModulo(to.offset.theta - from.offset.theta + Math.PI, 2 * Math.PI) - Math.PI
  return {
    target: from.target.clone().lerp(to.target, share),
    offset: new Spherical(
      MathUtils.lerp(from.offset.radius, to.offset.radius, share),
      MathUtils.lerp(from.offset.phi, to.offset.phi, share),
      from.offset.theta + turn * share
    )
  }
}

/** The city with a margin on each side; its center is at (0, 0). */
function areaOver({ width, depth }: City): GroundArea {
  const x = width * (0.5 + config.camera.edgeMargin)
  const z = depth * (0.5 + config.camera.edgeMargin)
  return { minX: -x, maxX: x, minZ: -z, maxZ: z }
}

function idOf(place: Place): string {
  return place.type === 'building' ? place.building.id : place.district.id
}

/** The top of a district plate: each level is one plate higher than the previous one. */
function plateTop(level: number): number {
  return (level + 1) * config.districtThickness
}

function plateOf(district: District, city: City): Omit<Block, 'mesh' | 'index'> {
  const top = plateTop(district.level)
  return {
    place: { type: 'district', district },
    box: boxOver(district.rect, city, top - config.districtThickness, top),
    color: new Color(PLATES[district.level] ?? DEEP_PLATE)
  }
}

function blockOf(building: Building, city: City, bottom: number): Omit<Block, 'mesh' | 'index'> {
  return {
    place: { type: 'building', building },
    box: boxOver(building.rect, city, bottom, bottom + building.height),
    color: new Color(colorOf(building))
  }
}

function colorOf({ id, kind, info }: Building): string {
  if (info.denied) return DENIED
  if (kind === 'tower') return TOWER
  // The color depends only on the id, so it stays the same after every scan.
  let hash = 0
  for (let i = 0; i < id.length; i += 1) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0
  return BUILDINGS[hash % BUILDINGS.length]!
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
function boxOver(rect: Rect, city: City, bottom: number, top: number): Box3 {
  const x = rect.x - city.width / 2
  const z = rect.z - city.depth / 2
  return new Box3(new Vector3(x, bottom, z), new Vector3(x + rect.width, top, z + rect.depth))
}
