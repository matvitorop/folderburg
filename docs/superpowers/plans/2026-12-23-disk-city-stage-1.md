# Місто з диска, етап 1 «Сірі кубики»: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Програма відкривається з ярлика у власному вікні, сканує всі постійні диски й показує їх як одне 3D-місто з простих блоків, з вікном інформації при наведенні.

**Architecture:** Фоновий потік сканує диски й чистими функціями з `src/core` перетворює дерево папок на опис міста. Головний процес Electron зберігає опис і передає його ізольованій сцені через preload. Сцена на Three.js лише малює.

**Tech Stack:** Electron 45, electron-vite 6, Vite 8, TypeScript 7, Three.js 0.188, d3-hierarchy, Vitest 5, Playwright 1.66. Збірка, `?nodeWorker`, sandbox-preload і запуск Playwright у цій комбінації перевірені на порожньому проєкті 2026-12-23 (Linux); на Windows це підтвердить Task 1.

**Spec:** `docs/superpowers/specs/2026-12-22-disk-city-design.md`

## Що далі

Це перший із шести планів, по одному на етап специфікації. Наступні пишуться після того, як попередній етап видно на реальному диску, бо пороги доведеться підбирати на око.

| Етап | Додає до цього плану |
|---|---|
| 2. Карта | стабільні ділянки замість treemap, вулиці, річка, море, острови флешок, «Перебудувати місто» |
| 3. Сенс | правила типів, моделі будинків |
| 4. Життя | люди, вікна, плющ, крани |
| 5. Небо | час доби, погода |
| 6. Глибина й вітрина | вхід у будинок, інсталятор, вебдемо |

В етапі 1 **свідомо немає** флешок, типів і стабільності між запусками.

## Global Constraints

- Програма ніколи не змінює, не переміщує й не видаляє файли користувача. Писати можна лише в `app.getPath('userData')`; ярлик створює окремий скрипт.
- Сканер читає лише імена й метадані. Вміст файлів не відкривається ніколи.
- За символьними посиланнями та junction не переходимо. Права адміністратора не потрібні.
- Вікно: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Локального сервера немає.
- `src/core` не імпортує `electron`, `node:*`, `three` і не читає поточний час. Однаковий вхід дає однаковий вихід.
- Усі числові пороги лежать у `src/shared/config.ts`.
- Тексти інтерфейсу українською. Імена папок вставляються лише через `textContent`.
- TypeScript `strict` і `noUncheckedIndexedAccess`; `any` заборонено.
- У тестах, скриншотах і репозиторії лише вигадані шляхи.
- Основна платформа Windows. Команди нижче для PowerShell.

## Review Focus

1. Збережене місто пошкоджене або від старої версії: програма мовчки сканує заново. → Task 6
2. Програму закрили посеред сканування: вона закривається одразу, старе збережене місто ціле. → Task 6
3. Папка з тисячами порожніх підпапок: місто не заповнюється порожніми будинками. → Task 4
4. Диск зник посеред сканування: інші диски видно, програма не падає. → Task 6
5. Дати файлів неможливі (1601 чи майбутнє): у вікні «невідомо», а не нісенітниця. → Task 8

## File Structure

| Файл | Відповідальність |
|---|---|
| `src/shared/types.ts` | спільні типи |
| `src/shared/config.ts` | усі пороги |
| `src/shared/api.ts` | контракт між вікном і головним процесом |
| `src/main/index.ts` | життєвий цикл, одна копія програми, IPC |
| `src/main/volumes.ts` | список дисків |
| `src/main/scan/scanVolume.ts` | обхід одного диска |
| `src/main/scan/worker.ts` | фоновий потік: сканування і побудова міста |
| `src/main/cityStore.ts` | збереження міста |
| `src/preload/index.ts` | міст `window.cityApi` |
| `src/core/split.ts` | що стає будинком, а що кварталом |
| `src/core/layout.ts` | координати й розміри |
| `src/core/buildCity.ts` | з'єднує поділ і розкладку |
| `src/renderer/main.ts` | запуск сцени, стани екрана |
| `src/renderer/cityScene.ts` | Three.js: блоки, камера, пошук під курсором |
| `src/renderer/infoPanel.ts`, `format.ts` | вікно інформації, форматування |
| `scripts/create-shortcut.ps1` | тимчасовий ярлик |
| `tests/**`, `e2e/**` | Vitest, Playwright |

---

### Task 1: Вікно програми

