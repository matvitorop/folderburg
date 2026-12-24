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
