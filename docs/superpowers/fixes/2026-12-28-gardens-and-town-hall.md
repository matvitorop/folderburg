# Fix: a town hall in the center, fewer gardens

Found by the user on a real computer, stage 3. The code follows the plan; the rules of the plan were wrong. Update these rules in `docs/superpowers/plans/2026-12-28-folderburg-stage-3.md` too.

**Problems**
- The town hall can stand at the very edge of the city: its place was random.
- 83 gardens and 62 garden landmarks. Whole districts are identical gardens: pictures of programs and games (`Steam\userdata\…\screenshots`) count as photos, every subfolder of a photo folder is a garden again, and all gardens have the same size and look.
- Large lots of small folders leave much empty land.

Saved places do not move. The new rules for places and sizes work after `Перебудувати місто`; the new rules for recognition work at once.

## 1. The town hall stands in the middle of its bank

In `src/core/land.ts`, `divide()` cuts land in two and gives the first piece to the first group. When one of the groups contains the town hall, try both ways: the share for the first group on one side of the cut or on the other. Take the one where the piece with the town hall contains the center of the bank, or is nearer to it. The center is `centerOf` of the bank outline in the plan. Nothing else changes, and cities without a town hall stay the same.

Checked on 150 random cities. Distance from the center of the bank, where 0 is the center and 1 is the edge: median 0.98 before, 0.40 after; 90% of cities under 0.80. No overlaps, nothing in the water.

Test: over 60 cities the median is at most 0.5 and 90% are at most 0.9.

## 2. Gardens, cinemas, concert halls, libraries and warehouses are only for personal files

Rule 12 (by content) does not apply when the folder or any folder above it:
- is `Windows`, `Program Files`, `Program Files (x86)`, `ProgramData`, `AppData`, `node_modules`, or starts with a dot;
- is `Steam`, `steamapps` or another game folder of rule 4;
- is an own project (`hasGit`);
- directly contains a `.dll` file. The scanner sets `hasLibrary: boolean` on `FolderNode` from the file names. The known desktop and downloads folders do not count.

Tests: screenshots in `D:\Steam\userdata\1\760\remote\2\screenshots`, icons in a program outside `Program Files`, textures in an own project → no garden; `D:\Photos\2024` → garden.

## 3. Not more than two of a kind in one folder

- Among the direct subfolders of one folder only the two largest of each content kind are special. The others are ordinary houses.
- A district gets no landmark if a district above it already has a landmark of the same kind.
- Own projects and games are not limited.

Tests: a photo folder with 40 photo subfolders gives one garden landmark, two gardens and 38 houses; 40 games give 40 attractions.

## 4. The size of a special place follows the size of the folder

`footprintOf(special, bytes, config)`: under 100 MB × 0.6, under 2 GB × 0.8, otherwise × 1. The town hall, the market, the museum, the fortress and the landmarks are always × 1. Models are scaled as a whole, as they are now.

Places by name of rules 6–10 (fortress, station, post, factory, recycling) need at least 50 MB, otherwise they are ordinary houses.

## 5. Three gardens instead of one

Chosen by `hashOf(id)`, within the same footprint: the present one with a greenhouse; an orchard with rows of round trees and a path; a park garden with a pond, a pavilion and a hedge. Ground colors `#a9c777`, `#b7cc84`, `#9dbf72`.

## Done when

- `typecheck`, `test` and `e2e` are green; old tests changed only where a rule above changes them, with a list in the report.
- After a rebuild on the user's computer show a table: every kind of special place, how many before and how many after. **Numbers only, no paths.**
- One commit per section, then stop. Do not start the review or the release.
