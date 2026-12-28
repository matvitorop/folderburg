import { expect, test } from 'vitest'
import { addKinds } from '../src/core/fileKinds'
import { allocateQuotas, isAtomic, splitVolume } from '../src/core/split'
import { config } from '../src/shared/config'
import type { BigFile, CityDesign, FolderNode, KindCounts, KnownFolders, Lot, Plot, ScannedVolume } from '../src/shared/types'

type Building = Extract<Plot, { type: 'building' }>
type MakeFolder = (parentPath: string) => FolderNode

interface FolderOptions {
  ownSize?: number
  ownFileCount?: number
  bigFiles?: BigFile[]
  createdMs?: number
  modifiedMs?: number
  ownKinds?: KindCounts
  hasGit?: boolean
  hasLibrary?: boolean
  children?: MakeFolder[]
}

const MIB = 1024 ** 2

const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0)

function makeNode(name: string, path: string, options: FolderOptions): FolderNode {
  const { ownSize = 0, ownFileCount = ownSize > 0 ? 1 : 0, bigFiles = [] } = options
  const children = (options.children ?? []).map((make) => make(path))
  const { ownKinds = {}, hasGit = false, hasLibrary = false } = options
  const kinds = { ...ownKinds }
  for (const child of children) addKinds(kinds, child.kinds)
  return {
    name,
    path,
    size: ownSize + sum(bigFiles.map((file) => file.size)) + sum(children.map((child) => child.size)),
    fileCount: ownFileCount + bigFiles.length + sum(children.map((child) => child.fileCount)),
    ownSize,
    ownFileCount,
    kinds,
    ownKinds,
    hasGit,
    hasLibrary,
    bigFiles,
    createdMs: options.createdMs ?? 1000,
    modifiedMs: options.modifiedMs ?? 2000,
    denied: false,
    children
  }
}

/** A made-up folder: the parent supplies the path, totals add up as in the scanner. */
function folder(name: string, options: FolderOptions = {}): MakeFolder {
  return (parentPath) => makeNode(name, parentPath.endsWith('\\') ? parentPath + name : `${parentPath}\\${name}`, options)
}

function disk(options: FolderOptions, root = 'C:\\'): ScannedVolume {
  return {
    volume: { id: 'AAAA1111', root, label: `Диск ${root.slice(0, 2)}`, kind: 'fixed', isSystem: false, usedBytes: 0 },
    tree: makeNode(root, root, options)
  }
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index)
}

/** All plots, including nested ones. */
function flatten(plot: Plot): Plot[] {
  return plot.type === 'district' ? [plot, ...plot.children.flatMap(flatten)] : [plot]
}

function buildingsOf(plot: Plot): Building[] {
  return flatten(plot).filter((item) => item.type === 'building')
}

function typeAt(plot: Plot, path: string): Plot['type'] | undefined {
  return flatten(plot).find((item) => item.id === `AAAA1111|${path}`)?.type
}

const twoChildren = (size: number): MakeFolder[] => [
  folder('a', { ownSize: size / 2 }),
  folder('b', { ownSize: size / 2 })
]

/** 50 x 100 = 5000 folders of different sizes. */
const wideDisk = (options: FolderOptions = {}): ScannedVolume =>
  disk({
    ...options,
    children: range(50).map((i) =>
      folder(`group${i}`, {
        ownSize: i + 1,
        children: range(100).map((j) => folder(`item${j}`, { ownSize: 1 + ((i * 31 + j * 17) % 97), children: twoChildren(10) }))
      })
    )
  })

test('allocates quotas', () => {
  expect(allocateQuotas([900, 100], 3000, 150)).toEqual([2580, 420])
  expect(allocateQuotas([5], 3000, 150)).toEqual([3000])
  expect(allocateQuotas([0, 0], 3000, 150)).toEqual([150, 150])
})

