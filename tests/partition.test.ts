import { expect, test } from 'vitest'
import { addKinds } from '../src/core/fileKinds'
import { partitionVolume } from '../src/core/partition'
import { config } from '../src/shared/config'
import type { Bank, BigFile, FolderNode, KindCounts, ScannedPart, ScannedVolume } from '../src/shared/types'

interface FolderOptions {
  /** Bytes in one file directly in the folder. */
  ownSize?: number
  bigFiles?: BigFile[]
  modifiedMs?: number
  ownKinds?: KindCounts
  hasGit?: boolean
}

/** A made-up folder; children are named relative to it, totals add up as in the scanner. */
function folder(path: string, options: FolderOptions = {}, children: FolderNode[] = []): FolderNode {
  const { ownSize = 0, bigFiles = [], modifiedMs = 2000, ownKinds = {}, hasGit = false } = options
  const kinds = { ...ownKinds }
  for (const child of children) addKinds(kinds, child.kinds)
  const ownFileCount = ownSize > 0 ? 1 : 0
  const sizes = [...bigFiles, ...children].map(({ size }) => size)
  return {
    name: path.split('\\').pop() || path,
    path,
    size: sizes.reduce((sum, size) => sum + size, ownSize),
    fileCount: children.reduce((sum, child) => sum + child.fileCount, ownFileCount + bigFiles.length),
    ownSize,
    ownFileCount,
    kinds,
    ownKinds,
    hasGit,
    hasLibrary: false,
    bigFiles,
    createdMs: 1000,
    modifiedMs,
    denied: false,
    children
  }
}

function drive(tree: FolderNode, isSystem = true): ScannedVolume {
  const volume = { id: 'AAAA1111', root: 'C:\\', label: 'Система (C:)', kind: 'fixed' as const, isSystem, usedBytes: 0 }
  return { volume, tree }
}

function part(parts: ScannedPart[], bank: Bank): ScannedVolume {
  const found = parts.find((item) => item.bank === bank)
  if (!found) throw new Error(`No ${bank} part`)
  return found.scanned
}

const namesOn = (parts: ScannedPart[], bank: Bank): string[] =>
  part(parts, bank).tree.children.map(({ name }) => name)

/** Paths of all folders below the root. */
const pathsIn = (node: FolderNode): string[] =>
  node.children.flatMap((child) => [child.path, ...pathsIn(child)])

const X86 = 'C:\\Program Files (x86)'
const STEAM = `${X86}\\Steam`
const LIBRARY = `${STEAM}\\steamapps`

/** Own and big files in the root, a Steam library, system and user folders. */
function fullDrive(): ScannedVolume {
  const pagefile = { name: 'pagefile.sys', size: 9000, createdMs: 1000, modifiedMs: 2000 }
  return drive(
    folder('C:\\', { ownSize: 5, bigFiles: [pagefile] }, [
      folder('C:\\Windows', { ownSize: 300 }),
      folder(X86, { ownSize: 1 }, [
        folder(`${X86}\\Editor`, { ownSize: 20 }),
        folder(STEAM, { ownSize: 40 }, [
          folder(LIBRARY, { ownSize: 2 }, [
            folder(`${LIBRARY}\\common`, {}, [folder(`${LIBRARY}\\common\\Game`, { ownSize: 700 })])
          ])
        ])
      ]),
      folder('C:\\Users', { ownSize: 100 })
    ])
  )
}

test('keeps a data drive whole', () => {
  const scanned = drive(folder('C:\\', { ownSize: 5 }, [folder('C:\\Windows', { ownSize: 10 })]), false)
  expect(partitionVolume(scanned, config)).toEqual([{ bank: 'user', scanned }])
})

test('splits the system drive', () => {
  const names = ['WINDOWS', 'Program Files', 'program files (x86)', 'ProgramData', 'Users', 'Projects']
  const parts = partitionVolume(drive(folder('C:\\', {}, names.map((name) => folder(`C:\\${name}`)))), config)
  expect(namesOn(parts, 'system')).toEqual(names.slice(0, 4))
  expect(namesOn(parts, 'user')).toEqual(names.slice(4))
})

test('looks for system folders only in the drive root', () => {
  const projects = folder('C:\\Projects', {}, [folder('C:\\Projects\\Windows', { ownSize: 10 })])
  const parts = partitionVolume(drive(folder('C:\\', {}, [projects])), config)
  expect(part(parts, 'user').tree.children).toEqual([projects])
})

