import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

const workflow = resolve(import.meta.dirname, '../.github/workflows/release.yml')
const changelog = `# Changelog

## [Unreleased]

- Not ready yet.

## [0.1.10] - 2026-12-29

- A later version.

## [0.1.1] - 2026-12-28

### Added

- Кнопка «До центру».

### Fixed

- A small bug.

## [0.1.0] - 2026-12-27

- The first version.
`

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'disk-city-release-'))
  writeFileSync(join(folder, 'package.json'), '{ "version": "0.1.1" }')
  writeFileSync(join(folder, 'CHANGELOG.md'), changelog)
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

/** The script of a named step, exactly as it is written in the workflow. */
function stepScript(name: string): string {
  const step = readFileSync(workflow, 'utf8')
    .replaceAll('\r\n', '\n')
    .split(/^ {6}- /m)
    .find((text) => text.startsWith(`name: ${name}\n`))
  const script = step?.match(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m)?.[1]
  if (!script) throw new Error(`No script in the step "${name}"`)
  return script.replace(/^ {10}/gm, '')
}

function prepare(tag: string) {
  const script = join(folder, 'step.ps1')
  // GitHub Actions starts PowerShell steps with the same first line.
  writeFileSync(script, `$ErrorActionPreference = 'stop'\n${stepScript('Prepare the release notes')}`)
  const result = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    cwd: folder,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_REF_NAME: tag, RUNNER_TEMP: folder }
  })
  return { code: result.status, output: result.stdout + result.stderr }
}
const notes = () => readFileSync(join(folder, 'release-notes.md'), 'utf8').replaceAll('\r\n', '\n')

const expected = '### Added\n\n- Кнопка «До центру».\n\n### Fixed\n\n- A small bug.'

test('takes only the changelog section of the tagged version', () => {
  expect(prepare('v0.1.1')).toMatchObject({ code: 0 })
  expect(notes()).toBe(expected)
}, 30_000)

test('reads a changelog with Windows line endings', () => {
  writeFileSync(join(folder, 'CHANGELOG.md'), changelog.replaceAll('\n', '\r\n'))
  expect(prepare('v0.1.1')).toMatchObject({ code: 0 })
  expect(notes()).toBe(expected)
}, 30_000)

test('fails if the tag differs from the version in package.json', () => {
  const { code, output } = prepare('v0.1.0')
  expect(code).not.toBe(0)
  expect(output).toContain('does not match')
}, 30_000)

test('fails if the changelog has no section for the version', () => {
  writeFileSync(join(folder, 'package.json'), '{ "version": "0.2.0" }')
  const { code, output } = prepare('v0.2.0')
  expect(code).not.toBe(0)
  expect(output).toContain('no section')
}, 30_000)