test('splits the largest folder first', () => {
  const scanned = disk({
    children: [folder('small', { children: twoChildren(10) }), folder('big', { children: twoChildren(100) })]
  })

  const city = splitVolume(scanned, 3, config)

  expect(city).toMatchObject({ type: 'district', id: 'AAAA1111|C:\\', info: { name: 'Диск C:', path: 'C:\\' } })
  expect(typeAt(city, 'C:\\big')).toBe('district')
  expect(typeAt(city, 'C:\\small')).toBe('building')
  expect(buildingsOf(city)).toHaveLength(3)
})

test('stops at the quota', () => {
  const count = buildingsOf(splitVolume(wideDisk(), 200, config)).length

  expect(count).toBeGreaterThanOrEqual(200)
  expect(count).toBeLessThanOrEqual(262)
})

test('does not split technical folders', () => {
  const inside = { children: twoChildren(10) }
  const children = [
    folder('project', { children: [folder('node_modules', inside), folder('.git', inside)] }),
    folder('Windows', inside),
    folder('Users', { children: [folder('Windows', inside)] }),
    folder('Steam', { children: [folder('SteamApps', { children: [folder('common', { children: [folder('Game', inside)] })] })] })
  ]

  const city = splitVolume(disk({ children }), 3000, config)

  for (const path of ['project\\node_modules', 'project\\.git', 'Windows', 'Steam\\SteamApps\\common\\Game']) {
    expect(typeAt(city, `C:\\${path}`), path).toBe('building')
  }
  expect(typeAt(city, 'C:\\Users\\Windows')).toBe('district')
  expect(typeAt(splitVolume(disk({ children }, 'D:\\'), 3000, config), 'D:\\Windows')).toBe('building')
  expect(isAtomic(folder('WINDOWS')('C:\\'), 'C:\\')).toBe(true)
})

test('turns loose files into one building', () => {
  const docs = folder('docs', {
    ownSize: 70,
    ownFileCount: 7,
    createdMs: 11,
    modifiedMs: 22,
    children: [folder('sub', { ownSize: 5 })]
  })

  const loose = buildingsOf(splitVolume(disk({ children: [docs] }), 100, config)).filter((b) => b.kind === 'loose')

  expect(loose).toHaveLength(1)
  expect(loose[0]).toMatchObject({
    id: 'AAAA1111|C:\\docs|loose',
    info: { name: 'Файли в «docs»', path: 'C:\\docs', size: 70, fileCount: 7, createdMs: 11, modifiedMs: 22 }
  })
})

test('turns a big file into a tower', () => {
  const movie: BigFile = { name: 'movie.bin', size: 900, createdMs: 5, modifiedMs: 6 }

  const buildings = buildingsOf(splitVolume(disk({ children: [folder('video', { bigFiles: [movie] })] }), 100, config))

  expect(buildings).toHaveLength(1)
  expect(buildings[0]).toMatchObject({
    kind: 'tower',
    id: 'AAAA1111|C:\\video\\movie.bin',
    info: { name: 'movie.bin', path: 'C:\\video\\movie.bin', size: 900, fileCount: 1, createdMs: 5, modifiedMs: 6 }
  })
})

test('merges surplus subfolders', () => {
  // Sizes 1..100: the 41 smallest are 1..41.
  const children = range(100).map((i) =>
    folder(`f${i + 1}`, { ownSize: i + 1, createdMs: 500 + i, modifiedMs: 900 + i })
  )

  const buildings = buildingsOf(splitVolume(disk({ children }), 100, config))
  const merged = buildings.filter((b) => b.kind === 'merged')
  const separate = buildings.filter((b) => b.kind === 'folder')

  expect(separate.map((b) => b.info.size)).toEqual(range(59).map((i) => 100 - i))
  expect(merged).toHaveLength(1)
  expect(merged[0]).toMatchObject({
    id: 'AAAA1111|C:\\|merged',
    info: { name: 'Ще папок: 41', path: 'C:\\', size: (41 * 42) / 2, fileCount: 41, createdMs: 500, modifiedMs: 940 }
  })
})

