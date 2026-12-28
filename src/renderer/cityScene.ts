import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MathUtils,
  Matrix4,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { centerOf, contains, type Point } from '../core/geometry'
import type { HeightAt } from '../core/ground'
import { config } from '../shared/config'
import type { TermId } from '../shared/terms'
import type { Building, City, District, SpecialId } from '../shared/types'
import { createBuildingView, type BuildingView } from './buildingView'
import { clampTarget, distanceLimits, heightAbove, type GroundArea } from './cameraLimits'
import { createGroundView, groundColors, type GroundView } from './groundView'
import { houseColors } from './houses'
import { createSceneryView, type SceneryView } from './sceneryView'
import { specialColors } from './specialModels'

export type Place = { type: 'building'; building: Building } | { type: 'district'; district: District }

export interface CityScene {
  setCity(city: City): void
  /** The building under the cursor, otherwise the deepest district. */
  pick(clientX: number, clientY: number): Place | null
  highlight(place: Place | null): void
  setShadows(on: boolean): void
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

const SKY = '#cfe3ee'

/** Every district is streets with lawns between them. */
const LAND = [groundColors.street, groundColors.lawn]

/** The colors in which the scene draws each kind of place; an ordinary building has some of these. */
export const termColors: Record<TermId, readonly string[]> = {
  city: [groundColors.grass, groundColors.water],
  okruh: LAND,
  district: LAND,
  quarter: LAND,
  building: houseColors.house,
  skyscraper: houseColors.skyscraper,
  dormitory: houseColors.house,
  suburb: houseColors.house,
  locked: houseColors.locked,
  ...specialTermColors()
}

function specialTermColors(): Record<SpecialId, readonly string[]> {
  const colors = Object.entries(specialColors).map(([id, color]) => [id, [color]])
  return Object.fromEntries(colors) as Record<SpecialId, readonly string[]>
}

const FIELD_OF_VIEW = 45
/** From the west, but off both axes, so the visible sides of a building differ in brightness. */
const TO_SUN = new Vector3(-1, 1.6, 0.7).normalize()

/** onHomeMove runs after every step of the move home: the city shifts under a cursor that stands still. */
export function createCityScene(canvas: HTMLCanvasElement, onHomeMove: () => void = () => {}): CityScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  const scene = new Scene()
  scene.background = new Color(SKY)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  const sun = new DirectionalLight('#ffe2b8', 3)
  sun.position.copy(TO_SUN)
  scene.add(sun, sun.target, new HemisphereLight('#eaf1f5', '#9a8a6c', 1.75))

  // The city stands still, so its shadows are drawn only when it changes.
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false

  const fog = new Fog(SKY)
  scene.fog = fog

  const camera = new PerspectiveCamera(FIELD_OF_VIEW)
  const controls = new MapControls(camera, canvas)
  controls.enableDamping = false
  controls.zoomToCursor = true
  controls.minPolarAngle = MathUtils.degToRad(config.camera.minTiltDegrees)
  controls.maxPolarAngle = MathUtils.degToRad(config.camera.maxTiltDegrees)