test('puts service folders on the system bank', () => {
  const names = ['$Recycle.Bin', 'System Volume Information', 'Recovery', 'PerfLogs', '$WinREAgent']
  const bigFiles = [{ name: 'pagefile.sys', size: 9000, createdMs: 1000, modifiedMs: 2000 }]
  const children = [...names, 'Users'].map((name) => folder(`C:\\${name}`))
  const parts = partitionVolume(drive(folder('C:\\', { ownSize: 5, bigFiles }, children)), config)
  expect(namesOn(parts, 'system')).toEqual(names)
  expect(part(parts, 'system').tree).toMatchObject({ ownSize: 5, ownFileCount: 1, bigFiles })
  expect(part(parts, 'user').tree).toMatchObject({ ownSize: 0, ownFileCount: 0, bigFiles: [] })
})

test('moves the Steam library to the user bank', () => {
  const parts = partitionVolume(fullDrive(), config)
  const library = part(parts, 'user').tree.children.find(({ path }) => path === LIBRARY)
  expect(library).toMatchObject({ size: 702, fileCount: 2 })

  const programs = part(parts, 'system').tree.children.find(({ path }) => path === X86)
  expect(programs).toMatchObject({ size: 1 + 20 + 40, fileCount: 3 })
  const steam = programs?.children.find(({ path }) => path === STEAM)
  expect(steam).toMatchObject({ size: 40, fileCount: 1, children: [] })
})

test('loses nothing', () => {
  const scanned = fullDrive()
  const trees = partitionVolume(scanned, config).map((item) => item.scanned.tree)
  const total = (key: 'size' | 'fileCount'): number => trees.reduce((sum, tree) => sum + tree[key], 0)
  expect(total('size')).toBe(scanned.tree.size)
  expect(total('fileCount')).toBe(scanned.tree.fileCount)
  expect(trees.flatMap(pathsIn).sort()).toEqual(pathsIn(scanned.tree).sort())
})

test('kinds of both parts add up to the original', () => {
  const scanned = drive(
    folder('C:\\', { ownSize: 1, ownKinds: { archive: 1 } }, [
      folder(X86, { ownSize: 1, ownKinds: { document: 1 } }, [
        folder(STEAM, { ownSize: 1, ownKinds: { photo: 1 }, hasGit: true }, [
          folder(LIBRARY, { ownSize: 1, ownKinds: { video: 1, photo: 1 } })
        ])
      ]),
      folder('C:\\Users', { ownSize: 1, ownKinds: { music: 1, document: 1 } })
    ])
  )
  const parts = partitionVolume(scanned, config)
  const system = part(parts, 'system').tree
  const user = part(parts, 'user').tree

  expect(system).toMatchObject({ ownKinds: { archive: 1 }, hasGit: false })
  expect(system.kinds).toEqual({ archive: 1, document: 1, photo: 1 })
  expect(user.ownKinds).toEqual({})
  expect(user.kinds).toEqual({ video: 1, photo: 1, music: 1, document: 1 })
  const total = { ...system.kinds }
  addKinds(total, user.kinds)
  expect(total).toEqual(scanned.tree.kinds)
  // The folder that lost its library is still a git project.
  expect(system.children[0]?.children[0]).toMatchObject({ kinds: { photo: 1 }, hasGit: true })
})

test('does not change the input', () => {
  const scanned = fullDrive()
  const before = structuredClone(scanned)
  expect(partitionVolume(scanned, config)).toHaveLength(2)
  expect(scanned).toEqual(before)
})

test('names the parts', () => {
  const parts = partitionVolume(fullDrive(), config)
  expect(part(parts, 'system').volume).toMatchObject({
    id: 'AAAA1111|system',
    root: 'C:\\',
    label: 'Система (C:): система'
  })
  expect(part(parts, 'user').volume).toMatchObject({
    id: 'AAAA1111|user',
    root: 'C:\\',
    label: 'Система (C:): твої файли'
  })
})

test('does not return an empty part', () => {
  const banksOf = (name: string): Bank[] =>
    partitionVolume(drive(folder('C:\\', {}, [folder(`C:\\${name}`)])), config).map(({ bank }) => bank)
  // An empty folder is still a folder, so its part is not empty.
  expect(banksOf('Windows')).toEqual(['system'])
  expect(banksOf('Users')).toEqual(['user'])
})

test('dates a part by its own newest file', () => {
  const tree = folder('C:\\', { modifiedMs: 9000 }, [
    folder('C:\\Windows', { ownSize: 10, modifiedMs: 9000 }),
    folder('C:\\Users', { ownSize: 10, modifiedMs: 5000 }),
    // Without files the date is the folder's own and does not count.
    folder('C:\\Empty', { modifiedMs: 8000 })
  ])
  const parts = partitionVolume(drive(tree), config)
  expect(part(parts, 'system').tree.modifiedMs).toBe(9000)
  expect(part(parts, 'user').tree.modifiedMs).toBe(5000)
})
