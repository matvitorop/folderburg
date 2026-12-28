import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { scanVolume, type ScanFs } from '../src/main/scan/scanVolume'
import type { FolderNode } from '../src/shared/types'

const realFs: ScanFs = {
  readdirSync: (path) => readdirSync(path, { withFileTypes: true }),
  lstatSync: (path) => lstatSync(path)
}

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'disk-city-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function write(relativePath: string, bytes: number): string {
  const path = join(root, relativePath)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, 'x'.repeat(bytes))
  return path
}

function failure(code: string): Error {
  return Object.assign(new Error(code), { code })
}

test('counts size and files recursively', () => {
  write('a.txt', 10)
  write('sub/b.txt', 5)

  const tree = scanVolume(root)

  expect(tree).toMatchObject({ path: root, size: 15, fileCount: 2, ownSize: 10, ownFileCount: 1 })
  expect(tree.children).toHaveLength(1)
  expect(tree.children[0]).toMatchObject({ name: 'sub', path: join(root, 'sub'), size: 5, fileCount: 1 })
})

test('does not follow junctions', () => {
  symlinkSync(root, join(root, 'loop'), 'junction')

  const tree = scanVolume(root)

  expect(tree.children).toEqual([])
  expect(tree.fileCount).toBe(0)
})

test('does not treat the OneDrive folder as a link', () => {
  // Windows marks it as a link in the folder listing, although lstat sees a regular folder.
  write('OneDrive/a.txt', 4)
  const fs: ScanFs = {
    ...realFs,
    readdirSync: (path) =>
      realFs.readdirSync(path).map((entry) =>
        entry.name === 'OneDrive'
          ? Object.assign(entry, { isSymbolicLink: () => true, isDirectory: () => false })
          : entry
      )
  }

  const tree = scanVolume(root, { fs })

  expect(tree.children).toHaveLength(1)
  expect(tree).toMatchObject({ size: 4, fileCount: 1 })
})

test('a folder without access does not stop the scan', () => {
  write('secret/hidden.txt', 100)
  write('open/a.txt', 7)
  const denying = (deniedName: string): ScanFs => ({
    ...realFs,
    readdirSync: (path) => {
      if (basename(path) === deniedName) throw failure('EPERM')
      return realFs.readdirSync(path)
    }
  })

  const tree = scanVolume(root, { fs: denying('secret') })
  const child = (name: string) => tree.children.find((node) => node.name === name)

  expect(tree.denied).toBe(false)
  expect(child('secret')).toMatchObject({ denied: true, size: 0, fileCount: 0, children: [] })
  expect(child('open')).toMatchObject({ denied: false, size: 7, fileCount: 1 })

  expect(scanVolume(root, { fs: denying(basename(root)) })).toMatchObject({ path: root, denied: true, children: [] })
  expect(scanVolume(join(root, 'missing'))).toMatchObject({ denied: true, children: [] })
})

test('skips a file that has disappeared', () => {
  write('gone.txt', 10)
  write('stays.txt', 3)
  const fs: ScanFs = {
    ...realFs,
    lstatSync: (path) => {
      if (basename(path) === 'gone.txt') throw failure('ENOENT')
      return realFs.lstatSync(path)
    }
  }

  expect(scanVolume(root, { fs })).toMatchObject({ size: 3, fileCount: 1, ownFileCount: 1 })
})

test('puts a large file into bigFiles', () => {
  write('movie.bin', 10)

  const tree = scanVolume(root, { towerBytes: 8 })

  expect(tree.bigFiles).toHaveLength(1)
  expect(tree.bigFiles[0]).toMatchObject({ name: 'movie.bin', size: 10 })
  expect(tree).toMatchObject({ size: 10, fileCount: 1, ownSize: 0, ownFileCount: 0 })
})

test('counts files by kind over subfolders', () => {
  write('a.JPG', 1)
  write('notes', 1)
  write('sub/b.png', 1)
  write('sub/deep/c.mp3', 1)
  write('sub/deep/d.mp3', 1)

  const tree = scanVolume(root)

  expect(tree.ownKinds).toEqual({ photo: 1 })
  expect(tree.kinds).toEqual({ photo: 2, music: 2 })
  expect(tree.children[0]).toMatchObject({ ownKinds: { photo: 1 }, kinds: { photo: 1, music: 2 } })
})

test('counts the kind of a large file too', () => {
  write('movie.mkv', 10)

  const tree = scanVolume(root, { towerBytes: 8 })

  expect(tree.bigFiles).toHaveLength(1)
  expect(tree).toMatchObject({ ownKinds: { video: 1 }, kinds: { video: 1 } })
})

test('finds git projects', () => {
  write('code/project/.git/HEAD', 1)
  // In a worktree .git is a file.
  write('code/worktree/.git', 1)
  write('code/plain/.gitignore', 1)
  write('code/plain/src/a.ts', 1)

  const withGit: string[] = []
  const visit = (node: FolderNode): void => {
    if (node.hasGit) withGit.push(node.name)
    node.children.forEach(visit)
  }
  visit(scanVolume(root))

  expect(withGit.sort()).toEqual(['project', 'worktree'])
})

test('finds program libraries by the names of files', () => {
  write('Editor/core.DLL', 1)
  write('Editor/icons/a.png', 1)
  write('notes/dll', 1)
  write('notes/a.dll.txt', 1)
  mkdirSync(join(root, 'folders', 'x.dll'), { recursive: true })

  const withLibrary: string[] = []
  const visit = (node: FolderNode): void => {
    if (node.hasLibrary) withLibrary.push(node.name)
    node.children.forEach(visit)
  }
  visit(scanVolume(root))

  expect(withLibrary).toEqual(['Editor'])
})

test('takes modifiedMs from the newest file', () => {
  const newest = new Date('2021-05-06T07:08:09Z')
  const older = new Date('2019-01-01T00:00:00Z')
  utimesSync(write('old.txt', 1), older, older)
  utimesSync(write('sub/deep/new.txt', 1), newest, newest)
  // The empty folder was just created, but its date does not count as newer than the files: it has no files.
  mkdirSync(join(root, 'empty'))

  const tree = scanVolume(root)

  expect(tree.modifiedMs).toBe(newest.getTime())
  const empty = tree.children.find((node) => node.name === 'empty')
  expect(empty?.modifiedMs).toBe(lstatSync(join(root, 'empty')).mtimeMs)
})

test('changes nothing', () => {
  write('a.txt', 10)
  write('sub/b.txt', 5)
  mkdirSync(join(root, 'empty'))
  const snapshot = () =>
    ['.', ...readdirSync(root, { recursive: true, encoding: 'utf8' })].sort().map((path) => {
      const stats = lstatSync(join(root, path))
      return { path, size: stats.size, mtimeMs: stats.mtimeMs }
    })
  const before = snapshot()

  scanVolume(root)

  expect(before).toHaveLength(5)
  expect(snapshot()).toEqual(before)
})
