# Folderburg, Stage 2 "The Shape of the City": Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Folderburg looks like a real city: one of three characters, irregular districts along curved streets, a river, the sea and hills, and every place stays where it is until the user rebuilds the city. Ships as **0.2.0**.

**Architecture:** `src/core` turns a seed and the scanned folders into a **design** (land, streets, lots) that is saved and never changes by itself, and into the **city** that the window draws. Later scans only add, remove or resize buildings inside the saved design. The window paints the streets on one terrain mesh and draws buildings as rotated instances.

**Tech Stack:** unchanged. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-disk-city-design.md`. This plan was approved later and wins where they differ: section 7 (map) and the order of stages in section 10.

**References, both in `docs/superpowers/plans/reference/`:**
- `city-shape-prototype.mjs`: the working algorithm, dense and not production code. Take the geometry, formulas and order of steps from it; write clean typed modules, do not copy it. `node city-shape-prototype.mjs 5 60` checks 60 random cities.
- `city-shape-preview.jpg`: the look to aim for. Rows: old town, port, avenues. Walls, roofs and shadows in it belong to stage 3.

## New order of stages

2 shape (this plan) → 3 look of buildings by folder type and style → 4 sky: seasons, weather, day and night → 5 islands for USB drives → later: people, windows, cranes, entering a building, installer.

## Global Constraints

- All rules in `CLAUDE.md` apply. User files are never modified.
- `src/core` is pure. Randomness comes only from the seed: no `Math.random`, no current time. The same input gives the same output.
- All thresholds and character settings live in `src/shared/config.ts`.
- UI text is in Ukrainian; code, tests, docs and commits are in English.
- **Places are stable:** nothing in a saved design moves, turns or changes its footprint until an explicit rebuild.
- **Never lose a folder:** every plot gets a building on dry land, without overlaps, for any computer.
- A saved file that is damaged or has another version is ignored, never an error.
- `+x` is right, `+z` is towards the sea, inland is `-z`. Angles are in radians around the vertical axis.

## Review Focus

1. A computer without a system drive, or with two folders in total: the city is built, the river passes by it. → Task 3, 4
2. A drive is missing on one start (external disk unplugged): its lots stay reserved, nothing else moves. → Task 4
3. Hundreds of new folders in one small district: parks, then suburbs take them, nothing is lost. → Task 4
4. The app closes between saving the design and the city: the next start still works and nothing moves. → Task 6
5. A weak laptop: the first view stays usable with 3000 buildings. → Task 5, 8

## File Structure

| File | Responsibility |
|---|---|
| `src/core/partition.ts` | system drive → system part and user part |
| `src/core/random.ts` | seeded random numbers |
| `src/core/geometry.ts` | polygons and rotated rectangles |
| `src/core/site.ts` | character, outline of the city, river, shore, warp |
| `src/core/land.ts` | outline → districts, blocks, parks, suburbs |
| `src/core/lots.ts` | a place for every building |
| `src/core/ground.ts` | height of the ground, water, trees, bridges, piers |
| `src/core/buildCity.ts` | combines them; new or saved design |
| `src/core/layout.ts` | removed; `heightFor` and `footprintFor` move to `lots.ts` |
| `src/main/designStore.ts` | saved design |
| `src/renderer/groundView.ts` | terrain mesh, painted streets, water |
| `src/renderer/buildingView.ts` | building instances and picking |
| `src/renderer/sceneryView.ts` | trees, bridges, piers, boats, plaza |

`src/renderer/cityScene.ts` keeps the camera and the public interface and delegates drawing to the three views.

---

### Task 1: Two banks

**Files:** Create `src/core/partition.ts`, `tests/partition.test.ts`. Modify `src/shared/types.ts`, `src/shared/config.ts`, `src/main/volumes.ts`, `src/main/index.ts`, `tests/volumes.test.ts`.

**Interfaces — Produces:**

```ts
// Volume gets: isSystem: boolean   (root starts with process.env.SystemDrive; the test disk: false)
export type Bank = 'system' | 'user'
export interface ScannedPart { bank: Bank; scanned: ScannedVolume }
export function partitionVolume(scanned: ScannedVolume, config: Config): ScannedPart[]
```

- [x] **Step 1: Write failing tests**

| Test | Assertion |
|---|---|
| `keeps a data drive whole` | `isSystem: false` → one part, `user`, same tree and volume |
| `splits the system drive` | `Windows`, `Program Files`, `Program Files (x86)`, `ProgramData` → `system`; `Users`, `Projects` → `user`; case does not matter |
| `puts service folders on the system bank` | `$Recycle.Bin`, `System Volume Information`, `Recovery`, `PerfLogs`, `$WinREAgent`, own files and big files of the drive root → `system` |
| `moves the Steam library to the user bank` | `Program Files (x86)\Steam\steamapps` becomes a direct child of the user root; its old parents lose exactly its size and file count |
| `loses nothing` | sizes and file counts of the parts add up to the original |
| `does not change the input` | the input tree is deep-equal before and after |
| `names the parts` | labels `Система (C:): система` and `Система (C:): твої файли`; volume ids end with `\|system` and `\|user` |

- [x] **Step 2: Run `npm test`, see them fail.**
- [x] **Step 3: Implement.** The folder list is `config.systemFolders`. An empty part is not returned.
- [x] **Step 4: Run `npm run typecheck` and `npm test`, both green.**
- [x] **Step 5: Commit** `feat: split the system drive into two banks`

---

### Task 2: Geometry and seeded randomness

**Files:** Create `src/core/random.ts`, `src/core/geometry.ts`, `tests/random.test.ts`, `tests/geometry.test.ts`.

**Interfaces — Produces:**

```ts
export type Random = () => number                       // 0 ≤ x < 1
export function createRandom(seed: number): Random
export function hashOf(text: string): number            // stable, 32-bit; also replaces the hash in cityScene.ts

