'use client'
import { notifyManager } from '@tanstack/query-core'
import * as React from 'react'
import { useQueryClient } from './QueryClientProvider'
import type { QueryClient, QueryFilters } from '@tanstack/query-core'

/**
 * The `useIsFetching` hook returns the `number` of the queries that your application is loading or fetching in
 * the background (useful for app-wide loading indicators).
 * @param filters - The {@link QueryFilters} to narrow down the matched queries.
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest context will
 * be used.
 * @returns Will be the `number` of the queries that your application is currently loading or fetching in the
 * background.
 * @example
 * ```tsx
 * import { useIsFetching } from '@tanstack/react-query'
 *
 * function PostsFetchingIndicator() {
 *   // How many queries matching the posts prefix are fetching?
 *   const isFetchingPosts = useIsFetching({ queryKey: ['posts'] })
 *
 *   return isFetchingPosts ? <span>Refreshing posts...</span> : null
 * }
 * ```
 * @example
 * A global loading indicator for any query fetching in the background, not just the ones on screen:
 * ```tsx
 * import { useIsFetching } from '@tanstack/react-query'
 *
 * function GlobalLoadingIndicator() {
 *   const isFetching = useIsFetching()
 *
 *   return isFetching ? (
 *     <div>Queries are fetching in the background...</div>
 *   ) : null
 * }
 * ```
 */
export function useIsFetching(
  filters?: Omit<QueryFilters, 'fetchStatus'>,
  queryClient?: QueryClient,
): number {
  const client = useQueryClient(queryClient)
  const queryCache = client.getQueryCache()

  const watchObserverResults = Boolean(
    typeof filters?.stale === 'boolean' || filters?.predicate,
  )
  const watchObserver =
    watchObserverResults || Boolean(filters?.type && filters.type !== 'all')

  return React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange) => {
        const notify = notifyManager.batchCalls(onStoreChange)
        return queryCache.subscribe((event) => {
          switch (event.type) {
            case 'observerAdded':
            case 'observerRemoved':
            case 'observerOptionsUpdated':
              if (
                !watchObserver ||
                event.query.state.fetchStatus !== 'fetching'
              ) {
                return
              }
              break
            case 'observerResultsUpdated':
              if (
                !watchObserverResults ||
                event.query.state.fetchStatus !== 'fetching'
              ) {
                return
              }
              break
          }
          notify()
        })
      },
      [queryCache, watchObserver, watchObserverResults],
    ),
    () => client.isFetching(filters),
    () => client.isFetching(filters),
  )
}
