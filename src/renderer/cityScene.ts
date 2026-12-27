import {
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
  Plane,
  Quaternion,
  Raycaster,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { centerOf, contains } from '../core/geometry'
import { hashOf } from '../core/random'
import { config } from '../shared/config'
import type { TermId } from '../shared/terms'
import type { Building, City, District } from '../shared/types'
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

/** One instance of the mesh and the building it stands for. */
interface Block {
  building: Building
  color: Color
  index: number
}

const SKY = '#cfe3ee'
const GROUND = '#b9b29f'
/** Districts by level; only the glossary uses these until the streets are painted. */
const PLATES = ['#8f9a86', '#a3ab97', '#b5b8a6']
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
  /** This point of the map is at (0, 0) of the scene. */
  let middle = { x: 0, z: 0 }
  let mesh: InstancedMesh | null = null
  /** In the order of the instances. */
  let buildings: Building[] = []
  let districts: District[] = []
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
    // Depth precision is limited: a near plane that is too close makes distant walls flicker.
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

  function addBuildings(): void {
    const next = new InstancedMesh(geometry, material, buildings.length)
    // Culling is not worth it: the city is almost always in view.
    next.frustumCulled = false
    const matrix = new Matrix4()
    const rotation = new Quaternion()
    const up = new Vector3(0, 1, 0)
    buildings.forEach((building, index) => {
      const { lot, height } = building
      const color = new Color(colorOf(building))
      // Lots turn from +x towards +z, three.js turns the other way.
      rotation.setFromAxisAngle(up, -lot.turn)
      const center = new Vector3(lot.x - middle.x, height / 2, lot.z - middle.z)
      next.setMatrixAt(index, matrix.compose(center, rotation, new Vector3(lot.width, height, lot.depth)))
      next.setColorAt(index, color)
      blocks.set(building.id, { building, color, index })
    })
    mesh = next
    scene.add(next)
  }

  function removeBuildings(): void {
    if (mesh) {
      scene.remove(mesh)
      mesh.dispose()
    }
    mesh = null
    blocks = new Map()
    highlighted = null
  }

  /** The middle of the roof, or the center of a district on the ground. */
  function topOf(id: string): Vector3 | null {
    const building = blocks.get(id)?.building
    if (building) return new Vector3(building.lot.x - middle.x, building.height, building.lot.z - middle.z)
    const district = districts.find((candidate) => candidate.id === id)
    if (!district) return null
    const center = centerOf(district.outline)
    return new Vector3(center.x - middle.x, 0, center.z - middle.z)
  }

  /** The deepest district at the point where the ray meets the ground. */
  function districtUnder(raycaster: Raycaster): District | null {
    const point = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0)), new Vector3())
    if (!point) return null
    const onMap = { x: point.x + middle.x, z: point.z + middle.z }
    let deepest: District | null = null
    for (const district of districts) {
      if (deepest && district.level <= deepest.level) continue
      if (contains(district.outline, onMap)) deepest = district
    }
    return deepest
  }

  function paint(block: Block, color: Color): void {
    mesh?.setColorAt(block.index, color)
    if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true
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
      removeBuildings()
      const { minX, maxX, minZ, maxZ } = city.bounds
      side = Math.max(maxX - minX, maxZ - minZ)
      middle = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }
      area = areaOver(city)
      ;({ buildings, districts } = city)
      addBuildings()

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

      // Buildings stand on the ground, so the ground is never in front of them.
      const [hit] = mesh ? raycaster.intersectObject(mesh) : []
      const building = hit?.instanceId === undefined ? undefined : buildings[hit.instanceId]
      if (building) return { type: 'building', building }
      const district = districtUnder(raycaster)
      return district && { type: 'district', district }
    },

    highlight(place) {
      // Districts are not drawn yet, so there is nothing to highlight.
      const next = place?.type === 'building' ? (blocks.get(place.building.id) ?? null) : null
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
      const point = topOf(id)
      if (!point) return null
      camera.updateMatrixWorld()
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
      removeBuildings()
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
function areaOver({ bounds }: City): GroundArea {
  const x = (bounds.maxX - bounds.minX) * (0.5 + config.camera.edgeMargin)
  const z = (bounds.maxZ - bounds.minZ) * (0.5 + config.camera.edgeMargin)
  return { minX: -x, maxX: x, minZ: -z, maxZ: z }
}

function colorOf({ id, kind, info }: Building): string {
  if (info.denied) return DENIED
  if (kind === 'tower') return TOWER
  // The color depends only on the id, so it stays the same after every scan.
  return BUILDINGS[hashOf(id) % BUILDINGS.length]!
}