export interface Point { x: number; z: number }
export type Polygon = readonly Point[]
export interface TurnedRect { x: number; z: number; width: number; depth: number; turn: number } // x, z: center
export function areaOf(polygon: Polygon): number        // always positive
export function centerOf(polygon: Polygon): Point
export function contains(polygon: Polygon, point: Point): boolean
export function clip(polygon: Polygon, normal: Point, offset: number): Polygon // keeps normal·p ≤ offset
export function inset(polygon: Polygon, distance: number): Polygon             // [] when nothing is left
export function longestAxis(polygon: Polygon): { angle: number; aspect: number }
export function cornersOf(rect: TurnedRect, margin?: number): Point[]
export function rectsOverlap(a: TurnedRect, b: TurnedRect, gap?: number): boolean
```

- [x] **Step 1: Write failing tests** with exact numbers: a 10 × 4 rectangle for area, center, clip in half, inset by 1 (area 16), axis (angle 0, aspect 2.5) and the same rectangle turned by 30°; `contains` on a concave L shape; two squares that touch, overlap, and overlap only because one is turned by 45°; `inset` by more than half the width gives `[]`; clockwise and counterclockwise input give the same results; the first three numbers of `createRandom(1)` are fixed in the test.
- [x] **Step 2: Run, see them fail. Step 3: Implement. Step 4: All green.**
- [x] **Step 5: Commit** `feat: polygon geometry and seeded randomness`

---

### Task 3: The land

**Files:** Create `src/core/site.ts`, `src/core/land.ts`, `tests/land.test.ts`. Modify `src/shared/types.ts`, `src/shared/config.ts`.

**Interfaces — Produces:**

```ts
export type CityStyle = 'old' | 'port' | 'avenues'
export interface Site {
  seed: number
  style: CityStyle
  river: Point[]                  // center line in the world, from the hills to the sea
  riverHalfWidth: number
  center: Point; plazaRadius: number
}
export interface LandDistrict { id: string; parentId: string | null; level: number; outline: Polygon }
export type BlockKind = 'block' | 'park' | 'suburb'
export interface LandBlock { id: string; districtId: string | null; bank: Bank; kind: BlockKind; outline: Polygon }
export interface Land { site: Site; districts: LandDistrict[]; blocks: LandBlock[]; seats: Record<string, string> } // building id → its first block

export function styleFor(seed: number, previous?: CityStyle): CityStyle // never the previous one
export function createLand(parts: { bank: Bank; plot: Plot }[], seed: number, style: CityStyle, config: Config): Land
export function riverDistance(site: Site, point: Point): number // negative in the water
export function shoreDistance(site: Site, point: Point): number // negative in the sea
```

`config.styles` (from the prototype, `st`):

| | streets by level | jitter | warp amplitude / length | river meander / length, half width | bay | width : depth |
|---|---|---|---|---|---|---|
| `old` | 12, 8, 5, 3 | 0.5 | 21 / 230 | 34 / 170, 15 | 0 | 1.05 |
| `port` | 15, 9, 5, 3 | 0.13 | 7 / 330 | 16 / 260, 20 | 150 | 2.5 |
| `avenues` | 21, 13, 6, 3 | 0.08 | 4 / 420 | 24 / 340, 19 | 0 | 1.15 |

Deeper streets: 2.2. River angle: up to ±60°, for `port` ±45°. The system bank is on either side.

**Order of steps (prototype: `dem`, `both`, `cut`, `split`, `walk`, `warp`, `ring`):**

```text
1. Demand, from the buildings up: a building needs (footprint + 2.1)² × 1.75.
   Buildings that stand directly in a district are grouped by size into blocks of 11–17.
   A district with 25 buildings or more also gets a park of 5% of its land.
