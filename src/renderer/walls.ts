import {
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  type BufferGeometry,
  type WebGLProgramParametersWithUniforms
} from 'three'
import { geometryOf, type Wall, type WindowStyle } from './shapes'

/** The size of one place for a window, in units. */
const PLACES: Record<WindowStyle, { width: number; height: number }> = {
  house: { width: 1.55, height: 2 },
  block: { width: 1.55, height: 2 },
  glass: { width: 1.15, height: 1.5 }
}
/** The strip under the roof has no windows. */
const TOP_STRIP = 0.3

/** How many places for windows a wall has: in a row on the front and on a side, and rows above each other. */
export function windowGrid(
  width: number,
  depth: number,
  height: number,
  style: WindowStyle
): { front: number; side: number; rows: number } {
  const place = PLACES[style]
  const count = (length: number, step: number): number => Math.max(1, Math.floor(length / step))
  return {
    front: count(width, place.width),
    side: count(depth, place.width),
    rows: count(height - TOP_STRIP, place.height)
  }
}

/** All walls in one mesh; the shader draws their windows and doors. */
export function wallMesh(walls: Wall[]): InstancedMesh<BufferGeometry, MeshLambertMaterial> {
  const geometry = geometryOf('box')
  const material = new MeshLambertMaterial()
  material.onBeforeCompile = addWindows
  const mesh = new InstancedMesh(geometry, material, walls.length)
  mesh.name = 'wall'
  // Culling is not worth it: the city is almost always in view.
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true

  const sizes = new Float32Array(walls.length * 4)
  const grids = new Float32Array(walls.length * 3)
  const looks = new Float32Array(walls.length * 3)
  const color = new Color()
  walls.forEach(({ matrix, size, buried, color: name, windows }, index) => {
    const [width, height, depth] = size
    const { front, side, rows } = windowGrid(width, depth, height - buried, windows.style)
    sizes.set([width, height, depth, buried], index * 4)
    grids.set([front, side, rows], index * 3)
    // From the place itself: the windows stay the same when another building appears.
    const [x, z] = [matrix.elements[12]!, matrix.elements[14]!]
    const pattern = Math.abs(Math.sin(x * 12.9898 + z * 78.233))
    looks.set([windows.share, windows.style === 'glass' ? 1 : 0, pattern], index * 3)
    mesh.setMatrixAt(index, matrix)
    mesh.setColorAt(index, color.set(name))
  })
  geometry.setAttribute('wallSize', new InstancedBufferAttribute(sizes, 4))
  geometry.setAttribute('wallGrid', new InstancedBufferAttribute(grids, 3))
  geometry.setAttribute('wallLook', new InstancedBufferAttribute(looks, 3))
  return mesh
}

/** One function for all materials, so that three.js compiles the shader once. */
function addWindows(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_BODY}`)
}

// The values of a whole wall are flat: interpolated ones differ a little between pixels, and windows flicker.
const VERTEX_HEAD = `
attribute vec4 wallSize;
attribute vec3 wallGrid;
attribute vec3 wallLook;
varying vec3 vWallPoint;
flat varying vec3 vWallSide;
flat varying vec4 vWallSize;
flat varying vec3 vWallGrid;
flat varying vec3 vWallLook;
`

const VERTEX_BODY = `
vWallPoint = position * wallSize.xyz;
vWallSide = normal;
vWallSize = wallSize;
vWallGrid = wallGrid;
vWallLook = wallLook;
`

const FRAGMENT_HEAD = `
varying vec3 vWallPoint;
flat varying vec3 vWallSide;
flat varying vec4 vWallSize;
flat varying vec3 vWallGrid;
flat varying vec3 vWallLook;

float wallRandom(vec2 place) {
  return fract(sin(dot(place, vec2(12.9898, 78.233))) * 43758.5453);
}

/** 1 inside a rectangle, with edges as soft as a pixel. */
float inRect(vec2 point, vec2 low, vec2 high, vec2 blur) {
  vec2 inside = smoothstep(low - blur, low + blur, point) * (1.0 - smoothstep(high - blur, high + blur, point));
  return inside.x * inside.y;
}
`

const FRAGMENT_BODY = `
if (abs(vWallSide.y) < 0.5) {
  bool onSide = abs(vWallSide.x) > 0.5;
  bool isGlass = vWallLook.y > 0.5;
  float len = onSide ? vWallSize.z : vWallSize.x;
  float along = (onSide ? vWallPoint.z : vWallPoint.x) + len * 0.5;
  float up = vWallPoint.y - vWallSize.w;
  float height = vWallSize.y - vWallSize.w;
  float columns = onSide ? vWallGrid.y : vWallGrid.x;

  // Every place is a square from 0 to 1 in "inPlace".
  vec2 grid = vec2(along * columns / len, (up - 0.15) * vWallGrid.z / (height - ${TOP_STRIP.toFixed(2)}));
  vec2 place = floor(grid);
  vec2 inPlace = fract(grid);
  vec2 pixel = max(fwidth(grid), vec2(0.001));
  vec2 blur = pixel * 0.7;
  float detail = clamp(1.3 - max(pixel.x, pixel.y) * 1.6, 0.0, 1.0);

  float wallId = vWallSide.x * 2.0 + vWallSide.z * 5.0;
  float hasWindow = step(wallRandom(place + wallId + vWallLook.z * 91.0), vWallLook.x);
  if (up < 0.15 || up > height - 0.12 || vWallLook.x <= 0.0) hasWindow = 0.0;

  vec2 low = isGlass ? vec2(0.1, 0.14) : vec2(0.24, 0.26);
  vec2 high = isGlass ? vec2(0.9, 0.9) : vec2(0.76, 0.8);
  float inFrame = inRect(inPlace, low - 0.07, high + 0.07, blur) * hasWindow;
  float inWindow = inRect(inPlace, low, high, blur) * hasWindow;
  float bar = isGlass ? 0.0 : inRect(inPlace, vec2(0.475, 0.0), vec2(0.525, 1.0), blur);

  vec3 plain = diffuseColor.rgb;
  float shade = wallRandom(place * 3.0 + wallId + vWallLook.z);
  vec3 glass = mix(vec3(0.17, 0.25, 0.31), vec3(0.42, 0.56, 0.63), shade);
  vec3 near = mix(plain, mix(plain, vec3(1.0), 0.55), inFrame);
  near = mix(near, glass * (1.0 - 0.45 * bar), inWindow);

  // Only a wall that stands on the ground has a door, in the middle of its front.
  bool isDoorPlace = place.y < 0.5 && abs(place.x - floor(columns * 0.5)) < 0.5;
  if (vWallSize.w > 0.0 && vWallSide.z < -0.5 && !isGlass && isDoorPlace) {
    vec3 wood = vec3(0.24, 0.13, 0.08);
    near = mix(mix(near, plain, hasWindow), wood, inRect(inPlace, vec2(0.26, -0.1), vec2(0.74, 0.82), blur));
  }

  // Windows smaller than a pixel would flicker, so far away there is only their average color.
  vec3 average = mix(plain, glass, 0.33 * 0.75 * vWallLook.x);
  diffuseColor.rgb = mix(average, near, detail);
  if (up > height - 0.3) diffuseColor.rgb = mix(plain, vec3(1.0), 0.35);
  if (up < 0.35) diffuseColor.rgb *= 0.78;
}
`
