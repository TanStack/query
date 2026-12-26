'use client'
import { noop, subscribeToSnapshot } from '@tanstack/query-core'
import * as React from 'react'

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
  React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange) =>
        enabled ? subscribeToSnapshot(store.subscribe, onStoreChange) : noop,
      [store, enabled],
    ),
    getSnapshot,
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
