import codspeed from '@codspeed/vitest-plugin'
import { defineConfig } from 'vitest/config'

// CodSpeed sets both: `memory` or, for the simulation, `instrumentation`.
const mode = process.env.CODSPEED_ENV && process.env.CODSPEED_RUNNER_MODE

const flags = [
  // Collect all garbage only when CodSpeed or a benchmark asks for it.
  '--initial-old-space-size=512',
  // V8 measures how fast it compacts memory to decide what to compact next, and
  // it returns unused pages from a timer. A result must not depend on the clock.
  '--no-compact',
  '--memory-pool-timeout=0',
  ...(mode === 'memory'
    ? [
        // The default collector allocates a varying amount for its own bookkeeping.
        '--minor-ms',
        // Neither compile a function again nor start to mark objects in the
        // measured call.
        '--no-flush-bytecode',
        '--no-incremental-marking',
      ]
    : [
        // `--always-sparkplug` skips Node's own functions. Compile them while
        // CodSpeed warms up, not in the measured call.
        '--invocation-count-for-feedback-allocation=4',
      ]),
]

process.env.NODE_ENV = 'production'

export default defineConfig({
  plugins: [codspeed()],
  test: {
    name: '@benchmarks/query',
    watch: false,
    // Every file gets its own process, one after the other.
    fileParallelism: false,
    isolate: true,
    execArgv: mode ? flags : [],
    // One test calls its benchmark eight times, about 50 times slower than usual.
    testTimeout: 300_000,
    server: {
      // Load the packages like an app does. Vite would turn every use of an
      // import into a property access.
      deps: { external: [/packages\/(query-core|react-query)\/build/] },
    },
    benchmark: {
      include: [
        `${!mode ? '*' : mode === 'memory' ? 'memory' : 'cpu'}/**/*.bench.{ts,tsx}`,
      ],
    },
  },
})
