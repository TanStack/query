type NotifyCallback = () => void

type NotifyFunction = (callback: () => void) => void

type BatchNotifyFunction = (callback: () => void) => void

type BatchCallsCallback<T extends Array<unknown>> = (...args: T) => void

type ScheduleFunction = (callback: () => void) => void

/**
 * Schedules the callback in a microtask with `queueMicrotask`, like the notify manager does by default.
 * Pass it to `notifyManager.setScheduler` to go back to the default behavior.
 * @param callback - The function to schedule in a microtask.
 */
export const defaultScheduler: ScheduleFunction = (callback) => {
  queueMicrotask(callback)
}

// The state lives in the module, so that bundlers can drop `notifyManager` with its setters from apps
// that only use `schedule`. The custom functions have no default values, because without the setters
// they always stay `undefined`, and bundlers drop the code that calls them as well.
export const queue = new Set<NotifyCallback>()
let notifyFn: NotifyFunction | undefined
let batchedFlush: NotifyCallback | undefined
let scheduleFn: ScheduleFunction | undefined

const flush = (): void => {
  queue.forEach((callback) => {
    queue.delete(callback)
    if (notifyFn) {
      notifyFn(callback)
    } else {
      callback()
    }
  })
}

/**
 * Schedules a notification. A callback that is scheduled several times before the notify manager
 * flushes is called once.
 * @internal
 * @param callback - The function to call.
 */
export const schedule = (callback: NotifyCallback): void => {
  queue.add(callback)
  // Every notification schedules a flush. The first one that runs delivers all of them, and the
  // others find an empty queue. With only one flush per tick, the queue would be blocked for good if
  // this flush never runs, for example because fake timers dropped it.
  const scheduler = scheduleFn ?? queueMicrotask
  scheduler(batchedFlush ?? flush)
}

/**
 * Handles scheduling and batching callbacks in TanStack Query.
 */
export const notifyManager = {
  /**
   * Runs the passed callback and returns its result.
   * All notifications that are scheduled before the next flush are delivered together, so it is
   * not necessary to wrap updates in a batch.
   * @param callback - The function to run.
   * @returns The return value of `callback`.
   */
  batch: <T>(callback: () => T): T => callback(),
  /**
   * All calls to the wrapped function will be batched.
   * @param callback - The function to wrap.
   * @returns A function that schedules a call to `callback` with the given arguments.
   */
  batchCalls:
    <T extends Array<unknown>>(
      callback: BatchCallsCallback<T>,
    ): BatchCallsCallback<T> =>
    (...args) => {
      schedule(() => {
        callback(...args)
      })
    },
  /**
   * Use this method to set a custom notify function.
   * This can be used to for example wrap notifications with `React.act` while running tests.
   * @param fn - Receives each notification callback and must call it.
   */
  setNotifyFunction: (fn: NotifyFunction) => {
    notifyFn = fn
  },
  /**
   * Use this method to set a custom function to batch notifications together into a single tick.
   * Framework adapters use this to plug in their own batching primitive, so that a single query
   * update only triggers one re-render instead of one per subscriber.
   * @param fn - Receives a function that runs a batch of notifications and must call it.
   * @example
   * ```ts
   * import { notifyManager } from '@tanstack/query-core'
   * import { batch } from 'solid-js'
   *
   * notifyManager.setBatchNotifyFunction(batch)
   * ```
   */
  setBatchNotifyFunction: (fn: BatchNotifyFunction) => {
    batchedFlush = () => {
      // Only the first flush of a tick finds callbacks in the queue
      if (queue.size) {
        fn(flush)
      }
    }
  },
  /**
   * Configures a custom callback that schedules when the next batch runs.
   * The default behavior is `queueMicrotask(callback)`.
   * @param fn - Receives a callback that runs the next batch, and schedules it. It is called for
   * every notification, and the first callback that runs delivers all of them.
   * @example
   * ```ts
   * import { notifyManager } from '@tanstack/query-core'
   *
   * // Use the v5 timer-based scheduler
   * notifyManager.setScheduler((cb) => setTimeout(cb, 0))
   *
   * // Schedule batches before the next frame is rendered
   * notifyManager.setScheduler(requestAnimationFrame)
   *
   * // Schedule batches some time in the future
   * notifyManager.setScheduler((cb) => setTimeout(cb, 10))
   * ```
   */
  setScheduler: (fn: ScheduleFunction) => {
    scheduleFn = fn
  },
} as const

/**
 * Schedules a snapshot notification for every change of a store. All changes before the notify manager
 * flushes lead to one snapshot read.
 * @internal
 * @param subscribe - Registers a listener with the cache or observer.
 * @param onStoreChange - Signals that the subscriber should read the latest snapshot.
 * @returns A cleanup function that unsubscribes and skips any queued notification.
 */
export const subscribeToSnapshot = (
  subscribe: (listener: () => void) => () => void,
  onStoreChange: () => void,
): (() => void) => {
  let active = true
  const notify = () => {
    if (active) {
      onStoreChange()
    }
  }
  const unsubscribe = subscribe(() => schedule(notify))

  return () => {
    active = false
    unsubscribe()
  }
}
