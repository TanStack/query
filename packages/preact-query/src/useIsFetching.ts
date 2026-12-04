import {
  hasObserverQueryFilters,
  notifyManager,
  shouldNotifyIsFetching,
} from '@tanstack/query-core'
import { useCallback } from 'preact/hooks'
import { useQueryClient } from './QueryClientProvider'
import { useSyncExternalStore } from './utils'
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
 * import { useIsFetching } from '@tanstack/preact-query'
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
 * import { useIsFetching } from '@tanstack/preact-query'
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
  const watchObservers = hasObserverQueryFilters(filters)

  return useSyncExternalStore(
    useCallback(
      (onStoreChange) => {
        const notify = notifyManager.batchCalls(onStoreChange)
        return queryCache.subscribe((event) => {
          if (shouldNotifyIsFetching(event, watchObservers)) {
            notify()
          }
        })
      },
      [queryCache, watchObservers],
    ),
    () => client.isFetching(filters),
  )
}
