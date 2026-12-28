import { expect, test } from 'vitest'
import { scanAll } from '../src/main/scan/scanAll'
import type { FolderNode, ScanProgress, Volume } from '../src/shared/types'

const volumes: Volume[] = [
  { id: 'AAAA1111', root: 'C:\\', label: 'Диск C:', kind: 'fixed', isSystem: false },
  { id: 'BBBB2222', root: 'D:\\', label: 'Диск D:', kind: 'fixed', isSystem: false }
]

function diskWithOneFile(root: string, denied = false): FolderNode {
  return {
    name: root,
    path: root,
    size: 10,
    fileCount: 1,
    ownSize: 10,
    ownFileCount: 1,
    kinds: {},
    ownKinds: {},
    hasGit: false,
    hasLibrary: false,
    bigFiles: [],
    createdMs: 1000,
    modifiedMs: 2000,
    denied,
    children: []
  }
}

test('a disk that disappeared does not stop the others', () => {
  const seen: ScanProgress[] = []
  const throwing = scanAll(volumes, { seed: 1 }, {
    scan: (root, options) => {
      if (root === 'D:\\') throw new Error('ENOENT')
      options?.onProgress?.(1000, 5000)
      return diskWithOneFile(root)
    },
    onProgress: (progress) => seen.push(progress)
  })
  const unreadable = scanAll(volumes, { seed: 1 }, { scan: (root) => diskWithOneFile(root, root === 'D:\\') })

  for (const { city } of [throwing, unreadable]) {
    expect(city.districts.filter((d) => d.level === 0).map((d) => d.info.name)).toEqual(['Диск C:'])
  }
  expect(seen).toEqual([{ volumeLabel: 'Диск C:', folders: 1000, files: 5000 }])
})

test('a saved design is used instead of a new one', () => {
  const scan = (root: string): FolderNode => diskWithOneFile(root)
  const first = scanAll(volumes, { seed: 1 }, { scan })
  const other = scanAll(volumes, { seed: 2 }, { scan })
  expect(other.design).not.toEqual(first.design)

  expect(scanAll(volumes, { design: first.design }, { scan })).toEqual(first)
})

test('the known folders and the time reach the city', () => {
  const scan = (root: string): FolderNode => {
    const child = { ...diskWithOneFile(`${root}Files`), fileCount: 10, ownFileCount: 10, modifiedMs: Date.UTC(2010, 0, 1) }
    return { ...diskWithOneFile(root), size: 20, fileCount: 11, children: [child] }
  }
  const specialsWith = (options: object): (string | null)[] =>
    scanAll(volumes, { seed: 1 }, { scan, ...options })
      .city.buildings.filter(({ kind }) => kind === 'folder')
      .map(({ special }) => special)

  const known = { downloads: 'D:\\Files', cloud: [] }
  // In the year 2000 a folder from 2010 has a wrong date.
  expect(specialsWith({ known, nowMs: Date.UTC(2000, 0, 1) })).toEqual([null, 'port'])
  expect(specialsWith({ known, nowMs: Date.UTC(2026, 0, 1) })).toEqual(['museum', 'port'])
})