  /** The longest side of the map. */
  let side = 0
  let area: GroundArea = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }
  /** Where the camera looks first. */
  let middle = new Vector3()
  let groundView: GroundView | null = null
  let buildingView: BuildingView | null = null
  let sceneryView: SceneryView | null = null
  let districts: District[] = []
  /** The id of the highlighted district. */
  let outlined: string | null = null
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
    // The fog hides everything beyond this.
    camera.far = fog.far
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
    return { target: middle.clone(), offset: new Spherical().setFromVector3(offset) }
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

  /** The surface under a point: the ground or the water. */
  function surfaceAt({ x, z }: Vector3): number {
    return Math.max(config.ground.waterLevel, groundView?.heightAt(x, z) ?? 0)
  }

  /** Moves the target back over the city and the camera with it, so that the view does not tilt. */
  function keepOverCity(): void {
    const { target } = controls
    const { x, z } = clampTarget(target, area)
    const shift = new Vector3(x - target.x, 0, z - target.z)
    // The target follows the ground; otherwise the camera could not come close to a low street.
    shift.y = surfaceAt(new Vector3(x, 0, z)) - target.y
    target.add(shift)
    camera.position.add(shift)
  }

  function keepAboveGround(): void {
    const height = heightAbove(camera.position.y, surfaceAt(camera.position), config)
    if (height === camera.position.y) return
    camera.position.y = height
    camera.lookAt(controls.target)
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

  function dispose(views: (GroundView | BuildingView | SceneryView | null)[]): void {
    for (const view of views) {
      if (!view) continue
      scene.remove(view.object)
      view.dispose()
    }
  }

  /** The middle of the roof, or the center of a district on the ground. */
  function topOf(id: string): Vector3 | null {
    const roof = buildingView?.roofOf(id)
    if (roof) return roof
    const district = districts.find((candidate) => candidate.id === id)
    if (!district || !groundView) return null
    const { x, z } = centerOf(district.outline)
    return new Vector3(x, groundView.heightAt(x, z), z)
  }

  function deepestDistrictAt(point: Point): District | null {
    let deepest: District | null = null
    for (const district of districts) {
      if (deepest && district.level <= deepest.level) continue
      if (contains(district.outline, point)) deepest = district
    }
    return deepest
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
    keepAboveGround()
    requestRender()
  })
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  resize()

  return {
    setCity(city) {
      const old = [groundView, buildingView, sceneryView]
      for (const view of old) if (view) scene.remove(view.object)
      outlined = null
      const { minX, maxX, minZ, maxZ } = city.bounds
      side = Math.max(maxX - minX, maxZ - minZ)
      area = areaOver(city)
      districts = city.districts
      const { maxTextureSize } = renderer.capabilities
      groundView = createGroundView(city, maxTextureSize, renderer.capabilities.getMaxAnisotropy())
      buildingView = createBuildingView(city.buildings, groundView.heightAt)
      sceneryView = createSceneryView(city, groundView.heightAt)
      scene.add(groundView.object, buildingView.object, sceneryView.object)

      middle = new Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
      middle.y = surfaceAt(middle)
      const visibleSide = Math.max(side, config.fog.minSide)
      fog.near = config.fog.startInSides * visibleSide
      fog.far = config.fog.endInSides * visibleSide

      aimSun(sun, city, groundView.heightAt, Math.min(config.shadows.mapSize, maxTextureSize))
      renderer.shadowMap.needsUpdate = true
      if (userMovedCamera) controls.maxDistance = Math.max(controls.maxDistance, distanceLimits(side, config).max)
      else showWholeCity()
      render()
      // Only now: the new city has used the compiled shaders of the old one, and compiling is slow.
      dispose(old)
    },

    pick(clientX, clientY) {
      const { left, top, width, height } = canvas.getBoundingClientRect()
      const pointer = new Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2)
      camera.updateMatrixWorld()
      const raycaster = new Raycaster()
      raycaster.setFromCamera(pointer, camera)

      const onGround = groundView?.hit(raycaster.ray, camera.far) ?? null
      const hit = buildingView?.hit(raycaster) ?? null
      // A hill may stand in front of a building.
      if (hit && (!onGround || hit.distance <= onGround.distance)) return { type: 'building', building: hit.building }
      const district = onGround && deepestDistrictAt(onGround)
      return district && { type: 'district', district }
    },

    highlight(place) {
      buildingView?.highlight(place?.type === 'building' ? place.building.id : null)
      const district = place?.type === 'district' ? place.district : null
      if (outlined !== (district?.id ?? null)) {
        groundView?.outline(district?.outline ?? null)
        outlined = district?.id ?? null
      }
      requestRender()
    },

    setShadows(on) {
      if (sun.castShadow === on) return
      sun.castShadow = on
      renderer.shadowMap.needsUpdate = on
      if (!on) {
        // A weak graphics card gets its memory back.
        sun.shadow.dispose()
        sun.shadow.map = null
      }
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
      dispose([groundView, buildingView, sceneryView])
      sun.dispose()
      renderer.dispose()
    }
  }
}

/** Fits the shadow map to the city as tightly as possible: every pixel of it counts. */
function aimSun(sun: DirectionalLight, city: City, heightAt: HeightAt, mapSize: number): void {
  const { margin, normalBiasPixels } = config.shadows
  const { minX, maxX, minZ, maxZ } = city.bounds
  const bottom = -config.ground.waterDepth
  const top = city.buildings.reduce((max, { lot, height }) => Math.max(max, heightAt(lot.x, lot.z) + height), 0) + margin
  sun.target.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
  sun.position.copy(sun.target.position).add(TO_SUN)

  // The city as the sun sees it: x to the right, y up, z towards the sun.
  const view = new Matrix4().lookAt(sun.position, sun.target.position, sun.shadow.camera.up).setPosition(sun.position).invert()
  const seen = new Box3()
  for (const x of [minX - margin, maxX + margin]) {
    for (const y of [bottom, top]) {
      for (const z of [minZ - margin, maxZ + margin]) seen.expandByPoint(new Vector3(x, y, z).applyMatrix4(view))
    }
  }
  const { camera } = sun.shadow
  camera.left = seen.min.x
  camera.right = seen.max.x
  camera.bottom = seen.min.y
  camera.top = seen.max.y
  // Distances are measured away from the sun; a part of the city may be behind this camera.
  camera.near = -seen.max.z
  camera.far = -seen.min.z
  camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(mapSize, mapSize)
  const pixel = Math.max(seen.max.x - seen.min.x, seen.max.y - seen.min.y) / mapSize
  sun.shadow.normalBias = normalBiasPixels * pixel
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

/** The city with a margin on each side. */
function areaOver({ bounds: { minX, maxX, minZ, maxZ } }: City): GroundArea {
  const x = (maxX - minX) * config.camera.edgeMargin
  const z = (maxZ - minZ) * config.camera.edgeMargin
  return { minX: minX - x, maxX: maxX + x, minZ: minZ - z, maxZ: maxZ + z }
}