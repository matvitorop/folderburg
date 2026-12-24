import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  // The sandbox requires CommonJS in preload.
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: {}
})
