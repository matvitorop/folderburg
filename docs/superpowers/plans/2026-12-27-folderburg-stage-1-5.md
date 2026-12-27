# Folderburg, Stage 1.5 "Polish and publish": Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** City words instead of file-manager words, a glossary, a camera that cannot get lost, and a public repository with CI, a license and release 0.1.0.

**Architecture:** One table of terms feeds both the info panel and the glossary. Camera limits are pure math in their own module, used by the scene. CI and releases are GitHub Actions workflows.

**Tech Stack:** unchanged. No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-disk-city-design.md`. The names below replace the type names in section 4 and in Task 8 of the stage 1 plan.

## Global Constraints

- All rules in `CLAUDE.md` apply.
- UI text is in Ukrainian, exactly as written here. Code, tests, docs and commits are in English.
- Thresholds live in `src/shared/config.ts`.
- Nothing personal in the repository: no real paths, user names or screenshots of a real computer.
- The city layout does not change in this stage.

## Review Focus

1. The window is resized or the glossary is open while the camera moves home: no jump, no stuck state. → Task 2
2. A very small city (one folder): camera limits still let the user see it. → Task 2
3. The glossary is open and the cursor moves over it: buildings under it are not highlighted. → Task 1
4. A tag does not match the version in `package.json`: no release is made. → Task 4

---

### Task 1: City words and the glossary

**Files:** Create `src/shared/terms.ts`, `src/renderer/glossary.ts`, `tests/terms.test.ts`, `e2e/glossary.spec.ts`. Modify `src/renderer/infoPanel.ts`, `src/renderer/main.ts`, `src/renderer/index.html`, `src/renderer/style.css`, `e2e/hover.spec.ts`.

**Interfaces — Produces:**

```ts
export type TermId = 'city' | 'okruh' | 'district' | 'quarter' | 'building' | 'skyscraper' | 'dormitory' | 'suburb' | 'locked'
export interface Term { id: TermId; name: string; real: string; description: string }
export const terms: readonly Term[]          // in this order
export function termFor(place: Place): Term
```

| id | name | real | description |
|---|---|---|---|
| `city` | Місто | увесь комп'ютер | Усі постійні диски разом. |
| `okruh` | Округ | диск | Найбільша частина міста: один диск комп'ютера. |
| `district` | Район | велика папка | Папка просто на диску, в якій вистачає місця на цілі квартали. |
| `quarter` | Квартал | папка в папці | Менша частина району або іншого кварталу. |
| `building` | Будинок | папка | Папка з усім, що в ній лежить. Що більше вона займає, то вищий будинок. |
| `skyscraper` | Хмарочос | великий файл | Один файл понад 5 ГБ. |
| `dormitory` | Гуртожиток | файли без папки | Файли, що лежать просто в районі чи кварталі. |
| `suburb` | Приватний сектор | багато малих папок | Найменші папки кварталу, зібрані разом. |
| `locked` | Зачинений будинок | немає доступу | Windows не дозволяє зазирнути всередину. |

`termFor`: denied building → `locked`; otherwise by building kind (`folder`, `tower`, `loose`, `merged`) or district level (0, 1, 2 and deeper).

- [x] **Step 1: Write failing tests.** Unit: each building kind, each level and a denied folder give the expected term; ids are unique. e2e: hovering a folder shows `Будинок · папка`; the button `Глосарій` opens a panel with all nine names; `Escape`, the close button and a second click close it; while it is open, moving over it does not show `#info`.
- [x] **Step 2: Run, see them fail.**
- [x] **Step 3: Implement.** The type row in the info panel becomes `<name> · <real>`, with `real` in a lighter color. The separate `Немає доступу` line is no longer needed. The glossary button is a note icon with the label `Глосарій` in the top right corner; the panel is on the right, scrolls on low windows, and keeps focus order right for the keyboard. Each entry has a small color sample taken from the scene colors.
- [x] **Step 4: Run `npm run typecheck`, `npm test`, `npm run e2e`, all green.**
- [x] **Step 5: Commit** `feat: city words and a glossary`

---

### Task 2: A camera that cannot get lost

**Files:** Create `src/renderer/cameraLimits.ts`, `tests/cameraLimits.test.ts`, `e2e/camera.spec.ts`. Modify `src/renderer/cityScene.ts`, `src/renderer/main.ts`, `src/shared/config.ts`.

