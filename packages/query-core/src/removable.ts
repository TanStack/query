import { getTimers } from './timeoutManager'
import { noop } from './utils'
import type { ManagedTimerId } from './timeoutManager'

/**
 * The base class for cache entries that are garbage collected once nothing is using them —
 * `Query` and `Mutation` both extend it. `gcTime` controls how long an unused entry is kept.
 */
export abstract class Removable<TMeta = unknown> {
  abstract options: { gcTime?: number; meta?: TMeta }
  protected abstract observers: Array<unknown>
  #gcTimeout?: ManagedTimerId

  /**
   * The `meta` object passed in the options, if any.
   * @returns The `meta` of the entry, or `undefined` if none was set.
   */
  get meta(): TMeta | undefined {
    return this.options.meta
  }

  /**
   * How long an unused entry is kept. Without a value in the options, it is 5 minutes.
   * @returns The time in milliseconds.
   */
  get gcTime(): number {
    return this.options.gcTime ?? 5 * 60 * 1000
  }

  /**
   * Called when the entry is removed from its cache. Clears the pending garbage collection timeout and
   * never schedules another one, even if an observer or a fetch lets go of the entry later.
   * A subclass may override this to release what it holds on to as well — `Query` also cancels any
   * in-flight fetch.
   */
  destroy(): void {
    this.#clearGcTimeout()
    this.scheduleGc = noop
  }

  #clearGcTimeout(): void {
    if (this.#gcTimeout !== undefined) {
      getTimers()?.clearTimeout(this.#gcTimeout)
      this.#gcTimeout = undefined
    }
  }

  /**
   * Schedules the entry to be removed from its cache after `gcTime`, replacing any timeout scheduled
   * before. Scheduling requires a finite `gcTime` and an enabled timer provider. While the entry has
   * observers, it only clears the timeout: Zone.js would report an app with a pending one as busy.
   */
  protected scheduleGc(): void {
    this.#clearGcTimeout()

    if (!this.observers.length && this.gcTime >= 0 && this.gcTime < Infinity) {
      this.#gcTimeout = getTimers()?.setTimeout(() => {
        this.optionalRemove()
      }, this.gcTime)
    }
  }

  /**
   * Called when the garbage collection timeout fires. Subclasses remove the entry from its cache
   * unless it is still in use, e.g. because it has observers.
   */
  protected abstract optionalRemove(): void
}
