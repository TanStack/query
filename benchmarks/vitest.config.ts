import codspeed from '@codspeed/vitest-plugin'
import { defineConfig } from 'vitest/config'

process.env.NODE_ENV = 'production'

export default defineConfig({
  plugins: [codspeed()],
  test: {
    watch: false,
    // Without a `window`, Query behaves like on a server.
    environment: 'jsdom',
    setupFiles: ['./setup.ts'],
    execArgv: [
      // Collect garbage only when CodSpeed or a benchmark asks for it.
      '--expose-gc',
      '--initial-old-space-size=512',
      // V8's background threads also use the heap.
      '--single-threaded',
      // V8 decides by the time it took what to compact, and it returns unused
      // pages from a timer.
      '--no-compact',
      '--memory-pool-timeout=0',
      // Compile Node's own functions while CodSpeed warms up, not in the
      // measured call.
      '--invocation-count-for-feedback-allocation=4',
    ],
    // Load the packages like an app does. Vite would turn every use of an import
    // into a property access.
    server: { deps: { external: [/\/packages\//] } },
  },
})
