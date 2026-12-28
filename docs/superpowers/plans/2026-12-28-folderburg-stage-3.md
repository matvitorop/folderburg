# Folderburg, Stage 3 "Look and Style": Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A building tells what its folder is before you point at it: 18 special places, ordinary houses with roofs and windows, warm light and shadows. Ships as **0.3.0**.

**Architecture:** The scanner counts files by kind (from their names) and marks git projects. A pure module `src/core/special.ts` decides what every place is. Special places get bigger lots of their own. The window draws buildings from shared simple shapes as instances, with windows drawn by a shader.

**Tech Stack:** unchanged. No new dependencies, no model files.

**Spec:** `docs/superpowers/specs/2026-12-22-disk-city-design.md`. This plan was approved later and wins over its section 6.2 (types of places) and over "windows" in section 6.3.

**References, in `docs/superpowers/plans/references/`:**
- `special-places-models.ts`: all models, the window shader and the palette. Dense prototype code: take shapes, proportions and colors, write clean typed modules.
- `special-places-1.jpg`, `special-places-2.jpg`: the 18 places. `special-places-city.jpg`: how they look in the city.

**Style:** a warm miniature town. Simple shapes and tile roofs everywhere; details (frames, doors, balconies) up close; bright and exaggerated shapes only for special places.

## Global Constraints

- All rules in `CLAUDE.md` apply. The scanner still reads only names and metadata, never contents, also not of `.git`.
- **Places are stable:** a saved design keeps every lot. A new look never moves or resizes a lot without a rebuild.
- `src/core` stays pure. Thresholds, folder names and extensions live in `src/shared/config.ts`.
- UI text is in Ukrainian, exactly as written here; everything else is in English.
- No product logos and no trademarked characters in the models.
- Most buildings must stay ordinary, otherwise nothing stands out.
- Only made-up paths in tests and screenshots.

## Review Focus

1. The desktop or downloads are moved to OneDrive or have a localized name: still found, because the paths come from the system. → Task 1
2. A design saved by 0.2.0: special places appear at once, smaller, on their old lots; nothing moves. → Task 3
3. A computer with hundreds of git projects, or none. → Task 2, 3
4. A folder with wrong dates (1601, future) never becomes the museum. → Task 2
5. A weak graphics card: shadows can be turned off and the choice is remembered. → Task 6

## File Structure

| File | Responsibility |
|---|---|
| `src/core/fileKinds.ts` | extension → kind |
| `src/core/special.ts` | folder → special place |
| `src/renderer/shapes.ts` | shared shapes, collected into instances |
| `src/renderer/walls.ts` | walls with windows (shader) |
| `src/renderer/houses.ts` | ordinary houses, skyscraper, locked house |
| `src/renderer/specialModels/*.ts` | one file per special place |
| `src/renderer/buildingView.ts` | puts models on lots, picking, highlight |
| `src/renderer/viewSettings.ts` | shadows on or off |

---

### Task 1: What is inside a folder

**Files:** Create `src/core/fileKinds.ts`, `tests/fileKinds.test.ts`. Modify `src/shared/types.ts`, `src/shared/config.ts`, `src/main/scan/scanVolume.ts`, `src/main/scan/scanAll.ts`, `src/main/scan/worker.ts`, `src/main/index.ts`, `src/core/partition.ts` and their tests, `tests/helpers/*`.

**Interfaces — Produces:**

```ts
export type FileKind = 'photo' | 'video' | 'music' | 'document' | 'archive'
export type KindCounts = Partial<Record<FileKind, number>>
export function kindOf(fileName: string): FileKind | null
// FolderNode gets:
//   kinds: KindCounts      recursive, by number of files
//   ownKinds: KindCounts   files directly in the folder
//   hasGit: boolean        an entry named .git is directly inside
export interface KnownFolders { desktop?: string; downloads?: string; temp?: string; home?: string; cloud: string[] }
// WorkerInput gets: known: KnownFolders
```

