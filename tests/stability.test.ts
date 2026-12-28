import { expect, test, vi } from 'vitest'
import { buildCity } from '../src/core/buildCity'
import { createRandom } from '../src/core/random'
import { config, type Config } from '../src/shared/config'
import type { CityDesign, KnownFolders, ScannedVolume, SpecialId } from '../src/shared/types'
import { addFolder, foldersOf, makeDisk, makeSystemDisk, recount } from './helpers/fakeDisk'
import { overlappingLots, wetLots } from './helpers/lotChecks'

// Next to the e2e tests or on CI some of these take over 5 seconds.
vi.setConfig({ testTimeout: 60_000 })

/** The design as the next start reads it from the file. */
const reloaded = (design: CityDesign): CityDesign => JSON.parse(JSON.stringify(design)) as CityDesign

const threeDisks = (): ScannedVolume[] => [
  makeSystemDisk('AAAA1111', 1200),
  makeDisk('BBBB2222', 'D', 1000),
  makeDisk('CCCC3333', 'E', 100)
]

const totalSize = (scanned: ScannedVolume[]): number => scanned.reduce((sum, { tree }) => sum + tree.size, 0)

test('nothing moves', () => {
  for (const seed of [1, 2, 3]) {
    const scanned = threeDisks()
    const random = createRandom(seed)
    const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)]!
    let { city, design } = buildCity(scanned, config, { seed })

    for (let round = 0; round < 30; round += 1) {
      const trees = scanned.map(({ tree }) => tree)
      for (let i = 0; i < 20; i += 1) {
        const folder = addFolder(pick(foldersOf(pick(trees))), `new${round}-${i}`)
        folder.ownFileCount = 1
        folder.ownSize = Math.floor(2 ** (random() * 32))
      }
      for (let i = 0; i < 10; i += 1) {
        const parent = pick(foldersOf(pick(trees)).filter(({ children }) => children.length > 0))
        // The top folders of the system drive stay, otherwise half of the city disappears at once.
        const leaves = parent.children.filter(({ children }) => children.length < 5)
        if (leaves.length > 0) parent.children.splice(parent.children.indexOf(pick(leaves)), 1)
      }
      for (let i = 0; i < 100; i += 1) {
        const folder = pick(foldersOf(pick(trees)))
        folder.ownSize = Math.floor(2 ** (random() * 34))
        // Bytes always belong to some file.
        folder.ownFileCount = Math.max(1, folder.ownFileCount)
      }
      trees.forEach(recount)

      const before = design
      ;({ city, design } = buildCity(scanned, config, { design: reloaded(before) }))
      expect(design.land).toEqual(before.land)
      const both = Object.keys(design.lots).filter((id) => before.lots[id])
      expect(both.length).toBeGreaterThan(500)
      for (const id of both) expect(design.lots[id], id).toEqual(before.lots[id])
    }

    expect(city.buildings.reduce((sum, { info }) => sum + info.size, 0)).toBe(totalSize(scanned))
    expect(Object.keys(design.lots).sort()).toEqual(city.buildings.map(({ id }) => id).sort())
    expect(overlappingLots(design.lots)).toEqual([])
    expect(wetLots(design.lots, city.site)).toEqual([])
  }
})

test('the same folders give the same city from a saved design', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const first = buildCity(threeDisks(), config, { seed })
    expect(buildCity(threeDisks(), config, { design: reloaded(first.design) })).toEqual(first)
  }
})

test('a flood of folders', () => {
  // Without the limit all new folders are merged into one building.
  const roomy: Config = { ...config, maxChildren: 1000 }
  const scanned = [makeDisk('AAAA1111', 'C', 400), makeDisk('BBBB2222', 'D', 40, 0)]
  const first = buildCity(scanned, roomy, { seed: 4 })
  const target = scanned[1]!.tree
  const districtId = `BBBB2222|${target.path}`
  const newIds = Array.from({ length: 300 }, (_, i) => {
    const folder = addFolder(target, `flood${i}`)
    folder.ownFileCount = 1
    folder.ownSize = 1024 * (i + 1)
    return `BBBB2222|${folder.path}`
  })
  recount(target)

  const { city, design } = buildCity(scanned, roomy, { design: first.design })
  const built = new Set(city.buildings.map(({ id }) => id))
  const kinds = newIds.map((id) => {
    expect(built.has(id), id).toBe(true)
    const block = design.land.blocks.find((candidate) => candidate.id === design.lots[id]?.blockId)
    if (block?.kind === 'park') expect(block.districtId).toBe(districtId)
    return block?.kind
  })

  expect(kinds).toContain('park')
  expect(kinds).toContain('suburb')
  // The largest are placed first, so they are the last in this list; the park fills up before the suburbs.
  const order = [...kinds].reverse()
  expect(order.indexOf('park')).toBeLessThan(order.indexOf('suburb'))
  expect(city.blocks.some(({ kind }) => kind === 'suburb')).toBe(true)
  expect(design.lots).toMatchObject(first.design.lots)
  expect(overlappingLots(design.lots)).toEqual([])
  expect(wetLots(design.lots, city.site)).toEqual([])
})

test('a missing drive keeps its lots', () => {
  const [system, second, third] = threeDisks() as [ScannedVolume, ScannedVolume, ScannedVolume]
  const first = buildCity([system, second, third], config, { seed: 7 })
  const without = buildCity([system, third], config, { design: reloaded(first.design) })

  expect(without.design).toEqual(first.design)
  expect(without.city.buildings.some(({ id }) => id.startsWith('BBBB2222'))).toBe(false)
  expect(without.city.districts.some(({ id }) => id.startsWith('BBBB2222'))).toBe(false)
  expect(buildCity([system, second, third], config, { design: reloaded(without.design) })).toEqual(first)
})

