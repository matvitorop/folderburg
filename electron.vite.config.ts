import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  // Sandbox вимагає CommonJS у preload.
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: {}
})
