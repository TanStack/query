import { subscribeToSnapshot } from '@tanstack/query-core'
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
): T {
  const value = getSnapshot()

  // The layout effect sets the values of the instance before anything reads them.
  const [{ _instance }, forceUpdate] = useState<StoreRef>({
    _instance: {} as InternalStore,
  })

  const updateIfChanged = () => {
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
    _instance._value = value
    _instance._getSnapshot = getSnapshot

    updateIfChanged()
    // oxlint-disable-next-line react/exhaustive-deps -- '_instance' never changes, matching the upstream implementation
  }, [subscribe, value, getSnapshot])

  useEffect(() => {
    updateIfChanged()

    return subscribe(updateIfChanged)
    // oxlint-disable-next-line react/exhaustive-deps -- '_instance' never changes, matching the upstream implementation
  }, [subscribe])

  return value
}

/**
 * Reads a snapshot and reads it again when the cache changes. All changes before the notify manager
 * flushes lead to one read.
 * @param cache - The cache that announces changes.
 * @param getSnapshot - Must return the same value until the cache changes.
 * @returns The latest snapshot.
 */
export const useSnapshot = <T>(
  cache: { subscribe: (listener: () => void) => () => void },
  getSnapshot: () => T,
): T =>
  useSyncExternalStore(
    useCallback(
      (onStoreChange) => subscribeToSnapshot(cache.subscribe, onStoreChange),
      [cache],
    ),
    getSnapshot,
  )
