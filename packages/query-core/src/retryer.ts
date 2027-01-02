import { focusManager } from './focusManager'
import { onlineManager } from './onlineManager'
import { getTimers } from './timeoutManager'
import { resolveValue } from './utils'
import type { CancelOptions, DefaultError, NetworkMode } from './types'

// TYPES

/** The options of a query or mutation that control when an attempt runs and is repeated. */
export interface RetryOptions<TError> {
  /** Whether, or how often, a failed attempt is repeated. Defaults to 3 retries. */
  retry?: RetryValue<TError>
  /** The delay in milliseconds before a retry. Defaults to an exponential backoff with jitter. */
  retryDelay?: RetryDelayValue<TError>
  /** Whether attempts need a network connection. Defaults to `'online'`. */
  networkMode?: NetworkMode
}

/**
 * Runs a function with retries, and can pause, continue, or cancel it. Queries and mutations use
 * one for each fetch or execution.
 */
export interface Retryer<TData = unknown> {
  /**
   * The promise that resolves with the data, or rejects once retries are exhausted or it is
   * cancelled.
   */
  promise: Promise<TData>
  /**
   * Aborted when the run is cancelled. Before that, it only exists if something has read the
   * `signal` of a query function context.
   */
  abortController?: AbortController
  /** The error that the run was cancelled with, if any. */
  cancelled?: CancelledError
  /**
   * Stops the run, rejects `promise` with the error in `cancelled` unless it is already settled, and
   * aborts the signal.
   */
  cancel: () => void
  /**
   * Resumes a paused run if it can start now, and returns `promise`.
   */
  continue: () => Promise<unknown>
  /**
   * Returns whether the run can start now, based on the network mode and `canRun`.
   */
  canStart: () => boolean
  /**
   * Starts the run, or waits until it can start, and returns `promise`. `isPaused` tells whether
   * the owner already counts as paused, so that only a change is reported.
   */
  start: (isPaused?: boolean) => Promise<TData>
}

/** @inline */
export type RetryValue<TError> = boolean | number | ShouldRetryFunction<TError>

/** @inline */
type ShouldRetryFunction<TError = DefaultError> = (
  failureCount: number,
  error: TError,
) => boolean

/** @inline */
export type RetryDelayValue<TError> = number | RetryDelayFunction<TError>

/** @inline */
type RetryDelayFunction<TError = DefaultError> = (
  failureCount: number,
  error: TError,
) => number

/**
 * The error thrown by a `Retryer` (and surfaced to `query.promise`/`mutation`) when a fetch is cancelled, e.g. via
 * `query.cancel()`. `revert`, if `true`, tells the caller to restore the state the query was in before the fetch
 * started instead of surfacing the error. `silent`, if `true`, tells the caller to suppress this error and instead
 * resolve with the promise of the fetch that triggered the cancellation.
 * @example
 * ```ts
 * query.cancel()
 *
 * try {
 *   await query.promise
 * } catch (error) {
 *   if (error instanceof CancelledError) {
 *     // the fetch was cancelled, e.g. via `query.cancel()`
 *   }
 * }
 * ```
 */
export class CancelledError extends Error {
  revert?: boolean
  silent?: boolean
  constructor(options?: CancelOptions) {
    super('CancelledError')
    Object.assign(this, options)
  }
}

/**
 * The key of the retryer in the context of a query function. It tells whether the fetch was
 * cancelled without reading `signal`, which would mark the signal as used.
 */
export const contextRetryer = Symbol()

/**
 * Creates a retryer, which runs a function and retries it on failure according to the `retry` and
 * `retryDelay` options. It pauses while the network mode doesn't allow fetching or `canRun` returns
 * `false`, and can be cancelled. Queries and mutations use it to run their `queryFn` and
 * `mutationFn`.
 * @param options - The retry options and the network mode.
 * @param fn - The function to run.
 * @param onFail - Called after each failure that is retried.
 * @param onPause - Called with `true` when the run pauses, and with `false` when it continues.
 * @param canRun - Whether the owner allows an attempt to run now.
 * @returns The retryer, whose `promise` settles with the result of the function. The caller has to
 * handle its rejection.
 */
export const createRetryer = <TData = unknown, TError = DefaultError>(
  options: RetryOptions<TError>,
  fn: () => TData | Promise<TData>,
  onFail: (failureCount: number, error: TError) => void,
  onPause: (isPaused: boolean) => void,
  canRun: () => boolean,
): Retryer<TData> => {
  let failureCount = 0
  let isPaused: boolean
  let stopped = false
  let resume: (() => void) | undefined

  const deferred = Promise.withResolvers<TData>()
  const isCancelled = () => !!retryer.cancelled

  // A retry also waits for focus, and needs the network in `offlineFirst` mode
  const canStart = () =>
    canRun() &&
    (!failureCount || focusManager.isFocused()) &&
    (options.networkMode === 'always' ||
      (options.networkMode === 'offlineFirst' && !failureCount) ||
      !!onlineManager.isOnline())

  // Called to start, when a retry delay is over, and when a paused run continues
  const attempt = async () => {
    if (stopped || isCancelled()) {
      return
    }

    try {
      const paused = !canStart()
      if (paused) {
        // Waits for a promise, so that the run continues in the async context that started it and not
        // in the one of the event that resumes it. Two microtasks, so that the code which awaits a
        // mutation runs before the next mutation of the same scope.
        void new Promise<void>((resolveWait) => {
          resume = resolveWait
        })
          .then()
          .then(attempt)
      }

      if (isPaused !== paused) {
        isPaused = paused
        onPause(paused)
      }

      // A listener can cancel the fetch when it resumes.
      if (paused || isCancelled()) {
        return
      }

      try {
        deferred.resolve(await fn())
      } catch (error) {
        // Do we need to retry the request?
        const retry = options.retry ?? 3
        if (
          !isCancelled() &&
          (typeof retry === 'function'
            ? retry(failureCount, error as TError)
            : retry === true || failureCount < (retry as number)) &&
          // The retry callback can cancel the run.
          !isCancelled() &&
          getTimers()?.setTimeout(
            attempt,
            resolveValue(options.retryDelay, failureCount, error as TError) ??
              // By default, 1 second that doubles for each retry, up to 30 seconds. The random factor
              // from 80% to 100% spreads the retries of many clients.
              Math.min(1000 * 2 ** failureCount, 30000) *
                (1 - Math.random() * 0.2),
          ) !== undefined
        ) {
          onFail(++failureCount, error as TError)
        } else {
          deferred.reject(error)
        }
      }
    } catch (error) {
      // A listener can throw after a retry has already been scheduled.
      stopped = true
      deferred.reject(error)
    }
  }

  const retryer: Retryer<TData> = {
    promise: deferred.promise,
    start(paused = false) {
      isPaused = paused
      attempt()
      return deferred.promise
    },
    cancel() {
      deferred.reject(retryer.cancelled)
      // Also when nothing has read the signal yet, because it can still be read later
      ;(retryer.abortController ??= new AbortController()).abort()
    },
    continue() {
      // Checked now, so that a mutation which waits for its scope never runs after `clear()`
      if (canStart()) {
        resume?.()
      }
      return deferred.promise
    },
    canStart,
  }

  return retryer
}
