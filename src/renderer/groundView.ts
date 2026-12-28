import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Object3D,
  type Ray
} from 'three'
import type { Point, Polygon } from '../core/geometry'
import { createTerrain, hitTerrain, type HeightAt, type Terrain } from '../core/ground'
import { halfWidthAt, shoreDistance } from '../core/site'
import { config } from '../shared/config'
import type { City } from '../shared/types'

export const groundColors = {
  grass: '#8f9f6a',
  water: '#4f8b9c',
  street: '#c6baa6',
  lawn: '#b3b184',
  park: '#86a35f'
} as const
const SAND = '#d9c79c'
const PAVEMENT = '#d8cebb'
const HIGHLIGHT = '#e0a030'

export interface GroundView {
  object: Object3D
  heightAt: HeightAt
  /** Where the ray meets the ground or the water. */
  hit(ray: Ray, maxDistance: number): { x: number; z: number; distance: number } | null
  /** Draws a line along the outline of a district; null removes it. */
  outline(district: Polygon | null): void
  dispose(): void
}

/** Land with painted streets, and the water. */
export function createGroundView(city: City, maxTextureSize: number, anisotropy: number): GroundView {
  const terrain = createTerrain(city.site, city.bounds)
  const texture = new CanvasTexture(paint(city, terrain, Math.min(config.ground.textureSize, maxTextureSize)))
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = anisotropy
  // The first row of the picture is the north, like the first row of the terrain.
  texture.flipY = false
  const land = new Mesh(terrainGeometry(terrain), new MeshLambertMaterial({ map: texture }))
  land.receiveShadow = true

  const side = 2 * config.ground.horizon
  const water = new Mesh(new PlaneGeometry(side, side), new MeshLambertMaterial({ color: groundColors.water }))
  water.rotation.x = -Math.PI / 2
  water.receiveShadow = true
  const { minX, maxX, minZ, maxZ } = city.bounds
  water.position.set((minX + maxX) / 2, config.ground.waterLevel, (minZ + maxZ) / 2)

  const object = new Group()
  object.add(land, water)
  // Pulled towards the camera, so that the ground does not show through the line.
  const lineMaterial = new MeshBasicMaterial({
    color: HIGHLIGHT,
    // A sign, not a part of the city: the light does not change it.
    toneMapped: false,
    // Outlines go in either direction, so the strip may look down.
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4
  })
  let line: Mesh<BufferGeometry, MeshBasicMaterial> | null = null

  function removeLine(): void {
    if (!line) return
    object.remove(line)
    line.geometry.dispose()
    line = null
  }

  return {
    object,
    heightAt: terrain.heightAt,
    hit: ({ origin, direction }, maxDistance) => hitTerrain(terrain, origin, direction, maxDistance),

    outline(district) {
      removeLine()
      if (!district) return
      line = new Mesh(lineGeometry(district, terrain.heightAt), lineMaterial)
      object.add(line)
    },

    dispose() {
      removeLine()
      lineMaterial.dispose()
      land.geometry.dispose()
      land.material.dispose()
      texture.dispose()
      water.geometry.dispose()
      water.material.dispose()
    }
  }
}