**Files:**
- Create: `package.json`, `tsconfig.json`, `electron.vite.config.ts`, `playwright.config.ts`, `.gitignore`, `CLAUDE.md`, `src/main/index.ts`, `src/main/env.d.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/renderer/index.html`, `src/renderer/main.ts`
- Test: `e2e/window.spec.ts`

**Interfaces:**
- Produces: npm-скрипти `dev` (`electron-vite dev`), `build` (`electron-vite build`), `typecheck` (`tsc`), `test` (`vitest run --dir tests --passWithNoTests`), `e2e` (`npm run build && playwright test`); `window.cityApi: CityApi`.

- [x] **Step 1: Створити проєкт**

Тека проєкту називається `disk-city`; специфікація і цей план уже лежать у `docs/superpowers/specs` та `docs/superpowers/plans`.

```powershell
git init
npm init -y
npm i three d3-hierarchy
npm i -D electron electron-vite vite typescript vitest @playwright/test @types/node @types/three @types/d3-hierarchy
```

У `package.json`: `"name": "disk-city"`, `"private": true`, `"type": "module"`, `"main": "out/main/index.js"` і скрипти вище. `.gitignore`: `node_modules`, `out`, `test-results`, `playwright-report`. `playwright.config.ts`: `testDir: 'e2e'`, `workers: 1`.

`electron.vite.config.ts` (sandbox вимагає CommonJS у preload):

```ts
import { defineConfig } from 'electron-vite'
export default defineConfig({
  main: {},
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: {}
})
```

`tsconfig.json`: `target` ES2023, `module` ESNext, `moduleResolution` bundler, `strict`, `noUncheckedIndexedAccess`, `skipLibCheck`, `noEmit`, `lib` ES2023 + DOM + DOM.Iterable, `types: ["node"]`, `include: ["src","tests","e2e","*.config.ts"]`. `src/main/env.d.ts`: `/// <reference types="electron-vite/node" />`.

- [x] **Step 2: Записати `CLAUDE.md`**

```markdown
# Місто з диска
Локальна програма для Windows: показує папки комп'ютера як 3D-місто.
Специфікація: docs/superpowers/specs/2026-12-22-disk-city-design.md

## Незламні правила
- Файли користувача лише читаємо, і лише імена та метадані. Жодних операцій запису поза userData.
- src/core: чисті функції без electron, node, three і поточного часу.
- Пороги лише в src/shared/config.ts.
- Вікно ізольоване: contextIsolation, sandbox, без nodeIntegration.
- У тестах і скриншотах лише вигадані шляхи.

## Команди
npm run dev | npm run typecheck | npm test | npm run e2e

## Готово означає
typecheck, test і e2e зелені; зміни у сцені перевірені скриншотом.
```

- [x] **Step 3: Написати тест, що падає**

```ts
import { _electron, expect, test } from '@playwright/test'

test('відкривається ізольоване вікно', async () => {
  const app = await _electron.launch({ args: ['.'] })
  const page = await app.firstWindow()
  await expect(page).toHaveTitle('Місто з диска')
  expect(await page.evaluate(() => typeof window.cityApi)).toBe('object')
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')
  await app.close()
})
```

- [x] **Step 4: Переконатися, що падає**

Run: `npm run e2e`. Expected: FAIL, немає вхідного файлу `src/main/index.ts`.

- [x] **Step 5: Реалізувати вікно**

`src/shared/api.ts` поки містить `export interface CityApi {}` і `declare global { interface Window { cityApi: CityApi } }`. Preload відкриває порожній об'єкт через `contextBridge.exposeInMainWorld('cityApi', …)`.

`src/main/index.ts`: `app.requestSingleInstanceLock()`; без замка програма завершується, а подія `second-instance` розгортає і фокусує наявне вікно. Вікно 1400×900, без меню, з прапорцями з Global Constraints. У розробці завантажує `process.env.ELECTRON_RENDERER_URL`, інакше `../renderer/index.html`. `setWindowOpenHandler` і `will-navigate` забороняють переходи. Програма завершується, коли вікно закрите.

- [x] **Step 6: Перевірити**

Run: `npm run typecheck; npm run e2e`. Expected: без помилок, 1 passed.

- [x] **Step 7: Commit** `git add -A; git commit -m "feat: isolated application window"`

---

### Task 2: Сканер диска

**Files:**
- Create: `src/shared/types.ts`, `src/shared/config.ts`, `src/main/scan/scanVolume.ts`
- Test: `tests/scanVolume.test.ts`