test('keeps a folder with thousands of empty subfolders as one building', () => {
  const empty = folder('empty', { children: range(5000).map((i) => folder(`e${i}`)) })

  const buildings = buildingsOf(splitVolume(disk({ children: [empty] }), 3000, config))

  expect(buildings.map((b) => b.info.path)).toEqual(['C:\\empty'])
})

test('preserves sizes', () => {
  const scanned = wideDisk({
    ownSize: 3,
    bigFiles: [{ name: 'image.iso', size: 5000, createdMs: 1, modifiedMs: 1 }]
  })

  const buildings = buildingsOf(splitVolume(scanned, 500, config))

  expect(sum(buildings.map((b) => b.info.size))).toBe(scanned.tree.size)
})

test('gives the same result every time', () => {
  const first = JSON.stringify(splitVolume(wideDisk(), 300, config))

  expect(JSON.stringify(splitVolume(wideDisk(), 300, config))).toBe(first)
})

/** A saved design with the given districts and buildings of the made-up disk. */
function designWith(districts: string[], buildings: string[]): CityDesign {
  const idOf = (path: string): string => `AAAA1111|${path}`
  const lot: Lot = { x: 0, z: 0, width: 3, depth: 3, turn: 0, blockId: null }
  return {
    version: 1,
    land: {
      site: { seed: 1, style: 'old', river: [], riverHalfWidth: 15, center: { x: 0, z: 0 }, plazaRadius: 15 },
      districts: districts.map((path) => ({ id: idOf(path), parentId: null, level: 1, outline: [] })),
      blocks: [],
      seats: {}
    },
    lots: Object.fromEntries(buildings.map((path) => [idOf(path), lot]))
  }
}

test('a saved district stays a district while it has content', () => {
  const saved = designWith(['C:\\', 'C:\\docs'], ['C:\\docs\\a', 'C:\\big'])
  const big = folder('big', { children: twoChildren(1000) })

  const full = splitVolume(disk({ children: [folder('docs', { children: twoChildren(2) }), big] }), 1, config, saved)
  expect(typeAt(full, 'C:\\docs')).toBe('district')

  const empty = splitVolume(disk({ children: [folder('docs'), big] }), 1, config, saved)
  expect(typeAt(empty, 'C:\\docs')).toBe('building')
})

test('a saved building stays a building, however big it grows', () => {
  const saved = designWith(['C:\\'], ['C:\\docs'])
  const city = splitVolume(disk({ children: [folder('docs', { children: twoChildren(1e12) })] }), 3000, config, saved)

  expect(typeAt(city, 'C:\\docs')).toBe('building')
})

test('a district that got no land is remembered by its buildings', () => {
  const saved = designWith(['C:\\'], ['C:\\a\\b\\c', 'C:\\d|loose'])
  const children = [
    folder('a', { children: [folder('b', { children: [folder('c', { ownSize: 5 })] })] }),
    folder('d', { ownSize: 5, children: twoChildren(10) })
  ]
  const city = splitVolume(disk({ children }), 1, config, saved)

  expect(typeAt(city, 'C:\\a\\b')).toBe('district')
  expect(typeAt(city, 'C:\\a\\b\\c')).toBe('building')
  expect(typeAt(city, 'C:\\d')).toBe('district')
})

test('a new folder is one building until a rebuild', () => {
  const saved = designWith(['C:\\'], ['C:\\docs'])
  const children = [folder('docs', { ownSize: 1 }), folder('new', { children: twoChildren(1e12) })]

  expect(typeAt(splitVolume(disk({ children }), 3000, config, saved), 'C:\\new')).toBe('building')
  expect(typeAt(splitVolume(disk({ children }), 3000, config), 'C:\\new')).toBe('district')
})

