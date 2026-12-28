import { expect, test } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { contains, cornersOf, polygonsOverlap } from '../src/core/geometry'
import { riverSide } from '../src/core/site'
import { config } from '../src/shared/config'
import type { City, CityDesign, FolderNode, ScannedVolume, SpecialId } from '../src/shared/types'
import { addFolder, emptyFolder, foldersOf, makeDisk, makeSystemDisk, recount } from './helpers/fakeDisk'
import { overlappingLots } from './helpers/lotChecks'

const twoDisks = (): ScannedVolume[] => [makeDisk('AAAA1111', 'C', 1500), makeDisk('BBBB2222', 'D', 1500)]

const build = (scanned: ScannedVolume[], seed = 1): { city: City; design: CityDesign } =>
  buildCity(scanned, config, { seed })

const volumeIdOf = (place: { id: string }): string | undefined => place.id.split('|')[0]

test('buildings do not overlap and stay in their districts', () => {
  const { city, design } = build(twoDisks())
  const kinds = new Map(design.land.blocks.map(({ id, kind }) => [id, kind]))
  const outside: string[] = []
  let inSuburbs = 0
  for (const building of city.buildings) {
    const { blockId } = design.lots[building.id]!
    // Buildings that found no place in the city stand around it.
    if (blockId === null || kinds.get(blockId) === 'suburb') {
      inSuburbs += 1
      continue
    }
    const home = city.districts.find((d) => d.level === 0 && volumeIdOf(d) === volumeIdOf(building))
    if (!home || !cornersOf(building.lot).every((p) => contains(home.outline, p))) outside.push(building.id)
  }

  expect(city.buildings.length).toBeGreaterThan(1000)
  expect(overlappingLots(Object.fromEntries(city.buildings.map(({ id, lot }) => [id, lot])))).toEqual([])
  expect(outside).toEqual([])
  expect(inSuburbs).toBeLessThan(city.buildings.length * 0.05)
})

test('the bounds cover the whole city and nothing more', () => {
  const { bounds, districts, buildings } = build(twoDisks()).city
  const points = [...districts.flatMap(({ outline }) => outline), ...buildings.flatMap(({ lot }) => cornersOf(lot))]

  expect(bounds).toEqual({
    minX: Math.min(...points.map(({ x }) => x)),
    maxX: Math.max(...points.map(({ x }) => x)),
    minZ: Math.min(...points.map(({ z }) => z)),
    maxZ: Math.max(...points.map(({ z }) => z))
  })
})

test('no building disappears', () => {
  const scanned = makeDisk('AAAA1111', 'C', 3000)
  const { districts, buildings } = build([scanned]).city

  expect(Math.max(...districts.map((d) => d.level))).toBeGreaterThan(9)
  expect(buildings.length).toBeGreaterThan(2000)
  expect(buildings.reduce((sum, { info }) => sum + info.size, 0)).toBe(scanned.tree.size)
})

test('keeps the city dense', () => {
  // Every level adds streets, so the density is checked on a tree without artificially long chains.
  const styles = new Set<string>()
  for (const seed of [1, 2, 7]) {
    const { site, bounds, buildings } = build([makeDisk('AAAA1111', 'C', 3000, 0)], seed).city
    styles.add(site.style)

    expect(buildings.length).toBeGreaterThan(2000)
    // A port is much wider than deep, so the side of a square with the same area is compared.
    const side = Math.sqrt((bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ))
    expect(side, site.style).toBeLessThanOrEqual(1700)
  }
  expect(styles.size).toBe(3)
})

test('keeps footprints in range', () => {
  const { buildings } = build([makeDisk('AAAA1111', 'C', 3000)]).city
  // Buildings are not square, so the side of a square with the same area is compared.
  const sides = buildings.map(({ lot }) => Math.sqrt(lot.width * lot.depth))

  expect(Math.min(...sides)).toBeGreaterThanOrEqual(3 - 1e-9)
  expect(Math.max(...sides)).toBeLessThanOrEqual(14 + 1e-9)
})

test('districts of the same level do not overlap', () => {
  const { districts } = build(twoDisks()).city
  const pairs = districts.flatMap((a, index) =>
    districts
      .slice(index + 1)
      .filter((b) => a.level === b.level && polygonsOverlap(a.outline, b.outline))
      .map((b) => `${a.id} and ${b.id}`)
  )

  expect(pairs).toEqual([])
})

test('has as many disks as were given', () => {
  const disks = build(twoDisks()).city.districts.filter((d) => d.level === 0)

  expect(disks.map((d) => d.info.name)).toEqual(['Диск C:', 'Диск D:'])
})

