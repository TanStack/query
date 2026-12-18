import { defineConfig } from 'vitest/config'

// Runs only the oracle files. The package's own Vitest config runs the unit
// tests in jsdom with typechecking; the oracles need neither.
export default defineConfig({
  resolve: {
    conditions: ['@tanstack/custom-condition'],
  },
  test: {
    name: '@tanstack/query-core oracles',
    include: ['src/**/*.oracle.ts'],
    environment: 'node',
    watch: false,
  },
})
