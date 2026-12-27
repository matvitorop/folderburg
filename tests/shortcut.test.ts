import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

const project = resolve(import.meta.dirname, '..')
let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'disk-city-shortcut-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

function powershell(...args: string[]): string {
  return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], {
    encoding: 'utf8',
    env: { ...process.env, SHORTCUT_FOLDER: folder }
  })
}

test('creates a shortcut that starts the app', () => {
  powershell('-File', join(project, 'scripts/create-shortcut.ps1'), '-Folder', folder)

  expect(readdirSync(folder)).toEqual(['Місто з диска.lnk'])
  // Shell.Application reads names in any language; the shortcut is the only file here.
  const read = `
    $file = Get-ChildItem -LiteralPath $env:SHORTCUT_FOLDER
    $item = (New-Object -ComObject Shell.Application).Namespace($env:SHORTCUT_FOLDER).ParseName($file.Name)
    $link = $item.GetLink
    ConvertTo-Json @{ target = $link.Path; arguments = $link.Arguments; folder = $link.WorkingDirectory }`
  const link = JSON.parse(powershell('-Command', read)) as Record<string, string>
  const lower = Object.fromEntries(Object.entries(link).map(([key, value]) => [key, value.toLowerCase()]))
  expect(lower).toEqual({
    target: join(project, 'node_modules/electron/dist/electron.exe').toLowerCase(),
    arguments: `"${project}"`.toLowerCase(),
    folder: project.toLowerCase()
  })
}, 30_000)

test('creates the shortcut even if the system code page lacks the letters of its path', () => {
  // WScript.Shell turns such letters into question marks, as it does with the Ukrainian name on an English Windows.
  const desktop = join(folder, '城市')
  mkdirSync(desktop)
  powershell('-File', join(project, 'scripts/create-shortcut.ps1'), '-Folder', desktop)

  expect(readdirSync(desktop)).toEqual(['Місто з диска.lnk'])
}, 30_000)