**Interfaces:**
- Produces (`types.ts`):

```ts
export interface BigFile { name: string; size: number; createdMs: number; modifiedMs: number }
export interface FolderNode {
  name: string
  path: string
  size: number        // байти, рекурсивно
  fileCount: number   // рекурсивно
  ownSize: number     // файли просто в папці, без bigFiles
  ownFileCount: number
  bigFiles: BigFile[] // файли просто в папці, понад config.towerBytes
  createdMs: number
  modifiedMs: number  // найновіший файл усередині; якщо файлів немає, дата самої папки
  denied: boolean
  children: FolderNode[]
}
```

- Produces (`config.ts`): `export const config = { towerBytes: 5 * 1024 ** 3, … }`; тип `Config = typeof config`. Наступні задачі додають свої поля.
- Produces (`scanVolume.ts`):

```ts
export interface ScanFs {
  readdirSync(path: string): Dirent[]
  lstatSync(path: string): Stats
}
export function scanVolume(root: string, options?: {
  fs?: ScanFs
  towerBytes?: number
  onProgress?: (folders: number, files: number) => void  // кожні 1000 папок
}): FolderNode
```

- [x] **Step 1: Написати тести, що падають**

Кожен тест будує дерево в `mkdtempSync(join(tmpdir(), 'disk-city-'))` і прибирає його після себе.

| Тест | Перевірка |
|---|---|
| `рахує розмір і кількість рекурсивно` | `a.txt` 10 байтів і `sub/b.txt` 5: `size` 15, `fileCount` 2, `ownSize` 10, `ownFileCount` 1 |
| `не переходить за junction` | `symlinkSync(root, join(root,'loop'),'junction')`: завершується, `children` порожній, `fileCount` 0 |
| `тека OneDrive не вважається посиланням` | підмінений `readdirSync` позначає `OneDrive` як посилання, а `lstat` бачить теку: тека порахована |
| `папка без доступу не зупиняє сканування` | підмінений `readdirSync` кидає `EPERM` для `secret`: `secret.denied === true`, сусідня папка порахована |
| `файл, що зник, пропускається` | підмінений `lstatSync` кидає `ENOENT` для одного файлу: решта порахована, `fileCount` без нього |
| `великий файл потрапляє в bigFiles` | `towerBytes: 8`, файл 10 байтів: `bigFiles.length` 1, `ownSize` 0, `size` 10 |
| `modifiedMs береться з найновішого файлу` | `utimesSync` у вкладеному файлі: корінь має саме цю дату |
| `нічого не змінює` | список шляхів, розмірів і `mtimeMs` до й після однаковий |

Недоступний корінь диска теж не кидає помилку, а повертає вузол із `denied: true`; додати таку перевірку до третього тесту.

- [x] **Step 2: Переконатися, що падають.** Run: `npm test`. Expected: FAIL, модуль `scanVolume` не знайдено.

- [x] **Step 3: Реалізувати `scanVolume`**

Синхронні виклики, бо код працює у фоновому потоці. `readdirSync` з `withFileTypes: true`. `lstatSync` викликається для кожного запису, і саме він визначає тип: посилання (`isSymbolicLink()`) пропускаються. `Dirent` для цього не годиться, бо у Windows називає посиланням теку OneDrive. Дати: `birthtimeMs` і `mtimeMs`. Файл `scanVolume.ts` імпортує з `node:fs` лише `readdirSync` і `lstatSync`.

- [x] **Step 4: Перевірити.** Run: `npm test`. Expected: 8 passed.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: read-only volume scanner"`

---

### Task 3: Список дисків

**Files:**
- Create: `src/main/volumes.ts`
- Modify: `src/shared/types.ts`
- Test: `tests/volumes.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Volume { id: string; root: string; label: string; kind: 'fixed' | 'removable' }
export function parseVolumes(json: string): Volume[]
export function listVolumes(): Promise<Volume[]>
```

- [x] **Step 1: Написати тести, що падають**