2. One convex outline for the city, clipped by the shore. The river cuts it at a random
   angle so that the system bank gets its demand. No system part → the river passes by.
3. Cut every outline in two by demand until each child has its own piece.
   old: across the longest side with strong jitter; port: along and across the shore;
   avenues: for levels 0–2 rays from the plaza and chords across them.
4. A piece with less than 3 corners or an area under 12 is dropped; its buildings are kept
   for Task 4 as buildings without a seat.
5. Warp every outline from the plan to the world, a point at least every 9 units.
   The river line goes through the same warp, so it always fits its banks.
6. Suburb blocks: three belts outside the outline, dry, not touching the city or each other.
```

- [x] **Step 1: Write failing tests.** Helper `makeCity(seed, counts)` in `tests/helpers/fakeCity.ts` builds plots with a heavy-tailed size distribution, as `mk` does in the prototype.

| Test | Assertion |
|---|---|
| `a child lies inside its parent` | the whole outline of a child district or block is inside the parent outline (0.5 units of tolerance on bent sides), all three styles |
| `blocks do not cover each other` | no two outlines overlap; checked exactly, because the center of a bent block can be outside of it |
| `the land is dry` | every outline point: `riverDistance > 0`, `shoreDistance > 0` |
| `more folders, more land` | the areas of two sibling districts are in the order of their demands |
| `the river comes from different sides` | 40 seeds: at least 4 different river angles by more than 20° and both sides for the system bank |
| `the river reaches the sea` | the last point has `shoreDistance < 0`, the first is at least 500 units outside the city |
| `no system drive` | only user parts: no error, all districts on one side of the river |
| `two folders` | a computer with two folders gets land |
| `styles differ and do not repeat` | `styleFor` over 100 seeds returns all three and never the previous one |
| `same seed, same land` | two calls are deep-equal |

- [x] **Step 2: Run, see them fail. Step 3: Implement. Step 4: All green.**
- [x] **Step 5: Commit** `feat: land with three city styles`

---

### Task 4: A place for every building

**Files:** Create `src/core/lots.ts`, `tests/lots.test.ts`, `tests/stability.test.ts`. Modify `src/core/split.ts`, `src/core/buildCity.ts`, `src/shared/types.ts`, `tests/buildCity.test.ts`, `tests/split.test.ts`, `tests/scanAll.test.ts`. Remove `src/core/layout.ts`.

**Interfaces — Produces:**

```ts
export interface Lot extends TurnedRect { blockId: string | null } // null: open land outside the blocks
export interface CityDesign { version: 1; land: Land; lots: Record<string, Lot> } // building id → lot
export interface Building { id: string; kind: BuildingKind; lot: TurnedRect; height: number; info: PlaceInfo }
export interface District { id: string; level: number; outline: Polygon; info: PlaceInfo }
export interface City {
  site: Site
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  districts: District[]        // only those with something inside
  buildings: Building[]
  blocks: { kind: BlockKind; outline: Polygon }[]  // suburbs only when used
}
export function splitVolume(scanned: ScannedVolume, quota: number, config: Config, saved?: CityDesign | null): Plot
export function buildCity(scanned: ScannedVolume[], config: Config, plan: { seed: number; previousStyle?: CityStyle } | { design: CityDesign }): { city: City; design: CityDesign }
```

**Finding a lot** (prototype: `tryPut`, `place`): footprint area as in stage 1, sides up to 1.55 : 1 by a hash of the id. Largest first. Along the edges of the block, front to the street, 0.7 from the edge, step 1.6, up to five rows inwards; then a spiral from the center. Gap between buildings 0.55. No corner in the water, on the plaza or outside the block. Order of search: own block → other blocks of the same district → its park → nearest suburb of the same bank → open land. The last one always succeeds.

**With a saved design:**

```text
- a folder saved as a district stays a district while it has content
- a folder saved as a building stays a building, however big it grows; only its height changes
- a new folder is one building and is not split until a rebuild
- over maxChildren: saved individual folders stay individual, the rest are merged
- a building that is gone frees its lot; a lot of a drive that was not scanned stays reserved
- a drive that is not in the design at all: its folders stand in the suburbs until a rebuild
```

- [x] **Step 1: Write failing tests**

| Test | Assertion |
|---|---|
| `nothing is lost` | 60 random computers (shapes from the prototype: `[900,[1150,520,380]]`, `[150,[2850]]`, `[2700,[300]]`, `[3,[4]]`, `[0,[2]]`, `[0,[1500,800]]`, `[600,[150,150,150,1900]]`, `[20,[400,20]]`), all styles: as many buildings as plots |
| `no overlaps, all dry` | same cities: no `rectsOverlap`, every corner dry |
| `buildings face the street` | at least 90% of buildings in blocks have a side parallel to the nearest edge within 10° |
| `nothing moves` | 30 rounds of 20 new, 10 deleted and 100 resized folders: every lot that exists before and after is deep-equal; no loss or overlap at the end |
| `a flood of folders` | 300 new folders in one small district: all placed, park used first, then suburbs |
| `a missing drive keeps its lots` | three drives, then two, then three: equal to the first city |
| `a grown folder gets taller, not wider` | size × 1000: same lot, bigger height |
| `fast enough` | 3000 buildings with a new design in under 3 seconds |

- [x] **Step 2: Run, see them fail. Step 3: Implement.** Stage 1 tests that describe rectangles are rewritten for the new types with the same intent; list each of them in the report. `CitySnapshot.version` becomes 3.
- [x] **Step 4: Run `npm run typecheck` and `npm test`, green.** The window does not compile against the new types yet: keep it building with the smallest change (draw `lot` as turned boxes, districts not drawn). e2e must open a window without errors.
- [x] **Step 5: Commit** `feat: stable lots along the streets`

---

### Task 5: Terrain, streets and buildings in the window

**Files:** Create `src/core/ground.ts`, `src/renderer/groundView.ts`, `src/renderer/buildingView.ts`, `tests/ground.test.ts`. Modify `src/renderer/cityScene.ts`, `src/renderer/cameraLimits.ts`, `src/renderer/glossary.ts` if colors changed, `src/shared/config.ts`, `e2e/scene.spec.ts`, `e2e/camera.spec.ts`, `e2e/hover.spec.ts`.

**Interfaces — Produces:**

```ts
export type HeightAt = (x: number, z: number) => number
export function createGround(site: Site, bounds: City['bounds']): HeightAt // prototype: H
```

**Look**

| Part | How |
|---|---|
| Terrain | one mesh of 300 × 300 cells, denser over the city; ground up to 30 high under the city, `old` has a hill at the plaza; hills up to about 130 around; river bed and sea floor below 0. **Never below 0.6 on dry land**, so no ponds appear |
| Water | plane at `y = -0.5`, `#4f8b9c`; sand `#d9c79c` along it |
| Streets | painted on one 4096 × 4096 canvas used as the ground texture: grass `#8f9f6a`; every district filled with street color, **including the strip between drives and around the city**; blocks as lawns, parks `#86a35f`; plaza rings |
| Buildings | instances turned by `lot.turn`, standing on the ground under their center, 3 units deep into it; colors as in stage 1 |
| Air | fog in the sky color from 1 to 3 city sizes |

