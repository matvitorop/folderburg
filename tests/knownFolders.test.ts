import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { findKnownFolders, knownFoldersIn } from '../src/main/knownFolders'

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'disk-city-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

const paths = {
  desktop: 'X:\\Cloud\\Робочий стіл',
  downloads: 'Y:\\Downloads',
  temp: 'X:\\Temp',
  home: 'X:\\Users\\me'
}

test('takes the paths from the system, wherever the folders are', () => {
  expect(findKnownFolders((name) => paths[name], {})).toEqual({ ...paths, cloud: [] })
})

test('skips a path that fails', () => {
  const known = findKnownFolders((name) => {
    if (name === 'downloads') throw new Error("Failed to get 'downloads' path")
    return paths[name]
  }, {})
  expect(known).toEqual({ desktop: paths.desktop, temp: paths.temp, home: paths.home, cloud: [] })
})

test('finds personal and work cloud folders, each once', () => {
  const env = {
    OneDrive: 'X:\\OneDrive',
    OneDriveConsumer: 'X:\\OneDrive',
    OneDriveCommercial: 'X:\\OneDrive - Made Up',
    Path: 'X:\\Tools'
  }
  expect(findKnownFolders((name) => paths[name], env).cloud).toEqual(['X:\\OneDrive', 'X:\\OneDrive - Made Up'])
  expect(findKnownFolders((name) => paths[name], { OneDrive: '' }).cloud).toEqual([])
})

test('a made-up disk has its own known folders if they exist', () => {
  expect(knownFoldersIn(root)).toEqual({ cloud: [] })

  mkdirSync(join(root, 'Desktop'))
  writeFileSync(join(root, 'Downloads'), 'a file, not a folder')
  expect(knownFoldersIn(root)).toEqual({ desktop: join(root, 'Desktop'), cloud: [] })

  rmSync(join(root, 'Downloads'))
  mkdirSync(join(root, 'Downloads'))
  expect(knownFoldersIn(root)).toEqual({
    desktop: join(root, 'Desktop'),
    downloads: join(root, 'Downloads'),
    cloud: []
  })
})