```ts
test('читає масив і відкидає зайве', () => {
  const json = JSON.stringify([
    { DeviceID: 'C:', DriveType: 3, VolumeName: 'Система', VolumeSerialNumber: 'AAAA1111' },
    { DeviceID: 'D:', DriveType: 3, VolumeName: '', VolumeSerialNumber: 'BBBB2222' },
    { DeviceID: 'E:', DriveType: 2, VolumeName: 'USB', VolumeSerialNumber: 'CCCC3333' },
    { DeviceID: 'F:', DriveType: 2, VolumeName: null, VolumeSerialNumber: null }, // порожній картридер
    { DeviceID: 'Z:', DriveType: 4, VolumeName: 'NAS', VolumeSerialNumber: 'DDDD4444' }
  ])
  expect(parseVolumes(json)).toEqual([
    { id: 'AAAA1111', root: 'C:\\', label: 'Система (C:)', kind: 'fixed' },
    { id: 'BBBB2222', root: 'D:\\', label: 'Диск D:', kind: 'fixed' },
    { id: 'CCCC3333', root: 'E:\\', label: 'USB (E:)', kind: 'removable' }
  ])
})
test('один диск приходить об’єктом, а не масивом', () => {
  const json = JSON.stringify({ DeviceID: 'C:', DriveType: 3, VolumeName: '', VolumeSerialNumber: 'A' })
  expect(parseVolumes(json)).toHaveLength(1)
})
test('порожня відповідь дає порожній список', () => {
  expect(parseVolumes('')).toEqual([])
})
```

- [x] **Step 2: Переконатися, що падають.** Run: `npm test`. Expected: FAIL, модуль `volumes` не знайдено.

- [x] **Step 3: Реалізувати**

`listVolumes` викликає `execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true })`:

```powershell
[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,DriveType,VolumeName,VolumeSerialNumber | ConvertTo-Json -Compress
```

Якщо виклик не вдався або список порожній, повертає один диск із `process.env.SystemDrive ?? 'C:'`, де `id` дорівнює літері.

- [x] **Step 4: Перевірити.** Run: `npm test`. Expected: 13 passed.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: list local volumes"`

---

### Task 4: Поділ на квартали й будинки

**Files:**
- Create: `src/core/split.ts`
- Modify: `src/shared/types.ts`, `src/shared/config.ts`
- Test: `tests/split.test.ts`

**Interfaces:**
- Consumes: `FolderNode`, `Volume`, `Config`.
- Produces:

```ts
export interface PlaceInfo {
  name: string; path: string; size: number; fileCount: number
  createdMs: number; modifiedMs: number; denied: boolean
}
export type BuildingKind = 'folder' | 'loose' | 'tower' | 'merged'
export type Plot =
  | { type: 'district'; id: string; info: PlaceInfo; children: Plot[] }
  | { type: 'building'; id: string; kind: BuildingKind; info: PlaceInfo }
export interface ScannedVolume { volume: Volume; tree: FolderNode }

export function allocateQuotas(sizes: number[], total: number, min: number): number[]
export function isAtomic(node: FolderNode, volumeRoot: string): boolean
export function splitVolume(scanned: ScannedVolume, quota: number, config: Config): Plot
```

- `config`: `maxBuildings: 3000`, `minBuildingsPerVolume: 150`, `maxChildren: 60`.
- `id`: `volume.id + '|' + path`; для спільних будинків додається `'|loose'` або `'|merged'`.

- [x] **Step 1: Написати тести, що падають**

| Тест | Перевірка |
|---|---|
| `квоти` | `allocateQuotas([900, 100], 3000, 150)` → `[2580, 420]`; `([5], 3000, 150)` → `[3000]`; `([0, 0], 3000, 150)` → `[150, 150]` |
| `ділить найбільшу папку першою` | корінь з `big` (100, дві підпапки) і `small` (10, дві підпапки), квота 3: `big` є `district`, `small` є `building` |
| `зупиняється на квоті` | дерево на 5000 папок, квота 200: будинків від 200 до 262 |
| `не ділить технічні папки` | `node_modules`, `.git`, `C:\Windows` і папка в `steamapps\common` лишаються будинками навіть за великої квоти; `D:\Windows` теж, але `C:\Users\Windows` ділиться |
| `вільні файли стають одним будинком` | розбита папка з `ownFileCount` 7: один `loose` з `fileCount` 7 і назвою `Файли в «docs»` |
| `великий файл стає вежею` | `bigFiles` з одним файлом: один `tower` з його назвою і розміром |
| `зайві підпапки об’єднуються` | 100 підпапок різного розміру: 59 найбільших окремо й один `merged` з назвою `Ще папок: 41`, розмір якого є сумою решти |
| `тисячі порожніх підпапок` | 5000 підпапок розміром 0: батьківська папка лишається одним будинком |
| `розміри зберігаються` | сума `info.size` будинків дорівнює `tree.size` |
| `однаковий результат` | два виклики дають однаковий JSON |

