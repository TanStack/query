'use client'
import { subscribeToSnapshot } from '@tanstack/query-core'
import * as React from 'react'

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
  React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange) => subscribeToSnapshot(cache.subscribe, onStoreChange),
      [cache],
    ),
    getSnapshot,
    getSnapshot,
  )
