import { expect, test } from 'vitest'
import { allocateQuotas, isAtomic, splitVolume } from '../src/core/split'
import { config } from '../src/shared/config'
import type { BigFile, FolderNode, Plot, ScannedVolume } from '../src/shared/types'

type Building = Extract<Plot, { type: 'building' }>
type MakeFolder = (parentPath: string) => FolderNode

interface FolderOptions {
  ownSize?: number
  ownFileCount?: number
  bigFiles?: BigFile[]
  createdMs?: number
  modifiedMs?: number
  children?: MakeFolder[]
}

const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0)

function makeNode(name: string, path: string, options: FolderOptions): FolderNode {
  const { ownSize = 0, ownFileCount = ownSize > 0 ? 1 : 0, bigFiles = [] } = options
  const children = (options.children ?? []).map((make) => make(path))
  return {
    name,
    path,
    size: ownSize + sum(bigFiles.map((file) => file.size)) + sum(children.map((child) => child.size)),
    fileCount: ownFileCount + bigFiles.length + sum(children.map((child) => child.fileCount)),
    ownSize,
    ownFileCount,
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
    volume: { id: 'AAAA1111', root, label: `Диск ${root.slice(0, 2)}`, kind: 'fixed', isSystem: false },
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
