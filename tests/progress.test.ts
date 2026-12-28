import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { scanAll, shareOf } from '../src/main/scan/scanAll'
import { scanVolume } from '../src/main/scan/scanVolume'
import type { ScanProgress, Volume } from '../src/shared/types'
import { emptyFolder } from './helpers/fakeDisk'

function drive(letter: string, usedBytes: number): Volume {
  return { id: letter, root: `${letter}:\\`, label: `Диск ${letter}:`, kind: 'fixed', isSystem: false, usedBytes }
}

/** What a made-up scan of one drive reports: folders, files and bytes so far. */
type Report = [folders: number, files: number, bytes: number]

/** Runs a made-up scan and returns everything it sent. The clock moves by `stepMs` before every report. */
function progressOf(drives: { volume: Volume; reports: Report[] | null }[], stepMs = 1000): ScanProgress[] {
  const sent: ScanProgress[] = []
  let time = 0
  scanAll(drives.map(({ volume }) => volume), { seed: 1 }, {
    clock: () => time,
    scan: (root, options) => {
      const reports = drives.find(({ volume }) => volume.root === root)?.reports
      if (!reports) throw new Error('ENOENT')
      for (const report of reports) {
        time += stepMs
        options?.onProgress?.(...report)
      }
      return emptyFolder(root, root)
    },
    onProgress: (progress) => sent.push(progress)
  })
  return sent
}

test('half of the bytes is half of the work', () => {
  expect(shareOf(50, 100, 0)).toBe(0.5)
})

test('more bytes than used is not the end yet', () => {
  expect(shareOf(300, 100, 0)).toBe(0.99)
})

test('the share never goes down', () => {
  expect(shareOf(10, 100, 0.4)).toBe(0.4)
  expect(shareOf(0, 0, 0.95)).toBe(0.95)
})

test('without a known size the share grows slowly and stops at 0.9', () => {
  const first = shareOf(0, 0, 0)
  expect(first).toBeGreaterThan(0)
  expect(first).toBeLessThan(0.01)

  let share = 0
  for (let i = 0; i < 100_000; i += 1) {
    const next = shareOf(0, 0, share)
    expect(next).toBeGreaterThanOrEqual(share)
    share = next
  }
  expect(share).toBeGreaterThan(0.8)
  expect(share).toBeLessThanOrEqual(0.9)
})

test('progress is counted over all drives', () => {
  const sent = progressOf([
    { volume: drive('C', 300), reports: [[100, 1000, 150]] },
    // Some folders are closed, so fewer bytes are found than used.
    { volume: drive('D', 100), reports: [[20, 30, 50]] }
  ])
  const labels = (c: string, d: string): object[] => [
    { label: 'Диск C:', state: c },
    { label: 'Диск D:', state: d }
  ]
  expect(sent).toEqual([
    { volumes: labels('scanning', 'waiting'), folders: 0, files: 0, share: 0 },
    { volumes: labels('scanning', 'waiting'), folders: 100, files: 1000, share: 0.375 },
    { volumes: labels('done', 'scanning'), folders: 100, files: 1000, share: 0.75 },
    { volumes: labels('done', 'scanning'), folders: 120, files: 1030, share: 0.875 },
    { volumes: labels('done', 'done'), folders: 120, files: 1030, share: 0.99 }
  ])
})

test('a drive that disappeared does not hold up the progress', () => {
  const last = progressOf([
    { volume: drive('C', 100), reports: null },
    { volume: drive('D', 100), reports: [[1, 1, 50]] }
  ]).at(-2)
  expect(last).toMatchObject({ share: 0.75, volumes: [{ state: 'done' }, { state: 'scanning' }] })
})

test('one drive of unknown size makes the whole size unknown', () => {
  const shares = progressOf([
    { volume: drive('C', 0), reports: [[100, 1, 1000]] },
    { volume: drive('D', 10), reports: [[100, 1, 10]] }
  ]).map(({ share }) => share)
  expect(shares.at(-1)).toBeGreaterThan(0)
  expect(shares.at(-1)).toBeLessThan(0.05)
})

test('progress is sent at most ten times per second', () => {
  const reports = Array.from({ length: 1000 }, (_, i): Report => [i, i, i])
  // The scan takes 10 seconds.
  const sent = progressOf([{ volume: drive('C', 1000), reports }], 10)
  expect(sent.length).toBeGreaterThan(90)
  // The last message says that the drive is done.
  expect(sent.length).toBeLessThanOrEqual(102)
})

test('the scan of a folder reports its totals at the end', () => {
  const root = mkdtempSync(join(tmpdir(), 'disk-city-'))
  try {
    mkdirSync(join(root, 'sub'))
    writeFileSync(join(root, 'a.txt'), 'x'.repeat(10))
    writeFileSync(join(root, 'sub', 'b.txt'), 'x'.repeat(5))
    const reports: number[][] = []
    scanVolume(root, { onProgress: (...report) => reports.push(report) })
    expect(reports).toEqual([[2, 2, 15]])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