test('the river divides the system from the files of the user', () => {
  const { city } = build([makeSystemDisk('AAAA1111', 600), makeDisk('BBBB2222', 'D', 300)])
  const sidesOf = (prefix: string): number[] => [
    ...new Set(city.buildings.filter(({ id }) => id.startsWith(prefix)).map(({ lot }) => riverSide(city.site, lot)))
  ]
  const system = sidesOf('AAAA1111|system|')

  expect(system).toHaveLength(1)
  expect(sidesOf('AAAA1111|user|')).toEqual([-system[0]!])
  expect(sidesOf('BBBB2222|')).toEqual([-system[0]!])
})

test('unused suburbs are not shown', () => {
  const { city, design } = build(twoDisks())
  const used = new Set(Object.values(design.lots).map(({ blockId }) => blockId))
  const expected = design.land.blocks.filter(({ id, kind }) => kind !== 'suburb' || used.has(id))

  expect(expected.length).toBeLessThan(design.land.blocks.length)
  expect(city.blocks).toEqual(expected.map(({ kind, outline }) => ({ kind, outline })))
})

test('a rebuild changes the style', () => {
  const { style } = build(twoDisks(), 5).city.site
  for (const seed of [1, 2, 3, 4, 5]) {
    expect(buildCity([makeDisk('AAAA1111', 'C', 20)], config, { seed, previousStyle: style }).city.site.style).not.toBe(style)
  }
})

test('an empty computer gives an empty city', () => {
  for (const scanned of [[], [makeDisk('AAAA1111', 'C', 0)]]) {
    const { city, design } = build(scanned)
    expect(city).toMatchObject({ districts: [], buildings: [], blocks: [] })
    expect(design.lots).toEqual({})
    // Infinity would not survive saving.
    expect(Object.values(city.bounds).every(Number.isFinite)).toBe(true)
  }
})

test('gives the same city every time', () => {
  expect(JSON.stringify(build(twoDisks()))).toBe(JSON.stringify(build(twoDisks())))
  // About 2 s alone, but over 5 s next to the e2e tests.
}, 30_000)

const MIB = 1024 ** 2
const YEAR = 365 * 86_400_000
const NOW = Date.UTC(2026, 11, 28)
const computer = { known: { cloud: [] }, nowMs: NOW }

interface MadeFolder {
  path: string
  files?: number
  size?: number
  modifiedMs?: number
  hasGit?: boolean
  hasLibrary?: boolean
}

/** A drive with the given folders; those in between are added. */
function driveWith(folders: MadeFolder[], isSystem = false): ScannedVolume {
  const tree = emptyFolder('C:\\', 'C:\\')
  for (const { path, files = 20, size = 1000, modifiedMs = NOW, hasGit = false, hasLibrary = false } of folders) {
    let folder: FolderNode = tree
    for (const name of path.split('\\')) {
      folder = folder.children.find((child) => child.name === name) ?? addFolder(folder, name)
    }
    Object.assign(folder, { ownFileCount: files, ownSize: size, modifiedMs, hasGit, hasLibrary })
  }
  recount(tree)
  return { volume: { id: 'AAAA1111', root: 'C:\\', label: 'C:', kind: 'fixed', isSystem, usedBytes: 0 }, tree }
}

const pathsOf = ({ buildings }: City, special: SpecialId): string[] =>
  buildings.filter((building) => building.special === special).map(({ info }) => info.path)

test('one per city', () => {
  const scanned = driveWith([
    { path: 'Tools\\ESET', size: 100 * MIB },
    { path: 'Tools\\Norton', size: 5000 * MIB },
    { path: 'Tools\\other', size: 90_000 * MIB },
    { path: 'Mozilla', size: 100 * MIB },
    { path: 'Vivaldi', size: 100 * MIB }
  ])
  const second = driveWith([{ path: 'AVG', size: 200 * MIB }, { path: 'x' }])
  second.volume.id = 'BBBB2222'
  const { city } = buildCity([scanned, second], config, { seed: 1 }, computer)

  expect(pathsOf(city, 'fortress')).toEqual(['C:\\Tools\\Norton'])
  // The smaller ones are still there, as ordinary buildings.
  expect(city.buildings.find(({ info }) => info.name === 'ESET')?.special).toBeNull()
  // Other places may repeat.
  expect(pathsOf(city, 'station')).toHaveLength(2)
})