- [x] **Step 2: Переконатися, що падають.** Run: `npm test`. Expected: FAIL, модуль `split` не знайдено.

- [x] **Step 3: Реалізувати**

`allocateQuotas`: кожен диск отримує `min`, залишок `total - n * min` ділиться пропорційно розміру з округленням униз. Якщо сума розмірів 0 або залишок від'ємний, лише `min`.

`splitVolume`:
1. Корінь завжди `district` з `info.name = volume.label`; його вміст розкладається одразу.
2. Розкладання папки дає: `loose` (якщо `ownFileCount > 0`), `tower` для кожного з `bigFiles`, будинок для кожної підпапки. Понад `maxChildren` підпапок: лишаються `maxChildren - 1` найбільших, решта йде в один `merged`.
3. Поки будинків менше за `quota`, береться найбільший за `size` будинок виду `folder`, який можна ділити, і замінюється на `district` зі своїм вмістом.
4. Ділити можна, якщо `size > 0`, папка не `denied`, не `isAtomic` і має підпапки або `bigFiles`.
5. За однакового розміру першим іде менший шлях; порівняння рядків через `<`, а не `localeCompare`.

Дати `loose` і `merged`: `modifiedMs` найновіша, `createdMs` найстаріша з того, що до них увійшло; для `loose` беруться дати батьківської папки. `isAtomic` порівнює назви без урахування регістру.

- [x] **Step 4: Перевірити.** Run: `npm test`. Expected: 23 passed.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: split folders into districts and buildings"`

---

### Task 5: Розкладка міста

**Files:**
- Create: `src/core/layout.ts`, `src/core/buildCity.ts`
- Modify: `src/shared/types.ts`, `src/shared/config.ts`
- Test: `tests/buildCity.test.ts`

**Interfaces:**
- Consumes: `Plot`, `ScannedVolume`, `allocateQuotas`, `splitVolume`.
- Produces:

```ts
export interface Rect { x: number; z: number; width: number; depth: number } // x, z: кут із найменшими координатами
export interface District { id: string; level: number; rect: Rect; info: PlaceInfo } // level 0: диск
export interface Building { id: string; kind: BuildingKind; rect: Rect; height: number; info: PlaceInfo }
export interface City { side: number; districts: District[]; buildings: Building[] }

export function heightFor(bytes: number): number
export function footprintWeight(bytes: number): number
export function layoutCity(volumes: Plot[], config: Config): City
export function buildCity(scanned: ScannedVolume[], config: Config): City
```

- `config`: `streetWidths: [12, 6, 3]` (далі 1), `minBuildingSide: 1`, `maxBuildingSide: 24`.

- [x] **Step 1: Написати тести, що падають**

Допоміжна функція `makeTree(count: number): FolderNode` будує вигадане вкладене дерево з генератором випадкових чисел і сталим зерном.

| Тест | Перевірка |
|---|---|
| `висота логарифмічна` | `heightFor(0)` → 1; `heightFor(1024 ** 2)` → 3; `heightFor(100 * 1024 ** 3)` від 30 до 40 |
| `будинки не перетинаються і лежать у своїх кварталах` | два диски по 1500 папок: жодна пара прямокутників не перетинається; кожен будинок усередині квартала рівня 0 свого диска |
| `жоден будинок не зникає` | дерево на 3000 папок і глибину понад 9: усі сторони від 1 до 24 |
| `дисків стільки, скільки прийшло` | два диски: два квартали з `level === 0` |
| `порожній комп’ютер` | `buildCity([], config)` і один диск без файлів і папок → `{ side: 0, districts: [], buildings: [] }` |
| `однаковий результат` | два виклики дають однаковий JSON |

- [x] **Step 2: Переконатися, що падають.** Run: `npm test`. Expected: FAIL, модуль `buildCity` не знайдено.

- [x] **Step 3: Реалізувати**

- `heightFor = 1 + 2 * log2(1 + bytes / MiB)`; `footprintWeight = 1 + log2(1 + bytes / MiB) / 4`.
- `layoutCity`: `treemap` з `d3-hierarchy`, вага листка `footprintWeight(info.size)`, `paddingOuter` і `paddingInner` з `streetWidths[level]`. Початкова сторона `sqrt(сума ваг) * 4`. Поки найменша сторона будинку менша за `minBuildingSide`, сторона карти множиться на 1.25 (не більш як 40 разів). Перевірено: 3000 листків потребують 10–12 повторів і менш як 25 мс.
- Квартал без жодного будинку (порожній диск) у місто не потрапляє.
- Ділянка, більша за `maxBuildingSide`, отримує будинок цього розміру по центру.
- `buildCity`: `allocateQuotas` за розмірами дисків, `splitVolume` для кожного, потім `layoutCity`.