test('saved folders stay separate when there are too many', () => {
  // The saved ones are the smallest, so without the design they would be merged.
  const saved = designWith(['C:\\', 'C:\\f1'], ['C:\\f2', 'C:\\f3'])
  const children = range(70).map((i) =>
    i === 0 ? folder('f1', { children: twoChildren(2) }) : folder(`f${i + 1}`, { ownSize: i + 1 })
  )
  const buildings = buildingsOf(splitVolume(disk({ children }), 3000, config, saved))

  expect(buildings.filter((b) => b.kind === 'folder').map((b) => b.info.path).sort()).toEqual([
    'C:\\f1\\a',
    'C:\\f1\\b',
    'C:\\f2',
    'C:\\f3'
  ])
  expect(buildings.filter((b) => b.kind === 'merged').map((b) => b.info.fileCount)).toEqual([67])
})

const known: KnownFolders = { downloads: 'C:\\Downloads', cloud: [] }

const byPath = (plot: Plot, path: string): Building => {
  const found = buildingsOf(plot).find(({ id }) => id === `AAAA1111|${path}`)
  if (!found) throw new Error(`No building ${path}`)
  return found
}

test('a divided special folder has a landmark', () => {
  const downloads = folder('Downloads', {
    ownSize: 3,
    ownFileCount: 2,
    createdMs: 11,
    children: range(5).map((i) => folder(`f${i}`, { ownSize: 10 }))
  })
  const scanned = disk({ children: [downloads, folder('Notes', { children: twoChildren(10) })] })
  const city = splitVolume(scanned, 100, config, null, known)

  const landmarks = buildingsOf(city).filter(({ kind }) => kind === 'landmark')
  expect(landmarks).toHaveLength(1)
  expect(landmarks[0]).toMatchObject({
    id: 'AAAA1111|C:\\Downloads|landmark',
    special: 'port',
    windows: 7,
    projects: 0,
    info: { name: 'Downloads', path: 'C:\\Downloads', size: 53, fileCount: 7, createdMs: 11 }
  })
  const district = flatten(city).find(({ id }) => id === 'AAAA1111|C:\\Downloads')
  expect(district?.type === 'district' && district.children).toContain(landmarks[0])
  const others = buildingsOf(city).filter(({ kind }) => kind !== 'landmark')
  expect(sum(others.map(({ info }) => info.size))).toBe(scanned.tree.size)
})

test('an undivided special folder is a special building', () => {
  const children = [folder('Downloads', { ownSize: 5, ownFileCount: 4 }), folder('Notes', { ownSize: 5 })]
  const city = splitVolume(disk({ children }), 100, config, null, known)

  expect(byPath(city, 'C:\\Downloads')).toMatchObject({ kind: 'folder', special: 'port', windows: 4, projects: 0 })
  expect(byPath(city, 'C:\\Notes')).toMatchObject({ special: null, windows: 1, projects: 0 })
})

test('a drive has no landmark', () => {
  const photos = { ownSize: 100, ownFileCount: 100, ownKinds: { photo: 100 } }
  const city = splitVolume(disk({ children: [folder('a', photos), folder('b', photos)] }), 100, config)

  expect(buildingsOf(city).map(({ kind }) => kind)).toEqual(['folder', 'folder'])
})

test('some special places are never divided', () => {
  const inside = { children: twoChildren(10) }
  const names = ['Telegram Desktop', 'Mozilla', 'ESET', 'dotnet', 'cache', 'node_modules']
  const city = splitVolume(disk({ children: names.map((name) => folder(name, inside)) }), 3000, config)
  for (const name of names) expect(typeAt(city, `C:\\${name}`), name).toBe('building')

  const others = ['Epic Games', 'Dropbox']
  const divided = splitVolume(disk({ children: others.map((name) => folder(name, inside)) }), 3000, config)
  for (const name of others) expect(typeAt(divided, `C:\\${name}`), name).toBe('district')
})

test('a cache that is too small to be special is still one house', () => {
  const pictures = album('icons', 5)
  const children = ['cache', 'Mozilla'].map((name) => folder(name, { ownSize: 5, children: [pictures] }))
  const city = splitVolume(disk({ children }), 3000, config)
  for (const name of ['cache', 'Mozilla']) {
    expect(typeAt(city, `C:\\${name}`), name).toBe('building')
    expect(byPath(city, `C:\\${name}`).special, name).toBeNull()
  }
})

