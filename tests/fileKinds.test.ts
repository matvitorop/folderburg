import { expect, test } from 'vitest'
import { addKinds, kindOf } from '../src/core/fileKinds'
import type { KindCounts } from '../src/shared/types'

test('finds the kind by the extension', () => {
  expect(['a.jpg', 'a.mkv', 'a.flac', 'a.pdf', 'a.zip'].map(kindOf)).toEqual([
    'photo',
    'video',
    'music',
    'document',
    'archive'
  ])
})

test('case does not matter', () => {
  expect(kindOf('photo.JPG')).toBe('photo')
})

test('only the last extension counts', () => {
  expect(kindOf('archive.tar.gz')).toBe('archive')
  expect(kindOf('photo.jpg.exe')).toBeNull()
})

test('a name without a known extension has no kind', () => {
  for (const name of ['Makefile', '.gitignore', 'a.', '', '.', 'jpg', '.jpg', 'a.constructor']) {
    expect(kindOf(name), name).toBeNull()
  }
})

test('adds counts to a total', () => {
  const total: KindCounts = { photo: 1, music: 2 }
  addKinds(total, { photo: 3, video: 4 })
  expect(total).toEqual({ photo: 4, music: 2, video: 4 })
})
