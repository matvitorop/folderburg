import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  // Tests do not depend on each other. With one worker this only lets --shard split a file.
  fullyParallel: true
})
