import { expect, test } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { footprintFor, heightFor } from '../src/core/layout'
import { config } from '../src/shared/config'
import type { Building, City, FolderNode, Rect, ScannedVolume } from '../src/shared/types'

const MIB = 1024 ** 2
const GIB = 1024 ** 3

/** Pseudo-random numbers from 0 to 1 with a fixed seed (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

function emptyFolder(name: string, path: string): FolderNode {
  return {
    name,
    path,
    size: 0,
    fileCount: 0,
    ownSize: 0,
    ownFileCount: 0,
    bigFiles: [],
    createdMs: 1000,
    modifiedMs: 2000,
    denied: false,
    children: []
  }
}

/**
 * A made-up nested tree of `count` folders, each with files of its own.
 * `chainShare` of them grow from recent folders: half makes the tree about 30 levels deep.
 */
function makeTree(count: number, root = 'C:\\', chainShare = 0.5): FolderNode {
  const random = randomFrom(count)
  const tree = emptyFolder(root, root)
  const folders = [tree]
  for (let i = 1; i <= count; i += 1) {
    const from = random() < chainShare ? Math.max(0, folders.length - 5) : 0
    const parent = folders[from + Math.floor(random() * (folders.length - from))] ?? tree
    const name = `folder${i}`
    const folder = emptyFolder(name, parent === tree ? root + name : `${parent.path}\\${name}`)
    folder.ownFileCount = 1 + Math.floor(random() * 50)
    // From about 1 KB to 4 GB, small ones are more frequent.
    folder.ownSize = Math.floor(1024 * 2 ** (random() * 22))
    parent.children.push(folder)
    folders.push(folder)
  }
  // Children always come after their parents, so go backwards.
  for (const folder of folders.reverse()) {
    folder.size = folder.ownSize + folder.children.reduce((sum, child) => sum + child.size, 0)
    folder.fileCount = folder.ownFileCount + folder.children.reduce((sum, child) => sum + child.fileCount, 0)
  }
  return tree
}

function disk(id: string, letter: string, folders: number, chainShare?: number): ScannedVolume {
  const root = `${letter}:\\`
  return {
    volume: { id, root, label: `Диск ${letter}:`, kind: 'fixed', isSystem: false },
    tree: makeTree(folders, root, chainShare)
  }
}

const twoDisks = (): ScannedVolume[] => [disk('AAAA1111', 'C', 1500), disk('BBBB2222', 'D', 1500)]

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.z < b.z + b.depth && b.z < a.z + a.depth
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.z >= outer.z &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.z + inner.depth <= outer.z + outer.depth
  )
}

function overlappingPairs(buildings: Building[]): string[] {
  return buildings.flatMap((a, index) =>
    buildings
      .slice(index + 1)
      .filter((b) => overlap(a.rect, b.rect))
      .map((b) => `${a.id} and ${b.id}`)
  )
}

const volumeIdOf = (place: { id: string }): string | undefined => place.id.split('|')[0]

const emptyCity: City = { width: 0, depth: 0, districts: [], buildings: [] }

test('height is logarithmic', () => {
  expect(heightFor(0)).toBe(1)
  expect(heightFor(MIB)).toBe(3)
  expect(heightFor(100 * GIB)).toBeGreaterThanOrEqual(30)
  expect(heightFor(100 * GIB)).toBeLessThanOrEqual(40)
})

test('footprint is logarithmic and limited', () => {
  expect(footprintFor(0, config)).toBe(3)
  expect(footprintFor(MIB, config)).toBeCloseTo(3.7)
  expect(footprintFor(1000 * GIB, config)).toBe(14)
})

test('buildings do not overlap and stay in their districts', () => {
  const { width, depth, districts, buildings } = buildCity(twoDisks(), config)
  const outside = buildings.filter((building) => {
    const home = districts.find((d) => d.level === 0 && volumeIdOf(d) === volumeIdOf(building))
    return !home || !contains(home.rect, building.rect)
  })

  expect(buildings.length).toBeGreaterThan(1000)
  expect(overlappingPairs(buildings)).toEqual([])
  expect(outside).toEqual([])
  expect(districts.filter((d) => !contains({ x: 0, z: 0, width, depth }, d.rect))).toEqual([])
})

test('no building disappears', () => {
  const { districts, buildings } = buildCity([disk('AAAA1111', 'C', 3000)], config)

  expect(Math.max(...districts.map((d) => d.level))).toBeGreaterThan(9)
  expect(buildings.length).toBeGreaterThan(2000)
})

test('keeps the city dense', () => {
  // Every level adds streets, so the density is checked on a tree without artificially long chains.
  const { width, depth, buildings } = buildCity([disk('AAAA1111', 'C', 3000, 0)], config)

  expect(buildings.length).toBeGreaterThan(2000)
  expect(Math.max(width, depth)).toBeLessThanOrEqual(2000)
})

test('keeps footprints in range', () => {
  const { buildings } = buildCity([disk('AAAA1111', 'C', 3000)], config)
  const sides = buildings.flatMap(({ rect }) => [rect.width, rect.depth])

  expect(Math.min(...sides)).toBeGreaterThanOrEqual(3)
  expect(Math.max(...sides)).toBeLessThanOrEqual(14)
})

test('districts of the same level do not overlap', () => {
  const { districts } = buildCity(twoDisks(), config)
  const pairs = districts.flatMap((a, index) =>
    districts.slice(index + 1).filter((b) => a.level === b.level && overlap(a.rect, b.rect))
  )

  expect(pairs).toEqual([])
})

test('has as many disks as were given', () => {
  const disks = buildCity(twoDisks(), config).districts.filter((d) => d.level === 0)

  expect(disks.map((d) => d.info.name)).toEqual(['Диск C:', 'Диск D:'])
})

test('an empty computer gives an empty city', () => {
  expect(buildCity([], config)).toEqual(emptyCity)
  expect(buildCity([disk('AAAA1111', 'C', 0)], config)).toEqual(emptyCity)
})

test('gives the same city every time', () => {
  expect(JSON.stringify(buildCity(twoDisks(), config))).toBe(JSON.stringify(buildCity(twoDisks(), config)))
})