test('a new folder does not take the lot of a missing drive', () => {
  const [system, second, third] = threeDisks() as [ScannedVolume, ScannedVolume, ScannedVolume]
  const first = buildCity([system, second, third], config, { seed: 7 })
  for (let i = 0; i < 100; i += 1) addFolder(third.tree, `new${i}`).ownFileCount = 1
  recount(third.tree)
  const { design } = buildCity([system, third], { ...config, maxChildren: 1000 }, { design: first.design })

  expect(Object.keys(design.lots)).toHaveLength(Object.keys(first.design.lots).length + 100)
  expect(overlappingLots(design.lots)).toEqual([])
})

test('a deleted folder frees its lot', () => {
  const scanned = [makeDisk('AAAA1111', 'C', 200)]
  const first = buildCity(scanned, config, { seed: 1 })
  const [gone] = scanned[0]!.tree.children.splice(0, 1)
  recount(scanned[0]!.tree)
  const { design } = buildCity(scanned, config, { design: first.design })

  const root = `AAAA1111|${gone!.path}`
  // Not only the prefix: folder10 is not inside folder1.
  const inside = (id: string): boolean => id === root || id.startsWith(`${root}\\`) || id.startsWith(`${root}|`)
  expect(Object.keys(first.design.lots).some(inside)).toBe(true)
  expect(Object.keys(design.lots).some(inside)).toBe(false)
})

test('a new drive stands in the suburbs until a rebuild', () => {
  const [system, second] = threeDisks() as [ScannedVolume, ScannedVolume]
  const first = buildCity([system], config, { seed: 2 })
  const { city, design } = buildCity([system, second], config, { design: first.design })
  const added = city.buildings.filter(({ id }) => id.startsWith('BBBB2222'))

  expect(added.reduce((sum, { info }) => sum + info.size, 0)).toBe(second.tree.size)
  for (const { id } of added) expect(design.lots[id]!.blockId, id).toMatch(/^user\|suburb/)
  expect(design.lots).toMatchObject(first.design.lots)
  expect(city.districts.some(({ id }) => id.startsWith('BBBB2222'))).toBe(false)
})

test('a grown folder gets taller, not wider', () => {
  const scanned = [makeDisk('AAAA1111', 'C', 200)]
  const first = buildCity(scanned, config, { seed: 1 })
  const folder = scanned[0]!.tree.children.find(({ path }) => first.design.lots[`AAAA1111|${path}`])!
  const id = `AAAA1111|${folder.path}`
  for (const inner of foldersOf(folder)) inner.ownSize *= 1000
  recount(scanned[0]!.tree)
  const second = buildCity(scanned, config, { design: first.design })

  const [before, after] = [first, second].map(({ city }) => city.buildings.find((building) => building.id === id)!)
  expect(after!.lot).toEqual(before!.lot)
  expect(after!.height).toBeGreaterThan(before!.height)
})

test('fast enough', () => {
  const scanned = [makeSystemDisk('AAAA1111', 3000), makeDisk('BBBB2222', 'D', 3000)]
  const startedAt = performance.now()
  const { city } = buildCity(scanned, config, { seed: 1 })
  const elapsed = performance.now() - startedAt

  expect(city.buildings.length).toBeGreaterThanOrEqual(3000)
  expect(elapsed).toBeLessThan(3000)
})

test('a design of 0.2.0 stays', () => {
  // That version knew no special places: no folder had a name or a kind.
  const none = Object.fromEntries(Object.keys(config.special.names).map((id) => [id, []]))
  const old: Config = { ...config, special: { ...config.special, names: none as unknown as Config['special']['names'] } }
  for (const seed of [1, 2, 3]) {
    const scanned = threeDisks()
    const [, data] = scanned as [ScannedVolume, ScannedVolume, ScannedVolume]
    Object.assign(addFolder(data.tree, 'Telegram Desktop'), { ownSize: 1e8, ownFileCount: 5 })
    Object.assign(addFolder(addFolder(data.tree, 'Dropbox'), 'inside'), { ownSize: 1e11, ownFileCount: 1 })
    recount(data.tree)
    const first = buildCity(scanned, old, { seed })
    expect(first.city.buildings.every(({ special }) => special === null)).toBe(true)

    // Now the same folders turn out to be downloads, projects and albums.
    const districtPaths = first.city.districts.filter(({ level }) => level > 0).map(({ info }) => info.path)
    const known: KnownFolders = { downloads: districtPaths[0], cloud: [] }
    const divided = new Set(districtPaths)
    let projects = 0
    for (const { tree } of scanned) {
      foldersOf(tree).forEach((folder, index) => {
        if (index % 9 === 0) folder.hasGit = true
        if (index % 9 === 1) folder.ownKinds = { photo: folder.ownFileCount }
        if (folder.hasGit && divided.has(folder.path)) projects += 1
      })
      recount(tree)
    }
    expect(projects).toBeGreaterThan(0)
    const { city, design } = buildCity(scanned, config, { design: reloaded(first.design) }, { known, nowMs: 0 })

    expect(design.land).toEqual(first.design.land)
    const added = Object.keys(design.lots).filter((id) => !first.design.lots[id])
    expect(design.lots).toMatchObject(first.design.lots)
    expect(added.length).toBeGreaterThan(0)
    expect(added.filter((id) => !id.endsWith('|landmark'))).toEqual([])
    expect(overlappingLots(design.lots)).toEqual([])
    expect(wetLots(design.lots, city.site)).toEqual([])

    const seen = new Set(city.buildings.map(({ special }) => special))
    const expected: SpecialId[] = ['port', 'workshop', 'garden', 'post', 'airfield']
    for (const special of expected) expect(seen, special).toContain(special)
  }
})
