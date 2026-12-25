import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Runs only the oracle files. The package's own Vitest config runs the other tests, with coverage
// and typechecking; the oracles need neither.
export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: ['@tanstack/custom-condition'],
  },
  test: {
    name: '@tanstack/react-query oracles',
    include: ['src/**/*.oracle.test.tsx'],
    environment: 'jsdom',
    setupFiles: ['test-setup.ts'],
    watch: false,
    restoreMocks: true,
    // CI tries more random histories than a local run.
    env: {
      ORACLE_RUNS_MULTIPLIER:
        process.env.ORACLE_RUNS_MULTIPLIER ?? (process.env.CI ? '5' : '1'),
    },
  },
})