`config.fileKinds`: photo `jpg jpeg png heic heif webp gif raw cr2 cr3 nef arw dng tif tiff bmp`; video `mp4 mkv avi mov wmv webm m4v mts mpg mpeg`; music `mp3 flac wav ogg m4a aac wma opus`; document `pdf doc docx odt rtf txt xls xlsx ods csv ppt pptx odp epub fb2 djvu`; archive `zip rar 7z tar gz iso cab`.

- [x] **Step 1: Write failing tests.** `kindOf`: case does not matter, `photo.JPG` → `photo`, `archive.tar.gz` → `archive`, `Makefile`, `.gitignore` and `a.` → `null`. Scanner: counts add up over subfolders; big files count too; `.git` as a folder and as a file sets `hasGit` only on its parent; the scan opens no file. Partition: kinds of both parts add up to the original. `index.ts`: known folders come from `app.getPath('desktop' | 'downloads' | 'temp' | 'home')` and from the environment variables `OneDrive`, `OneDriveConsumer`, `OneDriveCommercial`; a path that fails is skipped.
- [x] **Step 2: Run, see them fail. Step 3: Implement.** Keep the scan fast: one lookup in a `Map` per file, no regular expressions. In tests `DISK_CITY_ROOT` has `Desktop` and `Downloads` as its known folders if they exist.
- [x] **Step 4: Run `npm run typecheck` and `npm test`, green.**
- [x] **Step 5: Commit** `feat: count files by kind and find git projects`

---

### Task 2: Recognition

**Files:** Create `src/core/special.ts`, `tests/special.test.ts`. Modify `src/shared/types.ts`, `src/shared/config.ts`.

**Interfaces — Produces:**

```ts
export type SpecialId =
  | 'townHall' | 'funPark' | 'garden' | 'cinema' | 'concertHall' | 'library' | 'workshop' | 'panelHouse' | 'port'
  | 'market' | 'post' | 'station' | 'warehouse' | 'recycling' | 'airfield' | 'museum' | 'fortress' | 'factory'
export interface Surroundings { volume: Volume; known: KnownFolders }
export function specialByName(node: FolderNode, around: Surroundings, config: Config): SpecialId | null
export function specialByContent(kinds: KindCounts, fileCount: number, config: Config): SpecialId | null
export function isOwnProject(node: FolderNode, around: Surroundings, config: Config): boolean
export function specialFor(node: FolderNode, around: Surroundings, config: Config): SpecialId | null
```

`specialFor` returns the first match. Names compare without case, by whole path segments.

| Order | Place | Rule |
|---|---|---|
| 1 | `townHall` | `Windows` in the root of the system drive |
| 2 | `market`, `port` | the known desktop, the known downloads |
| 3 | `airfield` | known cloud folders; folders named `OneDrive*`, `Dropbox`, `Google Drive`, `My Drive`, `iCloudDrive`, `MEGA` |
| 4 | `funPark` | `steamapps`; a folder in `steamapps\common`; `Epic Games`, `GOG Games`, `Riot Games`, `Ubisoft Game Launcher`, `XboxGames` |
| 5 | `panelHouse` | `node_modules` |
| 6 | `fortress` | `Windows Defender`, `ESET`, `Avast Software`, `AVG`, `Bitdefender`, `Malwarebytes`, `Kaspersky Lab`, `McAfee`, `Norton` |
| 7 | `station` | `Google\Chrome`, `Microsoft\Edge`, `Mozilla`, `Mozilla Firefox`, `BraveSoftware`, `Opera Software`, `Vivaldi` |
| 8 | `post` | `Telegram Desktop`, `Viber`, `ViberPC`, `WhatsApp`, `Discord`, `Slack`, `Signal`, `Thunderbird`, `Microsoft\Teams`, `Microsoft\Outlook` |
| 9 | `factory` | `dotnet`, `nodejs`, `Microsoft Visual Studio`, `Microsoft SDKs`, `Windows Kits`, `JetBrains`, `Docker`, `Java`, `Android\Sdk`, `.nuget`, `.cargo`, `.rustup`, `.gradle` |
| 10 | `recycling` | the known temp folder, `$Recycle.Bin`, folders named `temp`, `tmp`, `cache`, `caches`, `.cache`, `npm-cache` |
| 11 | `workshop` | `isOwnProject` |
| 12 | `garden`, `cinema`, `concertHall`, `library`, `warehouse` | at least 30 files of the kind (video: 5, archive: 10) and at least half of all files; photo, video, music, document, archive in this order |
| 13 | the place of its largest child | only for rules 4–10, if this child has at least 60% of the size (`Google` with `Chrome` inside) and the folder has at most 5 subfolders; never for `Users` in the root of the system drive and for home folders |

