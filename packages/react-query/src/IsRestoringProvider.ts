'use client'
import * as React from 'react'
import type { QueryClient, QueryState } from '@tanstack/query-core'

interface QueryRestoreSnapshot {
  client: QueryClient
  isRestoring: boolean
  states: ReadonlyMap<string, QueryState | undefined>
  getReplayClient: () => QueryClient
}

const IsRestoringContext = React.createContext<boolean | QueryRestoreSnapshot>(
  false,
)

/**
 * Reads the context shared by the query hooks and the persistence provider.
 * @returns The restoration flag or pre-restore query states.
 */
export const useRestoringContext = () => React.useContext(IsRestoringContext)

/**
 * If you are using `PersistQueryClientProvider`, you can also use the `useIsRestoring` hook alongside it to
 * check if a restore is currently in progress. `useQuery` and friends also check this internally to avoid
 * race conditions between the restore and mounting queries.
 * @returns `true` while a persisted client is being restored, `false` otherwise.
 */
export const useIsRestoring = () => {
  const restoration = useRestoringContext()
  return typeof restoration === 'boolean'
    ? restoration
    : restoration.isRestoring
}

/**
 * The Provider that `PersistQueryClientProvider` uses to signal whether a persisted client is currently
 * being restored, read by `useIsRestoring`.
 */
export const IsRestoringProvider: React.Provider<boolean> =
  IsRestoringContext.Provider

/**
 * Provides pre-restore query state for React hydration.
 * @internal
 */
export const QueryRestoreSnapshotProvider: React.Provider<QueryRestoreSnapshot> =
  IsRestoringContext.Provider