- [x] **Step 4: Перевірити.** Run: `npm test; npm run typecheck`. Expected: 29 passed, без помилок типів.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: lay out the city"`

---

### Task 6: Фонове сканування і збережене місто

**Files:**
- Create: `src/main/scan/worker.ts`, `src/main/scan/scanAll.ts`, `src/main/cityStore.ts`
- Modify: `src/main/index.ts`, `src/preload/index.ts`, `src/shared/api.ts`, `src/shared/types.ts`
- Test: `tests/cityStore.test.ts`, `tests/scanAll.test.ts`, `e2e/scan.spec.ts`

**Interfaces:**
- Consumes: `listVolumes`, `scanVolume`, `buildCity`.
- Produces:

```ts
// types.ts
export interface CitySnapshot { version: 1; scannedAtMs: number; city: City }
export interface ScanProgress { volumeLabel: string; folders: number; files: number }
export type ScanStatus =
  | { state: 'scanning'; progress: ScanProgress | null }
  | { state: 'done' }
  | { state: 'failed' }

// scanAll.ts
export function scanAll(volumes: Volume[], options?: {
  scan?: typeof scanVolume
  onProgress?: (progress: ScanProgress) => void
}): City

// cityStore.ts
export function loadCity(file: string): Promise<CitySnapshot | null>
export function saveCity(file: string, snapshot: CitySnapshot): Promise<void>

// api.ts
export interface CityApi {
  getState(): Promise<{ snapshot: CitySnapshot | null; status: ScanStatus }>
  onSnapshot(callback: (snapshot: CitySnapshot) => void): () => void  // повертає відписку
  onStatus(callback: (status: ScanStatus) => void): () => void
}
```

- Змінні середовища лише для тестів: `DISK_CITY_ROOT` (єдиний «диск» із `label` «Тестовий диск») і `DISK_CITY_DATA` (тека замість `userData`).

- [x] **Step 1: Написати тести, що падають**

| Тест | Перевірка |
|---|---|
| `зберігає і читає` | `loadCity` повертає те, що записав `saveCity` |
| `немає файлу` | `null` |
| `пошкоджений файл` | вміст `{"version":1,"ci` → `null` |
| `інша версія` | `version: 0` → `null` |
| `диск зник` | `scan` кидає помилку для другого з двох дисків: у місті один квартал рівня 0, помилки немає |

`e2e/scan.spec.ts` створює тимчасову теку з `photos/a.jpg` і `docs/b.txt`, запускає програму зі змінними середовища і перевіряє:
1. `expect.poll(() => page.evaluate(async () => (await window.cityApi.getState()).status.state))` стає `done`;
2. у `snapshot.city.buildings` є шляхи обох папок;
3. другий запуск із тією ж `DISK_CITY_DATA`, але з `DISK_CITY_ROOT` на порожню теку, доходить до `failed`, а `snapshot` досі містить папки з першого запуску;
4. запуск і негайне `app.close()` завершується менш ніж за 5 секунд, а `city.json` далі читається як JSON.

- [x] **Step 2: Переконатися, що падають.** Run: `npm test`. Expected: FAIL, модулі `cityStore` і `scanAll` не знайдено.

- [x] **Step 3: Реалізувати**

- `saveCity` пише в `city.json.tmp` поруч і перейменовує.
- `scanAll` сканує диски по черзі. Диск, що кинув помилку або повернув корінь із `denied`, пропускається.
- `worker.ts` отримує `Volume[]` через `workerData`, викликає `scanAll` і надсилає `{ type: 'progress', progress }` та `{ type: 'city', city }`. Імпорт: `import createWorker from './scan/worker?nodeWorker'`.
- `index.ts` на старті завантажує збережене місто, запускає сканування дисків із `kind === 'fixed'`, після завершення зберігає знімок і надсилає його у вікно. Канали: `city:state`, `city:snapshot`, `city:status`. Порожнє місто не перезаписує збережене і дає статус `failed`. Помилка потоку теж дає `failed`, а збережене місто лишається. Під час виходу потік зупиняється через `terminate()`.

