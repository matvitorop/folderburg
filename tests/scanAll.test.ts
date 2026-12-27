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
