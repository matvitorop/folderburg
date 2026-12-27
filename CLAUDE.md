# Folderburg
A local Windows app that shows the computer's folders as a 3D city.
Spec: docs/superpowers/specs/2026-12-22-disk-city-design.md

## Unbreakable rules
- User files are read-only, and we read only names and metadata. No write operations outside userData.
- src/core: pure functions without electron, node, three or the current time.
- Thresholds live only in src/shared/config.ts.
- The window is isolated: contextIsolation, sandbox, no nodeIntegration.
- Only made-up paths in tests and screenshots.
- Places are stable: nothing in a saved design moves except on an explicit rebuild.

## Language
- Code, comments, test names, docs and commits are in English.
- UI text is in Ukrainian.
- Reply to the user in Ukrainian.
- If a plan has Ukrainian test names, translate them.

## Commands
npm run dev | npm run typecheck | npm test | npm run e2e

## Done means
typecheck, test and e2e are green; scene changes are checked with a screenshot.
Every user-visible change gets a line in CHANGELOG.md under Unreleased.
