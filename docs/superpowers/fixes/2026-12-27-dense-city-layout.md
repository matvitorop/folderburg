# Fix: dense city layout

**Problem.** Buildings look like crumbs on an empty table. `layoutCity` scales the whole treemap up until the smallest building is at least 1 unit wide. With 3000 buildings the map grows to about 6000 units while buildings stay capped at 24. The implementation follows the plan; the rule in the plan is wrong.

**Fix.** Lay the city out bottom-up. Buildings have fixed real sizes, each district is only as big as its contents, and the city is the sum of its districts. A prototype with 3000 synthetic buildings gave a 950 × 606 map with no overlaps in about 60 ms.

This replaces the treemap rules in Task 5 of `docs/superpowers/plans/2026-12-23-disk-city-stage-1.md`. Everything else in that plan stays.

## Changes

### `src/shared/config.ts`
- Remove `streetWidths`, `minBuildingSide`, `maxBuildingSide`.
- Add `streetWidths: [14, 7, 4, 2.5]` (deeper levels: `1.5`), `minFootprint: 3`, `maxFootprint: 14`.

### `src/shared/types.ts`
- `City`: replace `side: number` with `width: number; depth: number`.
- `CitySnapshot.version`: `2`. `loadCity` must return `null` for version 1, so the old layout is not shown.

### `src/core/layout.ts`
- `footprintFor(bytes, config)` replaces `footprintWeight`: `min(maxFootprint, minFootprint + 0.7 * log2(1 + bytes / MiB))`. Buildings are square. `heightFor` does not change.
- Measure each district from its children up, then assign absolute positions from the root down.
- Pack the children of one district like this (at most about 62 items, so the simple search is fast enough):

```ts
// gap = street width at the children's level
// 1. Sort by longest side, then by area, both descending; break ties by id.
// 2. Candidate corners: (0, 0) and, for every placed item p:
//    (p.x + p.w + gap, p.z), (p.x, p.z + p.d + gap),
//    (p.x + p.w + gap, 0),   (0, p.z + p.d + gap)
// 3. Drop candidates closer than gap to any placed item (use a 1e-6 tolerance).
// 4. Take the candidate with the smallest
//    [max(width, depth), width * depth, z, x], compared in that order,
//    where width and depth are the district size after placing the item.
// 5. Add gap as a margin on all four sides.
```

- Remove `d3-hierarchy` and `@types/d3-hierarchy` if nothing else uses them.

### `src/renderer/cityScene.ts`
- Use `max(city.width, city.depth)` where `side` was used. Center the map by width and depth.
- Ground `#b9b29f`. District plates by level: `#8f9a86`, `#a3ab97`, `#b5b8a6`, `#c3c3b4`, then `#cdccc0`.
- Buildings: pick one of `#d8cfc0`, `#c9b8a2`, `#bfc4c6`, `#a9b2b8` from a stable hash of the building id. Tower, denied and highlight colors do not change.
- Sides of a building must differ in brightness: `HemisphereLight('#ffffff', '#8a8578', 1.6)` and `DirectionalLight('#fff4e0', 2.2)` at `(-1, 1.6, 0.7)`.
- First view: camera at `(0, 0.6, 0.75) * max(width, depth)` looking at the center.

## Tests (write first, show them failing)

| Test | Assertion |
|---|---|
| `keeps the city dense` | 3000 folders: `max(width, depth) <= 2000` |
| `keeps footprints in range` | every building side is between 3 and 14 |
| `ignores a snapshot of the old layout` | `loadCity` on a version 1 file returns `null` |

Keep the existing tests: no overlaps, buildings inside their district, same input gives the same result, empty computer (now `{ width: 0, depth: 0, districts: [], buildings: [] }`). Replace the old "side between 1 and 24" assertion.

## Done when
- `typecheck`, `test` and `e2e` are green.
- `test-results/city-far.png` and `city-near.png` show buildings with visible height.
- One commit: `fix: pack the city from buildings up`.
