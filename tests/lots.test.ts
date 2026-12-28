import { beforeAll, expect, test, vi } from 'vitest'
import { areaOf, contains, cornersOf, polygonsOverlap, type TurnedRect } from '../src/core/geometry'
import { createLand } from '../src/core/land'
import { assignLots, footprintFor, footprintOf, frontOf, heightFor } from '../src/core/lots'
import { riverSide } from '../src/core/site'
import { config } from '../src/shared/config'
import type { CityStyle, Land, LandBlock, Lot, Plot } from '../src/shared/types'
import { buildingsOf, makeCity, type CityPart, type Counts } from './helpers/fakeCity'
import { overlappingLots, wetLots } from './helpers/lotChecks'

// Tens of thousands of lots are checked; next to the e2e tests or on CI this can take over 5 seconds.
vi.setConfig({ testTimeout: 30_000 })

const MIB = 1024 ** 2
const GIB = 1024 ** 3
const STYLES: CityStyle[] = ['old', 'port', 'avenues']
const SHAPES: Counts[] = [
  [900, [1150, 520, 380]],
  [150, [2850]],
  [2700, [300]],
  [3, [4]],
  [0, [2]],
  [0, [1500, 800]],
  [600, [150, 150, 150, 1900]],
  [20, [400, 20]]
]

interface TestCity {
  name: string
  parts: CityPart[]
  land: Land
  lots: Record<string, Lot>
}

let cities: TestCity[] = []
/** The same computers with 1 to 40 special places. */
let specialCities: TestCity[] = []

function makeCities(specialsFor: (index: number) => number): TestCity[] {
  return Array.from({ length: 60 }, (_, index) => {
    const counts = SHAPES[index % SHAPES.length]!
    const style = STYLES[Math.floor(index / SHAPES.length) % STYLES.length]!
    const seed = 100 + index
    const parts = makeCity(seed, counts, specialsFor(index))
    const land = createLand(parts, seed, style, config)
    const name = `${style} ${JSON.stringify(counts)} seed ${seed}`
    return { name, parts, land, lots: assignLots(parts, land, {}, config) }
  })
}

beforeAll(() => {
  cities = makeCities(() => 0)
  specialCities = makeCities((index) => 1 + ((index * 17) % 40))
}, 120_000)

const blocksById = (land: Land): Map<string | null, LandBlock> => new Map(land.blocks.map((block) => [block.id, block]))

