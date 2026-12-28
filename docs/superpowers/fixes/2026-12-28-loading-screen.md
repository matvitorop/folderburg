# Addition to stage 3: a loading screen for the first start

Asked for by the user after the stage 3 plan was already in use. It is done before the release task of `docs/superpowers/plans/2026-12-28-folderburg-stage-3.md`. All global constraints of that plan apply.

**Goal:** On the first start, while there is no city yet, the user sees what is happening and how much is left.

**Files:** Create `src/renderer/loadingScreen.ts`, `tests/progress.test.ts`, `e2e/loading.spec.ts`. Modify `src/shared/types.ts`, `src/main/scan/scanVolume.ts`, `src/main/scan/scanAll.ts`, `src/main/volumes.ts`, `src/renderer/main.ts`, `src/renderer/index.html`, `src/renderer/style.css`, `e2e/scene.spec.ts`.

**Interfaces — Produces:**

```ts
// Volume gets: usedBytes: number   from fs.statfs: (blocks - bfree) * bsize; 0 if it fails
export interface ScanProgress {
  volumes: { label: string; state: 'waiting' | 'scanning' | 'done' }[]
  folders: number; files: number   // over all drives
  share: number                    // 0..0.99, never goes down
}
export function shareOf(scannedBytes: number, usedBytes: number, previous: number): number
```

The screen is shown only when there is no city to show: on the first start or when the saved city cannot be used. **A rebuild and a normal update never show it:** the old city stays on screen.

| Part | Content |
|---|---|
| Title | `Будуємо твоє місто` |
| Picture | a row of 24 simple houses in the palette of stage 3; a house rises for every 4% of `share`, a crane stands at the next one |
| Bar | `share`, with the text `42 %` |
| Drives | every drive with its state: waiting, `досліджую…`, ✓ |
| Counter | `128 400 папок · 1 204 000 файлів` |
| Note | `Перший раз це може тривати кілька хвилин. Далі місто з'являтиметься одразу.` |
| Privacy | `Читаю лише назви, розміри й дати. Вміст файлів не відкриваю.` |
| Failure | `Не вдалося знайти жодного диска` and the button `Спробувати ще раз`, which calls `cityApi.rebuild()` |
| Failure of the scan itself, when there are drives | `Не вдалося дослідити комп'ютер` and the same button |

- [x] **Step 1: Write failing tests.** `shareOf`: half of the bytes → 0.5; more bytes than used → 0.99; unknown size → grows slowly with the number of folders, never above 0.9; never less than `previous`. e2e: the first start shows the screen, then the city fades in and the screen is gone; the second start never shows it; a rebuild never shows it; a missing disk shows the failure and the button works after the folder is created; the counter is announced to screen readers at most every 10 seconds.
- [x] **Step 2: Run, see them fail. Step 3: Implement.** Plain HTML and CSS, not the 3D scene, so it is there at once. Hide the buttons that need a city. Progress messages at most 10 per second. With reduced motion houses appear without rising.
- [x] **Step 4: Run everything, look at a screenshot** at 40% and in a window 800 × 600.
- [x] **Step 5: Commit** `feat: loading screen for the first start`

## Check by hand

Close the app, rename `city.json` and `design.json` in `%APPDATA%\folderburg`, start the app and look at the screen, close it, delete the new files and rename the old ones back. The saved city must return unchanged.

Do not start the review or the release.