test('a home folder with a heavy tool folder is divided', () => {
  const files = (kind: 'photo' | 'document', size: number): FolderOptions => ({
    ownSize: size,
    ownFileCount: 50,
    ownKinds: { [kind]: 50 }
  })
  const home = folder('me', {
    children: [
      folder('.gradle', { ownSize: 800 * MIB, ownFileCount: 500 }),
      folder('Pictures', files('photo', 120 * MIB)),
      folder('Documents', files('document', 80 * MIB))
    ]
  })
  const users = disk({ children: [folder('Users', { children: [home] })] })
  const atHome: KnownFolders = { home: 'C:\\Users\\me', cloud: [] }
  const city = splitVolume(users, 100, config, null, atHome)

  expect(typeAt(city, 'C:\\Users\\me')).toBe('district')
  expect(byPath(city, 'C:\\Users\\me\\.gradle').special).toBe('factory')
  expect(byPath(city, 'C:\\Users\\me\\Pictures').special).toBe('garden')
  expect(byPath(city, 'C:\\Users\\me\\Documents').special).toBe('library')
  expect(buildingsOf(city)).toHaveLength(3)
})

test('a folder that is special because of its largest child is an ordinary district when divided', () => {
  const google = folder('Google', { children: [folder('Chrome', { ownSize: 90 * MIB }), folder('Update', { ownSize: 10 * MIB })] })
  const scanned = disk({ children: [google] })

  expect(byPath(splitVolume(scanned, 0, config), 'C:\\Google').special).toBe('station')

  const divided = splitVolume(scanned, 100, config)
  expect(typeAt(divided, 'C:\\Google')).toBe('district')
  expect(buildingsOf(divided).map(({ kind, info, special }) => [kind, info.name, special])).toEqual([
    ['folder', 'Chrome', 'station'],
    ['folder', 'Update', null]
  ])
  // Also in a city that was saved with this district.
  const saved = splitVolume(scanned, 0, config, designWith(['C:\\', 'C:\\Google'], []))
  expect(buildingsOf(saved).map(({ kind }) => kind)).toEqual(['folder', 'folder'])
})

test('loose files can be a special place', () => {
  const movie: BigFile = { name: 'movie.mkv', size: 900, createdMs: 5, modifiedMs: 6 }
  const looseIn = (options: FolderOptions): Building => {
    const code = folder('code', { ownSize: 5, ownFileCount: 500 })
    const city = splitVolume(disk({ children: [folder('mix', { ...options, children: [code] })] }), 100, config)
    return byPath(city, 'C:\\mix|loose')
  }
  expect(looseIn({ ownSize: 9, ownFileCount: 40, ownKinds: { photo: 40 } })).toMatchObject({ special: 'garden', windows: 40 })
  // Big files have towers of their own and are not among the loose ones.
  const videos = { ownSize: 9, ownFileCount: 4, bigFiles: [movie], ownKinds: { video: 5 } }
  expect(looseIn(videos).special).toBeNull()
})

test('a folder and its loose files are not the same place twice', () => {
  const photos = { ownSize: 9, ownFileCount: 40, ownKinds: { photo: 40 } }
  const city = splitVolume(disk({ children: [folder('album', { ...photos, children: [folder('2019', photos)] })] }), 100, config)

  expect(byPath(city, 'C:\\album|landmark').special).toBe('garden')
  expect(byPath(city, 'C:\\album|loose').special).toBeNull()
})

