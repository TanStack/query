import { queue, schedule } from './notifyManager'
import type { Identity } from './utils'

/**
 * The base class behind everything in Query that you can subscribe to: `QueryCache`, `MutationCache`,
 * the observers, and the `FocusManager`/`OnlineManager` behind `focusManager` and `onlineManager`.
 * Subclasses decide what a listener receives and when it is called.
 */
export class Subscribable<
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- also accepts construct signatures and functions with extra properties, which a call signature would reject
  TListener extends Function,
> {
  protected listeners = new Set<TListener>()

  constructor() {
    this.subscribe = this.subscribe.bind(this)
  }

  /**
   * Like `subscribe`, but calls the listener without arguments, and only once for all updates before
   * the notify manager flushes. Adapters can pass it to APIs such as `useSyncExternalStore`.
   * @internal
   * @param listener - Called after one or more updates. Every call to `listen` needs its own function.
   * @returns A function that removes the listener and skips a call that is already scheduled.
   */
  listen = (Object as Identity)((listener: () => void): (() => void) => {
    const unsubscribe = this.subscribe((() =>
      schedule(listener)) as unknown as TListener)
    return () => {
      queue.delete(listener)
      unsubscribe()
    }
  })

  /**
   * Registers a listener to be called on every update this object notifies about. Returns a function
   * that removes the listener again — call it to stop listening. The base class never drops a listener
   * on its own, though some subclasses clear all of theirs in `destroy()`.
   * @param listener - Called on each update, with whatever the subclass passes to its subscribers.
   * @returns A function that removes the listener.
   * @example
   * ```ts
   * const unsubscribe = subscribable.subscribe(() => {
   *   // react to the update
   * })
   *
   * unsubscribe()
   * ```
   */
  subscribe(listener: TListener): () => void {
    if (this.listeners.add(listener).size === 1) {
      this.onSubscribe?.()
    }

    return () => {
      if (this.listeners.delete(listener) && !this.hasListeners()) {
        this.destroy?.()
      }
    }
  }

  /**
   * Returns `true` while at least one listener is registered, `false` once they have all unsubscribed.
   * @returns `true` if at least one listener is registered.
   */
  hasListeners(): boolean {
    return this.listeners.size > 0
  }

  /**
   * Calls every listener with the same event. If a listener notifies again, the listeners after it
   * get the newer event first.
   * @internal
   * @param event - The event passed to every listener.
   */
  notify(
    event: TListener extends (event: infer TEvent) => unknown ? TEvent : never,
  ): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }

  /**
   * Called after the first listener is added. Subclasses implement it, e.g. to start tracking what
   * they observe.
   */
  protected onSubscribe?(): void

  /**
   * Called after the last listener is removed. Subclasses implement it, e.g. to clean up.
   */
  protected destroy?(): void
}
