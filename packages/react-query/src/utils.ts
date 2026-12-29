'use client'
import { noop } from '@tanstack/query-core'
import * as React from 'react'

/**
 * Reads a snapshot and reads it again when the store changes. All changes before the notify manager
 * flushes lead to one read.
 * @param store - The cache or observer that announces changes.
 * @param getSnapshot - Must return the same value until the store changes.
 * @param isPassive - Whether to read the snapshot without subscribing to the store.
 * @returns The latest snapshot.
 */
export const useSnapshot = <T>(
  store: { listen: (listener: () => void) => () => void },
  getSnapshot: () => T,
  isPassive?: boolean,
): T =>
  React.useSyncExternalStore(
    // React needs no function for the cleanup when there is nothing to clean up
    (isPassive ? noop : store.listen) as typeof store.listen,
    getSnapshot,
    getSnapshot,
  )