test('pictures inside programs and projects are not gardens', () => {
  const photos = { ownSize: 9, ownFileCount: 40, ownKinds: { photo: 40 } }
  const withIcons = (name: string, options: FolderOptions): MakeFolder =>
    // Many other files, so that the folder itself is not about pictures.
    folder(name, { ownSize: 5, ownFileCount: 500, ...options, children: [folder('res', { ...photos, children: [folder('icons', photos)] })] })
  const children = [
    withIcons('Editor', { hasLibrary: true }),
    withIcons('shop', { hasGit: true }),
    withIcons('Downloads', { hasLibrary: true })
  ]
  const city = splitVolume(disk({ children }), 100, config, null, known)
  const gardens = buildingsOf(city).filter(({ special }) => special === 'garden')
  expect(gardens.map(({ info }) => info.path).filter((path) => !path.startsWith('C:\\Downloads'))).toEqual([])
  expect(gardens.length).toBeGreaterThan(0)
  expect(typeAt(city, 'C:\\Editor\\res')).toBe('district')
  expect(typeAt(city, 'C:\\shop\\res')).toBe('district')

  // Loose pictures next to a library too.
  const loose = folder('Viewer', { ...photos, hasLibrary: true, children: [folder('code', { ownSize: 5, ownFileCount: 500 })] })
  expect(byPath(splitVolume(disk({ children: [loose] }), 100, config), 'C:\\Viewer|loose').special).toBeNull()
})

const album = (name: string, size: number, children: MakeFolder[] = []): MakeFolder =>
  folder(name, { ownSize: size, ownFileCount: 40, ownKinds: { photo: 40 }, children })

const countOf = (buildings: Building[], special: Building['special'], kind: Building['kind']): number =>
  buildings.filter((building) => building.special === special && building.kind === kind).length

test('not more than two gardens in one folder', () => {
  const photos = folder('Photos', { children: range(40).map((i) => album(`a${i}`, 100 + i)) })
  const buildings = buildingsOf(splitVolume(disk({ children: [photos] }), 41, config))

  expect(countOf(buildings, 'garden', 'landmark')).toBe(1)
  expect(buildings.filter(({ kind, special }) => kind === 'folder' && special === 'garden').map(({ info }) => info.name)).toEqual([
    'a39',
    'a38'
  ])
  expect(countOf(buildings, null, 'folder')).toBe(38)
  expect(buildings).toHaveLength(41)
})

test('every kind has two places of its own, and every folder too', () => {
  const songs = (name: string): MakeFolder => folder(name, { ownSize: 5, ownFileCount: 40, ownKinds: { music: 40 } })
  const mixed = (name: string): MakeFolder =>
    folder(name, { ownSize: 1, ownFileCount: 900, children: [...range(3).map((i) => album(`a${i}`, 9)), ...range(3).map((i) => songs(`s${i}`))] })
  const buildings = buildingsOf(splitVolume(disk({ children: [mixed('one'), mixed('two')] }), 100, config))
  expect(countOf(buildings, 'garden', 'folder')).toBe(4)
  expect(countOf(buildings, 'concertHall', 'folder')).toBe(4)
})

test('a garden inside a garden has no landmark', () => {
  const inner = (name: string): MakeFolder => album(name, 50, [album(`${name} raw`, 20)])
  const photos = album('Photos', 10, [inner('a'), inner('b'), inner('c')])
  const city = splitVolume(disk({ children: [photos] }), 100, config)

  for (const name of ['a', 'b', 'c']) {
    expect(typeAt(city, `C:\\Photos\\${name}`)).toBe('district')
    // The landmark of the whole album already says it.
    expect(byPath(city, `C:\\Photos\\${name}|loose`).special, name).toBeNull()
  }
  expect(buildingsOf(city).filter(({ kind }) => kind === 'landmark').map(({ info }) => info.name)).toEqual(['Photos'])
  // A library of songs is not a garden, so it says something new.
  const songs = folder('songs', {
    ownSize: 30,
    ownFileCount: 30,
    ownKinds: { music: 30 },
    children: [folder('more', { ownSize: 5, ownFileCount: 9, ownKinds: { music: 9 } })]
  })
  const both = buildingsOf(splitVolume(disk({ children: [album('Photos', 10, [inner('a'), songs])] }), 100, config))
  expect(both.filter(({ kind }) => kind === 'landmark').map(({ special }) => special).sort()).toEqual(['concertHall', 'garden'])
})