function terrainGeometry({ xs, zs, heights }: Terrain): BufferGeometry {
  const columns = xs.length
  const { cells } = config.ground
  const [shareX, shareZ] = [pictureShares(xs), pictureShares(zs)]
  const positions = new Float32Array(heights.length * 3)
  const uvs = new Float32Array(heights.length * 2)
  heights.forEach((height, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    positions.set([xs[column]!, height, zs[row]!], index * 3)
    uvs.set([shareX(xs[column]!), shareZ(zs[row]!)], index * 2)
  })
  const corners = new Uint32Array(cells * cells * 6)
  for (let row = 0; row < cells; row += 1) {
    for (let column = 0; column < cells; column += 1) {
      const a = row * columns + column
      // The same two triangles as in Terrain.heightAt.
      corners.set(
        [a, a + columns, a + 1, a + 1, a + columns, a + columns + 1],
        (row * cells + column) * 6
      )
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(corners, 1))
  geometry.computeVertexNormals()
  return geometry
}

/** Lines of the grid between which the picture has the same scale: the city gets most of the pixels. */
function pictureKnots(lines: number[]): { world: number; share: number }[] {
  const { cells, cellsBeforeCity, textureShareAround } = config.ground
  return [
    { world: lines[1]!, share: 0 },
    { world: lines[cellsBeforeCity]!, share: textureShareAround },
    { world: lines[cells - cellsBeforeCity]!, share: 1 - textureShareAround },
    { world: lines[cells - 1]!, share: 1 }
  ]
}

/** Turns a coordinate into a place in the picture; beyond the picture its edge is repeated. */
function pictureShares(lines: number[]): (world: number) => number {
  const knots = pictureKnots(lines)
  return (world) => {
    const next = Math.max(1, knots.findIndex((knot) => knot.world >= world))
    const [from, to] = world > knots.at(-1)!.world ? [knots[2]!, knots[3]!] : [knots[next - 1]!, knots[next]!]
    const share = Math.min(1, Math.max(0, (world - from.world) / (to.world - from.world)))
    return from.share + (to.share - from.share) * share
  }
}

function paint(city: City, { xs, zs }: Terrain, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser cannot draw the ground')
  context.fillStyle = groundColors.grass
  context.fillRect(0, 0, size, size)

  const drawNature = natureOf(city, xs)
  const drawStreets = streetsOf(city)
  const knotsX = pictureKnots(xs)
  const knotsZ = pictureKnots(zs)
  for (let i = 1; i < knotsX.length; i += 1) {
    for (let j = 1; j < knotsZ.length; j += 1) {
      const [left, right] = [knotsX[i - 1]!, knotsX[i]!]
      const [top, bottom] = [knotsZ[j - 1]!, knotsZ[j]!]
      const width = (right.share - left.share) * size
      const height = (bottom.share - top.share) * size
      const scaleX = width / (right.world - left.world)
      const scaleZ = height / (bottom.world - top.world)
      context.save()
      context.beginPath()
      context.rect(left.share * size, top.share * size, width, height)
      context.clip()
      context.setTransform(
        scaleX,
        0,
        0,
        scaleZ,
        left.share * size - left.world * scaleX,
        top.share * size - top.world * scaleZ
      )
      drawNature(context)
      // The dense part contains the whole city.
      if (i === 2 && j === 2) drawStreets(context)
      context.restore()
    }
  }
  return canvas
}

/** Sand along the river and the sea, also under the water. */
function natureOf({ site }: City, xs: number[]): (context: CanvasRenderingContext2D) => void {
  const { sandWidth } = config.ground
  const [west, east] = [xs[1]!, xs.at(-2)!]
  const shore: Point[] = []
  for (let x = west; x < east + 10; x += 10) shore.push({ x, z: shoreDistance(site, { x, z: 0 }) - sandWidth })
  const south = config.ground.horizon
  const beach = pathOf([...shore, { x: east + 10, z: south }, { x: west, z: south }])

  return (context) => {
    context.fillStyle = SAND
    context.fill(beach)
    context.strokeStyle = SAND
    context.lineCap = 'round'
    site.river.forEach((to, index) => {
      const from = site.river[index - 1]
      if (!from) return
      context.lineWidth = 2 * (halfWidthAt(site.riverHalfWidth, to.z) + sandWidth)
      context.beginPath()
      context.moveTo(from.x, from.z)
      context.lineTo(to.x, to.z)
      context.stroke()
    })
  }
}

function streetsOf({ site, districts, blocks }: City): (context: CanvasRenderingContext2D) => void {
  const between = config.styles[site.style].streets[0] ?? 0
  const suburbStreet = config.land.suburbs.street
  return (context) => {
    context.lineJoin = 'round'
    context.fillStyle = groundColors.street
    context.strokeStyle = groundColors.street
    for (const { level, outline } of districts) {
      const path = pathOf(outline)
      context.fill(path)
      if (level > 0) continue
      // Reaches the neighbor drive, so no grass is left between them.
      context.lineWidth = 2 * between * config.ground.pavedShare
      context.stroke(path)
    }
    for (const { kind, outline } of blocks) {
      const path = pathOf(outline)
      if (kind === 'suburb') {
        context.strokeStyle = groundColors.street
        context.lineWidth = 2 * suburbStreet
        context.stroke(path)
      }
      context.fillStyle = kind === 'park' ? groundColors.park : groundColors.lawn
      context.fill(path)
      context.strokeStyle = PAVEMENT
      context.lineWidth = 0.8
      context.stroke(path)
    }

    const { center, plazaRadius } = site
    const rings: [share: number, color: string][] = [
      [1, PAVEMENT],
      [0.8, groundColors.street],
      [0.72, PAVEMENT],
      [0.35, groundColors.park]
    ]
    for (const [share, color] of rings) {
      context.fillStyle = color
      context.beginPath()
      context.arc(center.x, center.z, plazaRadius * share, 0, 2 * Math.PI)
      context.fill()
    }
  }
}

function pathOf(polygon: Polygon): Path2D {
  const path = new Path2D()
  for (const { x, z } of polygon) path.lineTo(x, z)
  path.closePath()
  return path
}

/** A strip along the outline that follows the ground. */
function lineGeometry(outline: Polygon, heightAt: HeightAt): BufferGeometry {
  const { highlightWidth, highlightLift } = config.ground
  const points = outline.flatMap((from, index) => {
    const to = outline[(index + 1) % outline.length]!
    // Short pieces, so that the strip does not cut through a slope.
    const count = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / (2 * highlightWidth)))
    return Array.from({ length: count }, (_, i) => ({
      x: from.x + ((to.x - from.x) * i) / count,
      z: from.z + ((to.z - from.z) * i) / count
    }))
  })
  const positions: number[] = []
  const corners: number[] = []
  points.forEach(({ x, z }, index) => {
    const before = points.at(index - 1)!
    const after = points[(index + 1) % points.length]!
    const length = Math.hypot(after.x - before.x, after.z - before.z) || 1
    const acrossX = (-(after.z - before.z) / length) * (highlightWidth / 2)
    const acrossZ = ((after.x - before.x) / length) * (highlightWidth / 2)
    for (const side of [1, -1]) {
      const [px, pz] = [x + acrossX * side, z + acrossZ * side]
      positions.push(px, heightAt(px, pz) + highlightLift, pz)
    }
    const a = index * 2
    const b = ((index + 1) % points.length) * 2
    corners.push(a, b, a + 1, a + 1, b, b + 1)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(corners)
  return geometry
}