test('the museum is the oldest folder', () => {
  const museumOf = (folders: MadeFolder[], nowMs = NOW, isSystem = false): string[] =>
    pathsOf(buildCity([driveWith(folders, isSystem)], config, { seed: 1 }, { ...computer, nowMs }).city, 'museum')
  const old: MadeFolder = { path: 'old', modifiedMs: NOW - 15 * YEAR }
  const newer: MadeFolder = { path: 'newer', modifiedMs: NOW - 5 * YEAR }

  expect(museumOf([newer, old, { path: 'today' }])).toEqual(['C:\\old'])
  // Wrong dates, few files, and folders that are special already.
  const ignored: MadeFolder[] = [
    { path: 'from1601', modifiedMs: Date.UTC(1601, 0, 1) },
    { path: 'few', modifiedMs: NOW - 20 * YEAR, files: 9 },
    { path: 'shop', modifiedMs: NOW - 20 * YEAR, hasGit: true }
  ]
  expect(museumOf([newer, old, ...ignored])).toEqual(['C:\\old'])
  expect(museumOf([...ignored, { path: 'future', modifiedMs: NOW + YEAR }])).toEqual([])
  // The system bank has no museum.
  expect(museumOf([{ path: 'Program Files\\Editor', modifiedMs: NOW - 20 * YEAR }, newer], NOW, true)).toEqual(['C:\\newer'])
})

test('the museum is a personal folder', () => {
  const museumOf = (folders: MadeFolder[]): string[] =>
    pathsOf(buildCity([driveWith(folders, true)], config, { seed: 1 }, computer).city, 'museum')
  const long = { modifiedMs: NOW - 20 * YEAR }
  const personal: MadeFolder = { path: 'Users\\me\\Letters', modifiedMs: NOW - 5 * YEAR }
  const foreign: Record<string, MadeFolder[]> = {
    'data of a program': [{ path: 'Users\\me\\AppData\\Local\\Editor\\themes', ...long }],
    'a hidden folder': [{ path: 'Users\\me\\.editor\\themes', ...long }],
    'Program Files elsewhere': [{ path: 'Old\\Program Files\\Editor', ...long }],
    'a package': [{ path: 'Old\\node_modules', ...long }],
    'a part of a game': [{ path: 'Steam\\userdata\\maps', ...long }],
    'a program': [{ path: 'Editor', hasLibrary: true, ...long }],
    'a part of a program': [{ path: 'Editor', hasLibrary: true }, { path: 'Editor\\themes', ...long }],
    'a part of a project': [{ path: 'shop', hasGit: true }, { path: 'shop\\themes', ...long }],
    'a small cache': [{ path: 'Work\\cache', ...long }]
  }
  for (const [name, folders] of Object.entries(foreign)) {
    expect(museumOf([...folders, personal]), name).toEqual(['C:\\Users\\me\\Letters'])
    expect(museumOf(folders), name).toEqual([])
  }
})

test('buildings know their files and projects', () => {
  const scanned = driveWith([{ path: 'code\\shop', hasGit: true, files: 3 }, { path: 'notes', files: 8 }])
  const { city } = buildCity([scanned], { ...config, maxBuildings: 0, minBuildingsPerVolume: 0 }, { seed: 1 }, computer)

  expect(city.buildings.find(({ info }) => info.name === 'code')).toMatchObject({ projects: 1, windows: 3 })
  expect(city.buildings.find(({ info }) => info.name === 'notes')).toMatchObject({ projects: 0, windows: 8 })
})

test('fronts look at the street', () => {
  const styles = new Set<string>()
  let total = 0
  let atStreet = 0
  for (const seed of [1, 2, 7]) {
    const { tree, volume } = makeDisk('AAAA1111', 'C', 1500, 0.2)
    // Special places are larger, so there must be some.
    foldersOf(tree).forEach((folder, index) => {
      folder.hasGit = index % 50 === 0
    })
    const { city, design } = buildCity([{ volume, tree }], config, { seed }, computer)
    styles.add(city.site.style)
    const outlines = new Map(design.land.blocks.map(({ id, outline }) => [id, outline]))
    for (const { id, lot, front, special } of city.buildings) {
      // One of the four sides of the lot; the model of a special place needs a long one.
      expect(Math.sin(2 * (front - lot.turn))).toBeCloseTo(0)
      if (special) expect(Math.abs(Math.sin(front - lot.turn))).toBeCloseTo(1)
      const outline = outlines.get(design.lots[id]!.blockId ?? '')
      if (!outline) continue
      let nearest = { distance: Infinity, x: 0, z: 0 }
      outline.forEach((a, index) => {
        const b = outline[(index + 1) % outline.length]!
        const [dx, dz] = [b.x - a.x, b.z - a.z]
        const share = Math.min(1, Math.max(0, ((lot.x - a.x) * dx + (lot.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
        const [x, z] = [a.x + dx * share - lot.x, a.z + dz * share - lot.z]
        if (Math.hypot(x, z) < nearest.distance) nearest = { distance: Math.hypot(x, z), x, z }
      })
      total += 1
      const ahead = (nearest.x * Math.cos(front) + nearest.z * Math.sin(front)) / nearest.distance
      if (ahead > Math.SQRT1_2) atStreet += 1
    }
  }
  expect(styles.size).toBe(3)
  expect(atStreet / total).toBeGreaterThanOrEqual(0.95)
})