test('a divided third garden is an ordinary district', () => {
  const albums = range(3).map((i) => album(`a${i}`, 100 - i, [folder('notes', { ownSize: 1 })]))
  const scanned = disk({ children: albums })
  const saved = designWith(['C:\\', 'C:\\a0', 'C:\\a1', 'C:\\a2'], [])
  for (const city of [splitVolume(scanned, 100, config), splitVolume(scanned, 0, config, saved)]) {
    const buildings = buildingsOf(city)
    expect(buildings.filter(({ special }) => special === 'garden').map(({ id }) => id)).toEqual([
      'AAAA1111|C:\\a0|landmark',
      'AAAA1111|C:\\a1|landmark'
    ])
    expect(typeAt(city, 'C:\\a2')).toBe('district')
  }
})

test('games and projects are not limited', () => {
  const games = range(40).map((i) => folder(`game${i}`, { ownSize: 100 + i }))
  const library = folder('steamapps', { children: [folder('common', { children: games })] })
  const buildings = buildingsOf(splitVolume(disk({ children: [library] }), 100, config))
  expect(countOf(buildings, 'funPark', 'folder')).toBe(40)

  const projects = range(5).map((i) =>
    folder(`p${i}`, { ownSize: 9, hasGit: true, children: [folder('part', { ownSize: 5, hasGit: true, children: twoChildren(4) })] })
  )
  const workshops = buildingsOf(splitVolume(disk({ children: projects }), 100, config))
  expect(countOf(workshops, 'workshop', 'landmark')).toBe(10)
})

test('projects do not hide', () => {
  const others = range(200).map((i) => folder(`f${i}`, { ownSize: 1000 + i }))
  const small = folder('tiny', { ownSize: 1, hasGit: true })
  const city = splitVolume(disk({ children: [...others, small] }), 300, config)
  expect(byPath(city, 'C:\\tiny')).toMatchObject({ kind: 'folder', special: 'workshop', projects: 0 })
  // The largest of the others stay separate too.
  expect(byPath(city, 'C:\\f199').kind).toBe('folder')
  expect(byPath(city, 'C:\\|merged').projects).toBe(0)
})

test('of many projects in one folder the newest have their own buildings', () => {
  const projects = range(100).map((i) => folder(`p${i}`, { ownSize: 1000 - i, modifiedMs: 5000 + i, hasGit: true }))
  const buildings = buildingsOf(splitVolume(disk({ children: projects }), 300, config))

  const separate = buildings.filter(({ kind }) => kind === 'folder').map(({ info }) => info.name)
  expect(separate.sort()).toEqual(range(60).map((i) => `p${i + 40}`).sort())
  expect(buildings.filter(({ kind }) => kind === 'merged').map(({ projects: count }) => count)).toEqual([40])
})

test('a building counts the projects inside', () => {
  const project = (name: string): MakeFolder =>
    folder(name, { ownSize: 1, hasGit: true, children: [folder('part', { ownSize: 1, hasGit: true })] })
  const code = folder('code', { children: [project('a'), folder('old', { children: [project('b'), project('c')] })] })
  const city = splitVolume(disk({ children: [code, project('d')] }), 0, config)

  // A project inside a project is a part of it.
  expect(byPath(city, 'C:\\code')).toMatchObject({ special: null, projects: 3 })
  expect(byPath(city, 'C:\\d')).toMatchObject({ special: 'workshop', projects: 0 })
})

test('folders with projects inside are divided first, but only 40 of them', () => {
  const code = range(50).map((i) =>
    folder(`code${i}`, { children: [folder('app', { ownSize: 1, hasGit: true }), folder('notes', { ownSize: 1 })] })
  )
  const big = folder('big', { children: twoChildren(1e9) })
  const districtsAt = (quota: number): string[] =>
    flatten(splitVolume(disk({ children: [big, ...code] }), quota, config))
      .filter(({ type }) => type === 'district')
      .map(({ info }) => info.name)

  // Each division adds one building.
  expect(districtsAt(61)).not.toContain('big')
  const all = districtsAt(92)
  expect(all).toContain('big')
  expect(all.filter((name) => name.startsWith('code'))).toHaveLength(40)
})
