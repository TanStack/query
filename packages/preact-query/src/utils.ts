import { noop, subscribeToSnapshot } from '@tanstack/query-core'
import { useCallback, useEffect, useLayoutEffect, useState } from 'preact/hooks'

/**
 * This is taken from https://github.com/preactjs/preact/blob/9903119ede99e949d4c146eb42935ee0008caf7f/compat/src/hooks.js#L8-L54
 * which is taken from https://github.com/facebook/react/blob/9cdf8a99edcfd94d7420835ea663edca04237527/packages/use-sync-external-store/src/useSyncExternalStoreShimClient.js#L84
 * on a high level this cuts out the warnings, ... and attempts a smaller implementation.
 * This way we don't have to import preact/compat with side effects
 */
type InternalStore = {
  _value: any
  _getSnapshot: () => any
  _mounted?: boolean
}
type StoreRef = {
  _instance: InternalStore
}
/**
 * Subscribes to an external store and returns its current snapshot, re-rendering when it changes.
 * @param subscribe - Subscribes to the store, and returns a function that unsubscribes.
 * @param getSnapshot - Returns the current snapshot of the store.
 * @returns The current snapshot.
 */
export function useSyncExternalStore<T>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
) {
  const value = getSnapshot()

  const [{ _instance }, forceUpdate] = useState<StoreRef>({
    _instance: {} as InternalStore,
  })

  // Don't use `value` or `getSnapshot` in a function below. Functions created in the same render
  // share their variables, so the subscription would keep the first value in memory.
  _instance._value = value
  _instance._getSnapshot = getSnapshot

  const updateIfChanged = () => {
    // Preact unsubscribes an unmounted component after the next paint. Until then it can still get
    // updates, and reading its snapshot could create a query that was removed.
    if (!_instance._mounted) {
      return
    }
    try {
      if (Object.is(_instance._value, _instance._getSnapshot())) {
        return
      }
    } catch {
      // Render again, so that the component throws the error.
    }
    forceUpdate({ _instance })
  }

  useLayoutEffect(() => {
    _instance._mounted = true
    updateIfChanged()
    return () => {
      _instance._mounted = false
    }
    // oxlint-disable-next-line react/exhaustive-deps -- '_instance' never changes, matching the upstream implementation
  }, [subscribe, value, getSnapshot])

  useEffect(() => {
    const unsubscribe = subscribe(updateIfChanged)
    // The store may have changed since the render, or because of the new subscription.
    updateIfChanged()
    return unsubscribe
    // oxlint-disable-next-line react/exhaustive-deps -- '_instance' never changes, matching the upstream implementation
  }, [subscribe])

  return value
}

/**
 * Reads a snapshot and reads it again when the store changes. All changes before the notify manager
 * flushes lead to one read.
 * @param store - The cache or observer that announces changes.
 * @param getSnapshot - Must return the same value until the store changes.
 * @param enabled - Whether to subscribe to the store.
 * @returns The latest snapshot.
 */
export const useSnapshot = <T>(
  store: { subscribe: (listener: () => void) => () => void },
  getSnapshot: () => T,
  enabled = true,
): T =>
  useSyncExternalStore(
    useCallback(
      (onStoreChange) =>
        enabled ? subscribeToSnapshot(store.subscribe, onStoreChange) : noop,
      [store, enabled],
    ),
    getSnapshot,
  )

/**
 * Resolves the adapter's error boundary option.
 * @param throwOnError - A boolean or a predicate.
 * @param params - The arguments passed to the predicate.
 * @returns Whether to throw the error.
 */
export const shouldThrowError = <T extends (...args: Array<any>) => boolean>(
  throwOnError: boolean | T | undefined,
  ...params: Parameters<T>
): boolean | undefined =>
  typeof throwOnError === 'function' ? throwOnError(...params) : throwOnError