**Interfaces — Produces:**

```ts
export interface GroundArea { minX: number; maxX: number; minZ: number; maxZ: number }
export function distanceLimits(citySize: number, config: Config): { min: number; max: number }
export function clampTarget(target: { x: number; z: number }, area: GroundArea): { x: number; z: number }
// CityScene: goHome(): void
```

`config.camera`: `minDistance: 8`, `maxDistanceFactor: 1.5`, `minMaxDistance: 60`, `edgeMargin: 0.1`, `homeMs: 700`.

- [ ] **Step 1: Write failing tests**

| Test | Assertion |
|---|---|
| `limits follow the city size` | size 1000 → `{ min: 8, max: 1500 }`; size 10 → `{ min: 8, max: 60 }` |
| `the target stays over the city` | a point far outside returns to the nearest edge; a point inside does not change |
| e2e `cannot get lost` | drag 40 times in one direction and zoom out fully: some building still has a `screenPointOf` inside the window |
| e2e `goes home` | after that, `До центру` returns the first view: the same building is within 5 px of its first position |

- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement.** The area is the city bounds plus `edgeMargin` of its size on each side. When the target is clamped, move the camera by the same offset, so the view stops at the edge instead of tilting. Button `До центру` with a compass icon next to `Глосарій`; the `Home` key does the same. The move takes `homeMs`, is canceled by any mouse input, and is instant when the system asks for reduced motion.
- [ ] **Step 4: Run everything, all green.**
- [ ] **Step 5: Commit** `feat: keep the camera over the city`

---

### Task 3: Ready for the public

**Files:** Create `LICENSE`, `CHANGELOG.md`, `.github/workflows/ci.yml`. Modify `package.json`, `package-lock.json`, `README.md`, `CLAUDE.md`, `playwright.config.ts` if needed.

- [ ] **Step 1: Check for personal data.** Search all tracked files **and the whole history** for real user paths and for author emails. Show what you find and **stop if there is anything**; do not rewrite history on your own.
- [ ] **Step 2: License and names.** MIT license; **ask the user which name to put in it.** `package.json`: `name: "folderburg"`, `version: "0.1.0"`, `license: "MIT"`, `description: "Your computer as a living 3D city: folders become districts and buildings."`, `repository`. Keep `private: true`, so it cannot be published to npm by accident. The window title stays `Місто з диска`.
  The new name moves the data folder, so the app rescans once. Say this in the changelog.
- [ ] **Step 3: `CHANGELOG.md`** in the Keep a Changelog format with `0.1.0`: what stage 1 and this stage added.
- [ ] **Step 4: `README.md`**: what it is, how to run, what it reads and never does, commands, license. No picture yet.
- [ ] **Step 5: CI.** Workflow `CI` on every push and pull request, `windows-latest`, permissions `contents: read`: check out, Node 22 with npm cache, `npm ci`, `npx electron --version` (downloads Electron before the tests), `npm run typecheck`, `npm test`, `npm run e2e`. On failure, upload `test-results`. Look up the current major versions of the official actions; do not write them from memory.
  Runners have no graphics card. If WebGL does not start there, add `--enable-unsafe-swiftshader` to the test launch, only when `process.env.CI` is set.
- [ ] **Step 6: Add to `CLAUDE.md`:** `Every user-visible change gets a line in CHANGELOG.md under Unreleased.`
- [ ] **Step 7: Run everything locally, all green. Commit** `chore: license, changelog and CI`
- [ ] **Step 8: Push the branch after the user agrees**, then watch the run with `gh run watch` and fix what fails until it is green.

---

### Task 4: Release 0.1.0

**Files:** Create `.github/workflows/release.yml`.

- [ ] **Step 1: Workflow `Release`** on tags `v*`, permissions `contents: write`: run the same checks as CI, compare the tag with the version in `package.json` and fail if they differ, take the matching section of `CHANGELOG.md`, and create the release with `gh release create`. No files are attached yet; the installer comes in a later stage.
- [ ] **Step 2: Commit** `ci: create releases from tags`
- [ ] **Step 3: Open a pull request into `main` and stop.** The user reads and merges it.
- [ ] **Step 4: After the merge and a clear yes from the user**, tag `main` with `v0.1.0`, push the tag, wait for the workflow and show the link to the release.

## Not in this stage

City shape, river, sea and islands, new graphics, the installer.
