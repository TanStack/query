import { noop, subscribeToSnapshot } from '@tanstack/query-core'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'preact/hooks'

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
) {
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
 * Like {@link useSyncExternalStore}, but returns a selected part of the snapshot, only updating it
 * when `isEqual` reports a change.
 * @param subscribe - Subscribes to the store, and returns a function that unsubscribes.
 * @param getSnapshot - Returns the current snapshot of the store.
 * @param selector - Selects the part of the snapshot to return.
 * @param isEqual - Compares the previous and the new selection.
 * @returns The selected part of the current snapshot.
 */
export function useSyncExternalStoreWithSelector<TSnapshot, TSelected>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => TSnapshot,
  selector: (snapshot: TSnapshot) => TSelected,
  isEqual: (a: TSelected, b: TSelected) => boolean,
): TSelected {
  const selectedSnapshotRef = useRef<TSelected | undefined>(undefined)

  const getSelectedSnapshot = () => {
    const snapshot = getSnapshot()
    const selected = selector(snapshot)

    if (
      selectedSnapshotRef.current === undefined ||
      !isEqual(selectedSnapshotRef.current, selected)
    ) {
      selectedSnapshotRef.current = selected
    }

    return selectedSnapshotRef.current
  }

  return useSyncExternalStore(subscribe, getSelectedSnapshot)
}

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
