import { getHeapCodeStatistics, getHeapStatistics } from 'node:v8'
import { notifyManager } from '@tanstack/query-core'
import { test } from 'vitest'

// Time only passes in `flushMicrotasks`, so that every run does the same work.
let now = Date.UTC(2026, 0, 1)
Date.now = () => now
notifyManager.setScheduler(queueMicrotask)

// CodSpeed collects garbage right before it measures, but V8 can leave a part of
// that work to later allocations, which would be measured. Reading these
// statistics makes V8 complete it.
// Not needed after https://github.com/CodSpeedHQ/codspeed-node/pull/130.
const { gc } = globalThis
globalThis.gc = (() => {
  gc!()
  getHeapCodeStatistics()
}) as NodeJS.GCFunction

/**
 * Waits until all promises have settled and all notifications have arrived. It
 * does not wait for the event loop, so no timer fires during a benchmark.
 */
export function flushMicrotasks() {
  now++
  return new Promise<void>((resolve) => process.nextTick(resolve))
}

interface Workload {
  /** The measured part. */
  run: () => unknown
  /** Throws if `run` did not do what the benchmark claims to measure. */
  verify: () => void
}

/**
 * CodSpeed calls `run` seven times to warm up and measures the eighth call.
 * `prepare` creates new state before each of them and is not measured.
 */
export function benchmark(
  name: string,
  prepare: () => Workload | Promise<Workload>,
) {
  test(name, async ({ bench }) => {
    let workload!: Workload

    await bench(
      name,
      {
        async beforeEach() {
          workload = await prepare()
          await flushMicrotasks()
        },
      },
      // CodSpeed only awaits functions that are declared as `async`.
      async () => {
        await workload.run()
        await flushMicrotasks()
      },
      // Only for local runs: as many calls as with CodSpeed
    ).run({ iterations: 8, time: 0, warmup: false })

    workload.verify()
  })
}

/**
 * Measures the memory that is still in use after `run`. CodSpeed only sees
 * memory from `malloc`, which V8 does not use for JavaScript objects. The
 * measured part therefore allocates a buffer that is as large as they are.
 *
 * V8 collects new objects all the time, but the whole heap only rarely. With
 * `minor`, the result includes garbage that has to wait for the latter.
 */
export function memoryBenchmark(
  name: string,
  prepare: () => Workload | Promise<Workload>,
  gcType: 'major' | 'minor' = 'major',
) {
  benchmark(name, async () => {
    const { run, verify } = await prepare()
    await flushMicrotasks()

    globalThis.gc!()
    const before = getHeapStatistics().used_heap_size
    await run()
    await flushMicrotasks()
    if (gcType === 'minor') {
      // What survives two of them is old and waits for a major one.
      gc!({ type: 'minor' })
      gc!({ type: 'minor' })
    } else {
      globalThis.gc!()
    }
    const size = getHeapStatistics().used_heap_size - before

    return { run: () => Buffer.allocUnsafeSlow(size), verify }
  })
}