/** Degrees between a side of the lot and the nearest edge of the outline: from 0 to 45. */
function angleToStreet(lot: TurnedRect, { outline }: LandBlock): number {
  let nearest = Infinity
  let street = 0
  outline.forEach((a, index) => {
    const b = outline[(index + 1) % outline.length]!
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const share = Math.min(1, Math.max(0, ((lot.x - a.x) * dx + (lot.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    const distance = Math.hypot(lot.x - a.x - dx * share, lot.z - a.z - dz * share)
    if (distance >= nearest) return
    nearest = distance
    street = Math.atan2(dz, dx)
  })
  const quarter = Math.PI / 2
  const turn = (((lot.turn - street) % quarter) + quarter) % quarter
  return (Math.min(turn, quarter - turn) * 180) / Math.PI
}

test('height is logarithmic', () => {
  expect(heightFor(0)).toBe(1)
  expect(heightFor(MIB)).toBe(3)
  expect(heightFor(100 * GIB)).toBeGreaterThanOrEqual(30)
  expect(heightFor(100 * GIB)).toBeLessThanOrEqual(40)
})

test('footprint is logarithmic and limited', () => {
  expect(footprintFor(0, config)).toBe(3)
  expect(footprintFor(MIB, config)).toBeCloseTo(3.7)
  expect(footprintFor(1000 * GIB, config)).toBe(14)
})

test('nothing is lost', () => {
  for (const { name, parts, lots } of cities) {
    const ids = parts.flatMap(({ plot }) => buildingsOf(plot)).map(({ id }) => id)
    expect(Object.keys(lots).sort(), name).toEqual(ids.sort())
  }
})

test('no overlaps, all dry', () => {
  for (const { name, land, lots } of cities) {
    expect(overlappingLots(lots), name).toEqual([])
    expect(wetLots(lots, land.site), name).toEqual([])
  }
})

test('lots keep the size of their buildings', () => {
  const { parts, lots } = cities[0]!
  const ratios = parts
    .flatMap(({ plot }) => buildingsOf(plot))
    .map(({ id, info }) => {
      const { width, depth } = lots[id]!
      expect(width * depth).toBeCloseTo(footprintFor(info.size, config) ** 2)
      return Math.max(width, depth) / Math.min(width, depth)
    })
  expect(Math.max(...ratios)).toBeLessThanOrEqual(1.55)
  expect(Math.max(...ratios)).toBeGreaterThan(1.4)
  expect(Math.min(...ratios)).toBeLessThan(1.1)
})

test('lots stay inside their blocks and off the plaza', () => {
  for (const { name, land, lots } of cities) {
    const blocks = blocksById(land)
    const { center, plazaRadius } = land.site
    for (const [id, lot] of Object.entries(lots)) {
      const corners = cornersOf(lot)
      const onPlaza =
        contains(corners, center) || corners.some(({ x, z }) => Math.hypot(x - center.x, z - center.z) < plazaRadius)
      if (onPlaza) expect.fail(`${name}: ${id} is on the plaza`)
      const block = blocks.get(lot.blockId)
      if (block ? !corners.every((p) => contains(block.outline, p)) : lot.blockId !== null) {
        expect.fail(`${name}: ${id} leaves ${lot.blockId}`)
      }
    }
  }
})

test('without suburbs buildings stand on open land on their own bank', () => {
  for (const { name, parts, land: full, lots: known } of cities.slice(0, 24)) {
    const land = { ...full, blocks: full.blocks.filter(({ kind }) => kind !== 'suburb') }
    const inCity = Object.fromEntries(
      Object.entries(known).filter(([, { blockId }]) => land.blocks.some(({ id }) => id === blockId))
    )
    const newcomers = (['system', 'user'] as const).map((bank): CityPart => {
      const info = { path: '', size: 5 * GIB, fileCount: 1, createdMs: 0, modifiedMs: 0, denied: false }
      const children = Array.from({ length: 20 }, (_, i): Plot => {
        const id = `NEW|${bank}|X:\\folder${i}`
        const own = { ...info, name: id }
        return { type: 'building', id, kind: 'folder', info: own, special: null, windows: 1, projects: 0 }
      })
      return { bank, plot: { type: 'district', id: `NEW|${bank}|X:`, info: { ...info, name: bank }, children } }
    })
    const lots = assignLots(newcomers, land, inCity, config)
    const outlines = land.districts.filter(({ level }) => level === 0).map(({ outline }) => outline)

    for (const { bank, plot } of newcomers) {
      const added = buildingsOf(plot).map(({ id }) => lots[id]!)
      for (const lot of added) {
        expect(lot.blockId, name).toBeNull()
        expect(outlines.some((outline) => polygonsOverlap(cornersOf(lot), outline)), name).toBe(false)
      }
      const sides = new Set(added.map((lot) => riverSide(land.site, lot)))
      expect(sides.size, `${name}: ${bank}`).toBe(1)
      const neighbor = parts.filter((part) => part.bank === bank).flatMap((part) => buildingsOf(part.plot))[0]
      if (neighbor) expect([...sides], `${name}: ${bank}`).toEqual([riverSide(land.site, known[neighbor.id]!)])
    }
    expect(overlappingLots(lots), name).toEqual([])
    expect(wetLots(lots, land.site), name).toEqual([])
  }
})

test('buildings stand on the bank of their drive', () => {
  for (const { name, parts, land, lots } of cities) {
    const sides = parts.map(({ bank, plot }) => ({
      bank,
      sides: new Set(buildingsOf(plot).map(({ id }) => riverSide(land.site, lots[id]!)))
    }))
    for (const bank of ['system', 'user'] as const) {
      const used = new Set(sides.filter((part) => part.bank === bank).flatMap((part) => [...part.sides]))
      expect(used.size, `${name}: ${bank}`).toBeLessThanOrEqual(1)
    }
  }
})

test('buildings face the street', () => {
  for (const style of STYLES) {
    const angles = cities
      .filter(({ land }) => land.site.style === style)
      .flatMap(({ land, lots }) => {
        const blocks = blocksById(land)
        return Object.values(lots).flatMap((lot) => {
          const block = blocks.get(lot.blockId)
          return block ? [angleToStreet(lot, block)] : []
        })
      })
    const parallel = angles.filter((angle) => angle <= 10).length
    expect(parallel / angles.length, style).toBeGreaterThanOrEqual(0.9)
  }
})

test('almost all buildings stand in their own district', () => {
  for (const { name, parts, land, lots } of cities) {
    const blocks = blocksById(land)
    let total = 0
    let atHome = 0
    const visit = (district: Extract<Plot, { type: 'district' }>): void => {
      for (const child of district.children) {
        if (child.type === 'district') {
          visit(child)
          continue
        }
        total += 1
        if (blocks.get(lots[child.id]!.blockId)?.districtId === district.id) atHome += 1
      }
    }
    for (const { plot } of parts) if (plot.type === 'district') visit(plot)
    if (total >= 100) expect(atHome / total, name).toBeGreaterThan(0.9)
  }
})

test('known lots are returned as they were', () => {
  const { parts, land, lots } = cities[0]!
  const known = Object.fromEntries(Object.entries(lots).filter((_, index) => index % 2 === 0))
  const before = structuredClone(known)
  const result = assignLots(parts, land, known, config)

  expect(known).toEqual(before)
  expect(Object.keys(result)).toHaveLength(Object.keys(lots).length)
  expect(result).toMatchObject(before)
  expect(overlappingLots(result)).toEqual([])
})

test('same land, same lots', () => {
  const { parts, land, lots } = cities[1]!
  expect(assignLots(parts, land, {}, config)).toEqual(lots)
})

const specialsOf = ({ parts }: TestCity) =>
  parts
    .flatMap(({ plot }) => buildingsOf(plot))
    .flatMap(({ id, special, info }) => (special ? [{ id, special, size: info.size }] : []))

test('the lot of a special place follows the size of its folder', () => {
  const { width, depth } = config.specials.garden
  const scaleAt = (bytes: number): number => {
    const lot = footprintOf('garden', bytes, config)
    expect(lot.width / width).toBeCloseTo(lot.depth / depth)
    return lot.width / width
  }
  expect(scaleAt(0)).toBeCloseTo(0.6)
  expect(scaleAt(100 * MIB - 1)).toBeCloseTo(0.6)
  expect(scaleAt(100 * MIB)).toBeCloseTo(0.8)
  expect(scaleAt(2 * GIB - 1)).toBeCloseTo(0.8)
  expect(scaleAt(2 * GIB)).toBe(1)
  for (const special of ['townHall', 'market', 'museum', 'fortress'] as const) {
    expect(footprintOf(special, 1, config), special).toEqual(config.specials[special])
  }
})

test('a landmark is never smaller, whatever its folder', () => {
  const { land, parts } = cities[4]!
  const place = (id: string, kind: 'folder' | 'landmark'): Plot => ({
    type: 'building',
    id,
    kind,
    info: { name: id, path: '', size: 1, fileCount: 1, createdMs: 0, modifiedMs: 0, denied: false },
    special: 'garden',
    windows: 1,
    projects: 0
  })
  const children = [place('NEW|small', 'folder'), place('NEW|landmark', 'landmark')]
  const plot: Plot = { ...parts[0]!.plot, type: 'district', id: 'NEW|X:', children }
  const lots = assignLots([{ bank: 'user', plot }], land, {}, config)
  const { width } = config.specials.garden
  expect(lots['NEW|landmark']!.width).toBe(width)
  expect(lots['NEW|small']!.width).toBeCloseTo(width * 0.6)

  // The land for them differs too.
  const areaFor = (kind: 'folder' | 'landmark'): number => {
    const own = createLand([{ bank: 'user', plot: { ...plot, children: [place('NEW|a', kind)] } }], 1, 'old', config)
    return areaOf(own.blocks.find(({ id }) => id === 'NEW|a|block')!.outline)
  }
  expect(areaFor('landmark')).toBeGreaterThan(areaFor('folder') * 1.5)
})

test('special places are not lost and do not overlap', () => {
  for (const city of specialCities) {
    const { name, parts, land, lots } = city
    const ids = parts.flatMap(({ plot }) => buildingsOf(plot)).map(({ id }) => id)
    expect(Object.keys(lots).sort(), name).toEqual(ids.sort())
    expect(overlappingLots(lots), name).toEqual([])
    expect(wetLots(lots, land.site), name).toEqual([])

    const specials = specialsOf(city)
    expect(specials.length, name).toBeGreaterThan(0)
    const blocks = blocksById(land)
    for (const { id, special, size } of specials) {
      const lot = lots[id]!
      expect({ width: lot.width, depth: lot.depth }, `${name}: ${id}`).toEqual(footprintOf(special, size, config))
      const outline = blocks.get(lot.blockId)?.outline
      // Along the long sides too: streets bend, and these places are large.
      if (outline) expect(pointsAround(lot).every((p) => contains(outline, p)), `${name}: ${id}`).toBe(true)
    }
  }
})

/** Points on the sides of a lot, about 2 units apart, a little inside. */
function pointsAround(lot: TurnedRect): { x: number; z: number }[] {
  const corners = cornersOf(lot, -0.5)
  return corners.flatMap((a, index) => {
    const b = corners[(index + 1) % corners.length]!
    const count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2)
    return Array.from({ length: count }, (_, i) => ({
      x: a.x + ((b.x - a.x) * i) / count,
      z: a.z + ((b.z - a.z) * i) / count
    }))
  })
}

test('most special places have their own block', () => {
  let total = 0
  let own = 0
  for (const city of specialCities) {
    const { land, lots } = city
    const residents = new Map<string, number>()
    for (const blockId of Object.values(land.seats)) residents.set(blockId, (residents.get(blockId) ?? 0) + 1)
    for (const { id } of specialsOf(city)) {
      const seat = land.seats[id]
      total += 1
      if (seat && residents.get(seat) === 1 && lots[id]!.blockId === seat) own += 1
    }
  }
  expect(own / total).toBeGreaterThanOrEqual(0.9)
})

test('special places take their lots before the others', () => {
  const { land, parts } = cities[4]!
  const newcomers = (special: 'station' | null): CityPart[] => {
    const info = { path: '', createdMs: 0, modifiedMs: 0, denied: false, fileCount: 1 }
    const plots = Array.from({ length: 12 }, (_, i): Plot => {
      // The special place is the smallest, so by size it would be the last.
      const isLast = i === 11
      const id = `NEW|X:\\folder${i}`
      return {
        type: 'building',
        id,
        kind: 'folder',
        info: { ...info, name: id, size: isLast ? 1 : GIB },
        special: isLast ? special : null,
        windows: 1,
        projects: 0
      }
    })
    return [{ bank: 'user', plot: { ...parts[0]!.plot, type: 'district', id: 'NEW|X:', children: plots } }]
  }
  const order = (special: 'station' | null): string[] => Object.keys(assignLots(newcomers(special), land, {}, config))
  expect(order(null).at(-1)).toBe('NEW|X:\\folder11')
  expect(order('station')[0]).toBe('NEW|X:\\folder11')
})

test('a special place always has its front on the long side, a house on any side', () => {
  // The street around this block is the nearest on another side of every lot.
  const outline = [
    { x: 0, z: 0 },
    { x: 100, z: 0 },
    { x: 100, z: 100 },
    { x: 0, z: 100 }
  ]
  const center = { x: 50, z: 50 }
  const places = [
    { x: 15, z: 45, house: Math.PI, special: -Math.PI / 2 },
    { x: 85, z: 55, house: 0, special: Math.PI / 2 },
    { x: 45, z: 15, house: -Math.PI / 2, special: -Math.PI / 2 },
    { x: 55, z: 85, house: Math.PI / 2, special: Math.PI / 2 }
  ]
  const same = (a: number, b: number): void => expect(Math.cos(a - b)).toBeCloseTo(1)
  for (const { x, z, house, special } of places) {
    for (const { width, depth } of [...Object.values(config.specials), { width: 6, depth: 4 }]) {
      const lot = { x, z, width, depth, turn: 0 }
      same(frontOf(lot, false, outline, center), house)
      same(frontOf(lot, true, outline, center), special)
    }
  }
  for (const { width, depth } of Object.values(config.specials)) expect(width).toBeGreaterThan(depth)
})