- [x] **Step 1: Write failing tests.** Unit: dry land is never below 0.6, water is below -0.5, the ground under neighboring buildings differs by less than 8, same input gives the same height. e2e: the city shows; hovering a building and the street of a district finds the right place; highlight of a district is a visible outline on the ground and disappears; the camera tests of stage 1.5 still pass.
- [x] **Step 2: Run, see them fail.**
- [x] **Step 3: Implement.** Picking: `InstancedMesh` raycast for buildings; for the ground take the hit point and find the deepest district whose outline contains it. District highlight: a strip 1.6 wide along the outline, following the ground. Repaint the canvas only in `setCity`; free the old texture. The camera looks at the center of `bounds` and keeps above the ground by at least 6 units. Frames are drawn on demand, as before.
- [x] **Step 4: Run everything, open `test-results/city-far.png` and `city-near.png`,** compare with the preview: no water on buildings, no unpaved strips, no flicker, buildings do not float on slopes.
- [x] **Step 5: Commit** `feat: terrain, river and real streets`

---

### Task 6: Saved design and "Rebuild the city"

**Files:** Create `src/main/designStore.ts`, `tests/designStore.test.ts`, `e2e/rebuild.spec.ts`. Modify `src/main/index.ts`, `src/main/scan/scanAll.ts`, `src/main/scan/worker.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/renderer/index.html`, `src/renderer/main.ts`, `src/renderer/style.css`.