- [x] **Step 4: Перевірити.** Run: `npm test; npm run e2e`. Expected: 34 passed у Vitest, усі e2e зелені.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: background scan with saved city"`

---

### Task 7: 3D-сцена

**Files:**
- Create: `src/renderer/cityScene.ts`, `src/renderer/style.css`
- Modify: `src/renderer/main.ts`, `src/renderer/index.html`
- Test: `e2e/scene.spec.ts`

**Interfaces:**
- Consumes: `City`, `District`, `Building`, `window.cityApi`.
- Produces:

```ts
export type Place = { type: 'building'; building: Building } | { type: 'district'; district: District }
export interface CityScene {
  setCity(city: City): void
  pick(clientX: number, clientY: number): Place | null  // будинок, інакше найглибший квартал
  highlight(place: Place | null): void
  screenPointOf(id: string): { x: number; y: number } | null
  dispose(): void
}
export function createCityScene(canvas: HTMLCanvasElement): CityScene
```

- Коли задано `DISK_CITY_ROOT`, головний процес додає до адреси сторінки `?test=1`, і `main.ts` відкриває `window.cityScene = scene`. В інших випадках цього поля немає.

- [x] **Step 1: Написати тест, що падає**

```ts
test('місто видно, а наближення змінює картинку', async () => {
  // запуск із тимчасовою текою, як у scan.spec.ts
  await expect(page.locator('body')).toHaveAttribute('data-city', 'ready')
  const far = await page.screenshot({ path: 'test-results/city-far.png' })
  await page.mouse.move(700, 450)
  await page.mouse.wheel(0, -1500)
  await page.waitForTimeout(500)
  const near = await page.screenshot({ path: 'test-results/city-near.png' })
  expect(near.equals(far)).toBe(false)
})
test('без дисків пояснює, що сталося', async () => {
  // DISK_CITY_ROOT вказує на неіснуючу теку
  await expect(page.locator('#status')).toHaveText('Не вдалося знайти жодного диска')
})
```

- [x] **Step 2: Переконатися, що падає.** Run: `npm run e2e`. Expected: FAIL, `data-city` немає.

- [x] **Step 3: Реалізувати сцену**

- Будинки: один `InstancedMesh` з `BoxGeometry`. Квартали: другий `InstancedMesh` із плит товщиною 0.2, кожен рівень на 0.2 вище за попередній. Центр карти в точці (0, 0).
- Кольори: земля `#d9d4c7`, плити світлішають із рівнем, будинки `#8f959b`, вежі `#6f7f8f`, недоступні `#5a5a5a`, підсвічене `#e0a030`. Небо `#cfe3ee`.
- Світло: `HemisphereLight` і `DirectionalLight` без тіней.
- `MapControls`: наближення до курсора (`zoomToCursor`), нахил від 10° до 80° від вертикалі, відстань від 8 до 2 × `side`. Початкова камера бачить усе місто під 45°.
- Кадр малюється лише після руху камери, зміни міста, підсвічування або розміру вікна.
- `setCity` вдруге не чіпає камеру, якщо користувач уже її рухав, і звільняє попередню геометрію.

- [x] **Step 4: Реалізувати стани екрана в `main.ts`**

| Стан | Текст у `#status` |
|---|---|
| сканування, міста ще немає | `Досліджую Система (C:): 12 000 папок` |
| сканування, місто вже видно | `Оновлюю місто…` |
| готово | порожньо |
| помилка, місто є | `Не вдалося оновити. Показую попереднє місто` |
| жодного диска або порожнє місто | `Не вдалося знайти жодного диска` |

Перше намальоване місто ставить `document.body.dataset.city = 'ready'`.

- [x] **Step 5: Перевірити.** Run: `npm run e2e; npm run typecheck`. Expected: зелені. Відкрити обидва PNG з `test-results` і переконатися, що видно плити й блоки, а не порожній фон.

- [x] **Step 6: Commit** `git add -A; git commit -m "feat: 3D city scene"`

---

### Task 8: Вікно інформації

**Files:**
- Create: `src/renderer/format.ts`, `src/renderer/infoPanel.ts`
- Modify: `src/renderer/main.ts`, `src/renderer/style.css`, `src/shared/config.ts`
- Test: `tests/format.test.ts`, `e2e/hover.spec.ts`

**Interfaces:**
- Consumes: `CityScene.pick`, `CityScene.highlight`, `CityScene.screenPointOf`, `Place`.
- Produces:

```ts
export function formatBytes(bytes: number): string
export function formatDate(ms: number, nowMs: number): string
export function createInfoPanel(root: HTMLElement): {
  show(place: Place, x: number, y: number): void
  hide(): void
}
```

- [x] **Step 1: Написати тести, що падають**

```ts
test('розмір', () => {
  expect(formatBytes(0)).toBe('0 Б')
  expect(formatBytes(1536)).toBe('1,5 КБ')
  expect(formatBytes(9 * 1024 ** 3)).toBe('9 ГБ')
})
test('дата', () => {
  const now = new Date(2026, 11, 23).getTime()
  expect(formatDate(new Date(2025, 0, 5, 12).getTime(), now)).toBe('05.01.2025')
  expect(formatDate(new Date(1601, 0, 1).getTime(), now)).toBe('невідомо')
  expect(formatDate(0, now)).toBe('невідомо')
  expect(formatDate(now + 3 * 86_400_000, now)).toBe('невідомо')
  expect(formatDate(Number.NaN, now)).toBe('невідомо')
})
```

`e2e/hover.spec.ts`: тека з папкою `docs & <b>` на Linux/macOS і `docs & b` на Windows. Навести мишу на `screenPointOf(id)` цієї папки й перевірити, що `#info` видимий, містить точну назву, «Розмір», «Файлів», «Створено», «Змінено». Навести на небо в кутку вікна: `#info` прихований.

- [x] **Step 2: Переконатися, що падають.** Run: `npm test`. Expected: FAIL, модуль `format` не знайдено.

- [x] **Step 3: Реалізувати**

- Невідомою вважається дата до 1980 року, пізніша за `nowMs` більш як на добу, або не число.
- Рядки вікна: назва, тип, шлях, розмір, файлів, створено, змінено. Типи: `Диск`, `Район` (рівень 1), `Квартал` (глибше), `Будинок`, `Вежа: один великий файл`, `Спільний будинок`. Для `denied` додається `Немає доступу`.
- Пошук під курсором не частіше ніж раз на кадр. Під час перетягування камери вікно сховане. Вікно не виходить за межі екрана.

- [x] **Step 4: Перевірити.** Run: `npm test; npm run e2e`. Expected: 41 passed у Vitest, усі e2e зелені.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: hover info panel"`

---

### Task 9: Ярлик і перша прогулянка

**Files:**
- Create: `scripts/create-shortcut.ps1`, `README.md`
- Test: `tests/shortcut.test.ts`
- Modify: `package.json`, `src/shared/config.ts` (якщо підбираються пороги)

- [x] **Step 1: Написати `create-shortcut.ps1`**

Через `WScript.Shell` створює `Місто з диска.lnk` у `[Environment]::GetFolderPath('Desktop')` (так працює і з робочим столом в OneDrive). `TargetPath`: `node_modules\electron\dist\electron.exe`; `Arguments`: шлях проєкту в лапках; `WorkingDirectory`: проєкт. Файл зберегти в UTF-8 з BOM, інакше Windows PowerShell зіпсує кирилицю.

Скрипт npm: `"shortcut": "npm run build && powershell -NoProfile -ExecutionPolicy Bypass -File scripts/create-shortcut.ps1"`.

- [x] **Step 2: Перевірити ярлик**

Run: `npm run shortcut`. Подвійний клік відкриває вікно без консолі. Другий подвійний клік показує те саме вікно.

- [ ] **Step 3: Перевірити на справжньому комп'ютері (робить Матвій)**

- [ ] Усі постійні диски видно в одному місті.
- [ ] Під час сканування вікно не зависає.
- [ ] Місто схоже на місто, а не на 6 будинків.
- [ ] Рух камери плавний.
- [ ] Другий запуск показує місто одразу.

Записати в README час сканування, кількість папок і будинків. Якщо місто надто порожнє або щільне, змінювати лише `config.ts`.

- [x] **Step 4: Написати `README.md`**: що це, як запустити, команди, що програма лише читає імена й метадані. Без скриншотів справжнього диска.

- [x] **Step 5: Commit** `git add -A; git commit -m "feat: desktop shortcut and readme"`

## Відомі обмеження етапу 1

- Під час повторного сканування будинки можуть змінити місце. Це виправляє етап 2.
- Розміри системних папок неповні: частина їх закрита без прав адміністратора.
- USB-диски, які Windows вважає постійними, поки стоять серед звичайних дисків. Островами вони стають в етапі 2.
