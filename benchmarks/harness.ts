import { getHeapStatistics } from 'node:v8'
import { environmentManager, notifyManager } from '@tanstack/query-core'
import { test } from 'vitest'

// The same code has to do the same work in every run, so nothing may depend on
// the clock. Time stands still and timers never fire. Like real timers, they
// keep their callback in memory until they are cleared.
const now = Date.UTC(2026, 0, 1)
Date.now = () => now

const timers: Array<unknown> = []
const startTimer = (callback: unknown) => timers.push(callback)
const clearTimer = (id?: number) => {
  if (id) {
    timers[id - 1] = undefined
  }
}
// Not with `timeoutManager`: on a server, v6 only starts timers for a custom
// provider.
Object.assign(globalThis, {
  setTimeout: startTimer,
  clearTimeout: clearTimer,
  setInterval: startTimer,
  clearInterval: clearTimer,
})
notifyManager.setScheduler(queueMicrotask)
environmentManager.setIsServer(() => false)

export interface Workload {
  /** The measured part. */
  run: () => unknown
  /** Throws if `run` did not do what the benchmark claims to measure. */
  verify: () => void
  /** Ends subscriptions and roots, so that the next call starts fresh. */
  cleanup?: () => void
}

/**
 * Waits until all promises have settled and all notifications have arrived. It
 * does not wait for the event loop, where messages of Vitest could get into the
 * measurement.
 */
export const flushMicrotasks = () =>
  new Promise<void>((resolve) => process.nextTick(resolve))

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve))

/**
 * Registers a benchmark. CodSpeed calls it seven times to warm up and measures
 * the eighth call. `prepare` creates fresh state for every call. Like `verify`
 * and `cleanup`, it is not part of the measurement.
 */
export function benchmark(
  name: string,
  prepare: () => Workload | Promise<Workload>,
) {
  test(name, async ({ bench }) => {
    let workload: Workload | undefined
    let finished = false

    await bench(
      name,
      {
        async beforeEach() {
          finished = false
          await nextTurn()
          timers.length = 0
          workload = await prepare()
          await nextTurn()
        },
        afterEach() {
          // Vitest also calls this after an error, which `verify` would hide.
          if (finished) {
            workload!.verify()
            workload!.cleanup?.()
          }
          workload = undefined
        },
      },
      // CodSpeed only awaits functions that are declared as `async`.
      async () => {
        await workload!.run()
        await flushMicrotasks()
        finished = true
      },
      // Only for local runs. CodSpeed ignores these options.
    ).run({ warmupIterations: 7, iterations: 10, time: 500 })
  })
}

const usedHeapSize = () => getHeapStatistics().used_heap_size

/**
 * Registers a benchmark that measures the memory still in use after `run`.
 * CodSpeed only sees memory from `malloc`, which V8 does not use for JavaScript
 * objects. The buffer makes the size of these objects part of the peak that
 * CodSpeed reports.
 *
 * A `minor` garbage collection only frees young objects. Use it to find what
 * nothing needs any more, but only a full collection can free.
 */
export function memoryBenchmark(
  name: string,
  prepare: () => Workload | Promise<Workload>,
  collection: 'major' | 'minor' = 'major',
) {
  benchmark(name, async () => {
    const workload = await prepare()

    return {
      ...workload,
      async run() {
        const before = usedHeapSize()
        await workload.run()
        await flushMicrotasks()
        globalThis.gc?.({ type: collection })
        Buffer.allocUnsafeSlow(Math.max(0, usedHeapSize() - before))
      },
    }
  })
}