**Interfaces — Produces:**

```ts
export function loadDesign(file: string): Promise<CityDesign | null>
export function saveDesign(file: string, design: CityDesign): Promise<void> // temp file + rename
// CityApi: rebuild(): Promise<void>
```

- [x] **Step 1: Write failing tests.** Unit: round trip, missing, damaged, wrong version. e2e: lots are the same after a restart with new folders; same when `city.json` is deleted and `design.json` is kept; `Перебудувати місто` → confirm → another style and other lots, and they are kept after a restart; `Скасувати` changes nothing; the button is disabled while scanning.
- [x] **Step 2: Run, see them fail.**
- [x] **Step 3: Implement.** `design.json` next to `city.json`; save the design first. The seed is made in the main process (`crypto.randomInt`), a first scan and a rebuild get a new one. In tests `DISK_CITY_SEED` fixes it.
  Button `Перебудувати місто` next to `До центру`. Dialog: `Місто отримає новий характер, і всі райони змінять місця. Твої файли не зміняться.` with `Перебудувати` and `Скасувати`. The old city stays on screen until the new one is ready. The information panel is not changed.
- [x] **Step 4: Run everything, green.**
- [x] **Step 5: Commit** `feat: keep the design and rebuild on request`

---

### Task 7: Trees, bridges and the port

**Files:** Create `src/renderer/sceneryView.ts`. Modify `src/core/ground.ts`, `tests/ground.test.ts`, `src/renderer/cityScene.ts`, `e2e/scene.spec.ts`.

**Interfaces — Produces:**

```ts
export interface Tree { x: number; z: number; size: number }
export interface Bridge { x: number; z: number; length: number; width: number; turn: number }
export interface Scenery { trees: Tree[]; bridges: Bridge[]; piers: TurnedRect[]; boats: { x: number; z: number; turn: number }[] }
export function createScenery(city: City): Scenery // prototype: T, br, piers, boats
```

- [x] **Step 1: Write failing tests:** no tree stands in water, on a building or on the plaza; parks have at least three times more trees per area than blocks; three bridges reach dry land on both ends when the city has two banks, none when it has one; piers only in `port`; at most 12 000 trees; same city, same scenery; a new building in a park removes only the trees under it.
- [x] **Step 2: Run, see them fail. Step 3: Implement.** Low-poly instances, colors from the prototype. Scenery is not picked by the cursor. A plain monument stands on the plaza.
- [x] **Step 4: Run everything, open the screenshots** for all three styles (use `DISK_CITY_SEED`).
- [x] **Step 5: Commit** `feat: trees, bridges and piers`

---

### Task 8: Walk through and release 0.2.0

- [x] **Step 1: The user checks on the real computer**
  - [x] The city looks like a city: no straight grid, no ponds on houses, no green unpaved strips.
  - [x] Windows and programs are on one bank, personal files, Steam and other drives on the other.
  - [x] Close, create a few folders, open: known places did not move.
  - [x] `Перебудувати місто` three times: three clearly different cities.
  - [x] Moving the camera is smooth. If not: first trees down to 6000, then the canvas to 2048.
- [x] **Step 2: Tune only `config.ts`.** Show before and after screenshots.
- [x] **Step 3: Docs.** `README.md`: the three characters, the rebuild button, known limits (a new folder is one building until a rebuild), and **a first picture**: a screenshot of a made-up city from `tests/helpers/fakeCity.ts`, never of a real computer. `CLAUDE.md`: title `# Folderburg` and the rule `Places are stable: nothing in a saved design moves except on an explicit rebuild.` `CHANGELOG.md`: section `0.2.0`; mention that the first start builds a new city.
- [x] **Step 4: Set version `0.2.0`, commit** `chore: release 0.2.0`**, open a pull request into `main` and stop.**
- [x] **Step 5: After the user merges it and says yes,** tag `v0.2.0`, push the tag, wait for the workflow and show the link.

## Not in this stage

Different buildings for different folders, roofs and shadows (stage 3); seasons and weather (stage 4); USB islands (stage 5).
