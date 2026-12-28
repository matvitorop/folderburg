import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { scanVolume } from '../src/main/scan/scanVolume'

const used = vi.hoisted(() => new Set<string>())

// Every function of node:fs still works, but leaves its name.
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>()
  const spied = Object.fromEntries(
    Object.entries(original).map(([name, value]) => {
      // Classes such as Stats and Dirent stay as they are.
      if (typeof value !== 'function' || /^[A-Z_]/.test(name)) return [name, value]
      const spy = (...args: unknown[]): unknown => {
        used.add(name)
        return (value as (...args: unknown[]) => unknown)(...args)
      }
      return [name, spy]
    })
  )
  return { ...spied, default: spied }
})

test('the scan opens no file', () => {
  const root = mkdtempSync(join(tmpdir(), 'disk-city-'))
  try {
    mkdirSync(join(root, 'project', '.git'), { recursive: true })
    writeFileSync(join(root, 'project', '.git', 'config'), 'made up')
    writeFileSync(join(root, 'photo.jpg'), 'made up')
    used.clear()

    expect(scanVolume(root).fileCount).toBe(2)

    expect([...used].sort()).toEqual(['lstatSync', 'readdirSync'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