Rules 6–10 need a folder of at least 50 MB. A smaller one is an ordinary house, whatever is inside, and is never divided.

Rule 12 is only for personal files. It does not apply when the folder or any folder above it:
- is `Windows`, `Program Files`, `Program Files (x86)`, `ProgramData`, `AppData`, `node_modules`, or starts with a dot;
- is `Steam`, `steamapps` or another game folder of rule 4;
- is an own project (`hasGit`);
- directly contains a `.dll` file (`hasLibrary` on `FolderNode`, from the file names). The known desktop and
  downloads folders do not count. A drive itself is not a folder: a stray file in its root says nothing.

`isOwnProject`: `hasGit`, and no segment of the path is `AppData`, `Program Files`, `Program Files (x86)`, `ProgramData`, `Windows`, `node_modules` or starts with a dot.

The **museum** needs the whole city, so it is chosen in Task 3: the building of an ordinary personal folder (the same check as for rule 12, and no name of rules 1–10) on the user bank with at least 10 files and the oldest valid `modifiedMs`. Without such a folder there is no museum. Limits for dates are `config.dates`.

One per city, the largest by size: `townHall`, `market`, `museum`, `fortress`. The others that match stay ordinary.

- [x] **Step 1: Write failing tests:** at least one match and one near miss per row (`MyDropboxBackup` is not a cloud folder, `cache` inside a project's `src` is still recycling, `D:\Windows` is not the town hall, a project under `AppData` or `C:\Users\me\.vscode` is not a workshop, 29 photos are not a garden, 30 photos among 100 files are not either); the order (a project full of photos is a workshop, downloads full of archives are the port); an empty and a denied folder give `null`.
- [x] **Step 2: Run, see them fail. Step 3: Implement** as a list of rules in the order above, so that a new rule is one entry.
- [x] **Step 4: Green. Step 5: Commit** `feat: recognize special folders`

---

### Task 3: Special places on the map

**Files:** Modify `src/core/split.ts`, `src/core/land.ts`, `src/core/lots.ts`, `src/core/buildCity.ts`, `src/shared/types.ts`, `src/shared/config.ts`, `tests/helpers/fakeCity.ts` and the core tests.

**Interfaces — Produces:**

```ts
// BuildingKind gets 'landmark'
// Plot of type 'building' and Building get: special: SpecialId | null; windows: number (its files); projects: number (own projects inside)
// Building gets: front: number   the direction in which its front looks, like TurnedRect.turn:
//   a special place always on a long side of its lot (the side `width`), an ordinary house on any of the four
export const footprintOf: (special: SpecialId, bytes: number, config: Config) => { width: number; depth: number }
// CitySnapshot.version: 4. CityDesign.version stays 1.
```

`config.specials`, width × depth: townHall 27×20, funPark 18×16, garden 24×20, cinema 18×14, concertHall 20×15, library 19×15, workshop 20×14, panelHouse 34×9, port 18×15, market 24×18, post 18×13, station 27×18, warehouse 26×18, recycling 25×18, airfield 26×18, museum 25×19, fortress 23×21, factory 26×18.

**Rules**

```text
Split
- Never divided: townHall, panelHouse, .git, one game, post, station, fortress, factory, recycling.
- A folder that is special only because of its largest child (rule 13) can always be divided, by the
  usual rules. Divided, it is an ordinary district without a landmark: only the child stays special.
- Other special folders may become districts. Such a district gets one extra building of the
  kind 'landmark', id `${districtId}|landmark`: it shows what the district is and has its info.
  Its size counts for the height only, so the sizes of the other buildings still add up.
- Among the direct subfolders of one folder only the two largest of each content kind (rule 12) are special.
  The others are ordinary houses, and their loose files are not that place either.
- A district gets no landmark if a district above it already has a landmark of the same kind.
  Own projects and games are not limited.
- Own projects never go into the merged building, up to config.maxProjects = 60, newest first.
- Folders with own projects inside are divided first, before larger ones, up to 40 of them.
- A building with own projects inside that is not a workshop itself keeps their number in `projects`.

Lots
- A special place asks for its footprint from the table instead of the one by size. A folder under 100 MB gets
  0.6 of its sides, one under 2 GB gets 0.8. The town hall, the market, the museum, the fortress and landmarks
  always get the full ones.
- In a new design it gets a block of its own with the demand (longest side + 4)² × 1.5.
  Checked on 120 random cities with 3750 special places: 96% stand on their own block, the rest
  in the same district, in its park or in a suburb; nothing lost, no overlap, none in the water.
- The town hall stands in the middle of its bank: when land with it is cut in two, its group gets the side
  that contains the center of the bank or is nearer to it.
- Special places take their lots before the others.
- The grid of taken lots must know the longest diagonal of config.specials, not only of houses.
- With a saved design a special place keeps its lot; the model is scaled down to fit it.
```

- [x] **Step 1: Write failing tests**

| Test | Assertion |
|---|---|
| `special places are not lost and do not overlap` | 60 random computers with up to 40 special places: as in `lots.test.ts` |
| `most special places have their own block` | at least 90% over those computers |
| `a design of 0.2.0 stays` | a design made without special places: all lots deep-equal after they appear, only landmarks are new |
| `a divided special folder has a landmark` | downloads with 5 subfolders: a `port` landmark in its district; without the landmark the sizes add up to the drive |
| `projects do not hide` | a small project among 200 folders has its own building; 100 projects in one folder: 60 have their own building and the rest are counted in `projects` of the merged one |
| `one per city` | two antivirus folders: the larger one is the fortress |
| `the museum is the oldest folder` | the oldest valid date wins; 1601 and the future are ignored; fewer than 10 files are ignored; nothing old enough to choose → no museum |
| `fronts look at the street` | for 95% of buildings in blocks the front looks out of the block across its nearest side |
| `fast enough` | the existing limit of 3 s still holds |

- [x] **Step 2: Run, see them fail. Step 3: Implement. Step 4: Green, including e2e with the old look.**
- [x] **Step 5: Commit** `feat: lots and landmarks for special places`

---

### Task 4: Houses with roofs and windows

**Files:** Create `src/renderer/shapes.ts`, `src/renderer/walls.ts`, `src/renderer/houses.ts`, `tests/shapes.test.ts`. Modify `src/renderer/buildingView.ts`, `src/renderer/cityScene.ts`, `e2e/scene.spec.ts`, `e2e/hover.spec.ts`.

**Interfaces — Produces:**

```ts
export type Shape = 'box' | 'cylinder' | 'cone' | 'ball' | 'dome' | 'gable' | 'pyramid' | 'ring' | 'arch'
export interface Pieces {                       // collects; one InstancedMesh per shape
  add(shape: Shape, position: Vec3, size: Vec3, color: string, rotation?: Vec3): void
  wall(position: Vec3, size: Vec3, color: string, windows: { share: number; style: 'house' | 'block' | 'glass' }): void
}
export interface ModelInput { width: number; depth: number; height: number; files: number; seed: number }
export type Model = (pieces: Pieces, input: ModelInput) => void // stands on y = 0, front to -z
export const house: Model; export const skyscraper: Model; export const lockedHouse: Model
```

**Look:** height under 15: tile roof (gable or pyramid), chimney on two of three; 15–24: cornice and a low roof; above: two steps, flat roof, antenna. Colors from `WALL` and `TILE` in the reference, chosen by `hashOf(id)`. The lowest wall is 2.3 high. **Windows:** the share of lit-up places in the grid is `min(1, 0.25 + files / places)`, so a building with few files has few windows. The skyscraper is glass with a golden top. Dormitories and suburbs are houses too.

- [x] **Step 1: Write failing tests.** Unit, without a window: the same input gives the same pieces; every piece of `house` stays inside its lot plus 8% for the eaves; walls reach 3 units into the ground. e2e: hovering finds the same buildings as before; the highlight is visible and disappears; `roofOf` is the top of the wall.
- [x] **Step 2: Run, see them fail.**
- [x] **Step 3: Implement.** Picking uses one hidden `InstancedMesh` of plain boxes, as today, so models never change what the cursor finds. The highlight is a slightly larger transparent box in `#e0a030`. In the window shader pass the per-instance values as `flat` varyings: interpolated ones make windows flicker. Windows fade into the average color far away.
  At most 12 draw calls for all buildings together.
- [x] **Step 4: Run everything, open the screenshots:** no flicker, no roof floating on a slope, doors at the street.
- [x] **Step 5: Commit** `feat: houses with roofs and windows`

---

### Task 5: The 18 special places

**Files:** Create `src/renderer/specialModels/<id>.ts` for every `SpecialId`, `src/renderer/specialModels/index.ts`, `tests/specialModels.test.ts`, `e2e/specials.spec.ts`. Modify `src/renderer/buildingView.ts`.

**Interfaces — Produces:** `export const specialModels: Record<SpecialId, Model>`. Reference functions: `townHall`, `wheel`/`carousel`/`tent`/`coaster` (funPark), `garden`, `cinema`, `music` (concertHall), `library`, `workshop`, `panel` (panelHouse), `port`, `market`, `post`, `station`, `store` (warehouse), `recycle` (recycling), `airship` (airfield), `museum`, `castle` (fortress), `factory`.

- [x] **Step 1: Write failing tests:** every id has a model; every model stays inside its footprint plus 10% (the airship and the smoke may go beyond it, but only higher than 8 units); same input, same pieces; at most 260 pieces per model, the garden and the market up to 330.
- [x] **Step 2: Run, see them fail.**
- [x] **Step 3: Implement, in three commits of six.** The fun park: the largest game or the landmark is the wheel, the others are a tent, a coaster or a carousel by `hashOf(id)`; the coaster keeps inside its lot. The garden is one of three by `hashOf(id)`: flower beds with a greenhouse, an orchard, or a park with a pond, a pavilion and a hedge. If the lot is smaller than the footprint, scale the whole model by `min(lot.width / width, lot.depth / depth)`, but not below 0.35; below that draw a house with a small sign in the color of the place. A house with `projects > 0` gets a small golden gear on the roof.
- [x] **Step 4: e2e** builds a made-up disk with one folder of each kind that can be made there, takes `test-results/specials.png`; open it and compare with the reference pictures.
- [x] **Step 5: Commit** each group: `feat: models of special places (n/3)`

---

### Task 6: Light

**Files:** Create `src/renderer/viewSettings.ts`, `e2e/settings.spec.ts`. Modify `src/renderer/cityScene.ts`, `src/renderer/groundView.ts`, `src/renderer/sceneryView.ts`, `src/renderer/index.html`, `src/renderer/main.ts`, `src/renderer/style.css`.

- [x] **Step 1: Write failing e2e tests:** the button `Вигляд` opens a panel with the switch `Тіні`, on by default; switching changes the picture; the choice is kept after a restart; `Escape` closes the panel.
- [x] **Step 2: Run, see them fail.**
- [x] **Step 3: Implement.** ACES tone mapping, exposure 1.12; sky light `#eaf1f5`/`#9a8a6c` 1.75; sun `#ffe2b8` 3.0 from the west. One shadow map of 4096 over the city, drawn **once** after `setCity` or a switch (`shadowMap.autoUpdate = false`), so shadows cost nothing while the camera moves. Buildings, trees, bridges and the ground receive shadows. Check that street and water colors still look right under tone mapping. The choice is stored with `localStorage` inside `try/catch`. The panel has room for more switches: the next stage adds weather there.
- [x] **Step 4: Run everything; compare `city-near.png` with the reference.** No stripes on walls, no gap between a house and its shadow.
- [x] **Step 5: Commit** `feat: warm light and shadows`

---

### Task 7: Words for the new places

**Files:** Modify `src/shared/terms.ts`, `src/renderer/glossary.ts`, `src/renderer/infoPanel.ts`, `src/renderer/index.html`, `src/renderer/style.css`, `tests/terms.test.ts`, `e2e/glossary.spec.ts`, `e2e/hover.spec.ts`.

`termFor` checks `special` first. The glossary has two groups: `Частини міста` and `Особливі місця`.

| id | name | real | description |
|---|---|---|---|
| townHall | Мерія | Windows | Звідси керують усім комп'ютером. |
| funPark | Парк розваг | ігри | Кожна гра тут атракціон. |
| garden | Сад | фото | Папка, де переважно фотографії. |
| cinema | Кінотеатр | відео | Папка, де переважно відео. |
| concertHall | Філармонія | музика | Папка, де переважно музика. |
| library | Бібліотека | документи | Папка, де переважно документи й книжки. |
| workshop | Майстерня | проєкт із git | Тут щось створюють: у папці є історія змін. |
| panelHouse | Панелька | node_modules | Тисячі маленьких пакетів під одним дахом. |
| port | Порт | завантаження | Сюди прибуває все з інтернету. |
| market | Ринок | робочий стіл | Найжвавіше місце: усе під рукою. |
| post | Пошта | листи й повідомлення | Дані месенджерів і поштових програм. |
| station | Вокзал | браузер | Звідси вирушають в інтернет. |
| warehouse | Склади | архіви | Папка, де переважно запаковані файли. |
| recycling | Сортувальна | тимчасове й кеш | Те, що програми залишили після себе. |
| airfield | Повітряний порт | хмарна папка | Ці файли є ще й у хмарі. |
| museum | Музей | найстаріша папка | Тут найдовше нічого не змінювалося. |
| fortress | Фортеця | антивірус | Охороняє місто. |
| factory | Завод | інструменти розробника | Програми, якими створюють інші програми. |

- [x] **Step 1: Write failing tests:** 27 unique terms; a special building shows its term; a landmark shows the info of its district; a building with `projects: 3` has the row `Усередині проєктів` with `3`; both groups are in the glossary and work with the keyboard and in a low window.
- [x] **Step 2: Run, see them fail. Step 3: Implement. Step 4: Green.**
- [x] **Step 5: Commit** `feat: names for special places`

---

### Task 8: Walk through and release 0.3.0

- [ ] **Step 1: The user checks on the real computer, before a rebuild**
  - [ ] Nothing moved after the update; special places are there, smaller.
- [ ] **Step 2: Then `Перебудувати місто` and check**
  - [ ] Special places are easy to find from above, and most buildings are still ordinary.
  - [ ] The workshops are really the user's projects. Which folder is the museum?
  - [ ] Hover five special places: does the name fit the folder? Write down every wrong one.
  - [ ] Moving the camera is smooth with shadows on. If not: shadow map 2048, then trees without shadows.
- [ ] **Step 3: Fix wrong matches only in `config.ts`,** with a test for each.
- [ ] **Step 4: Review** the branch with superpowers:requesting-code-review against this plan, especially Review Focus. Show the findings and stop.
- [ ] **Step 5: Docs and release.** New picture in the README from a made-up city, changelog `0.3.0` with the note that a rebuild gives special places their full size, version `0.3.0`, commit `chore: release 0.3.0`, open a pull request into `main` and stop. After the merge and a clear yes from the user, tag `v0.3.0` and show the release.

## Not in this stage

Seasons, weather, night and lit windows (stage 4); USB islands (5); people, cranes, ivy (6); entering buildings and the installer (7).
