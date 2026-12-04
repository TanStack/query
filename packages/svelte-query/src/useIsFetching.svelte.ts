import { ReactiveValue } from './containers.svelte.js'
import { useQueryClient } from './useQueryClient.js'
import type { QueryClient, QueryFilters } from '@tanstack/query-core'

/**
 * The `useIsFetching` function returns the `number` of the queries that your application is loading or
 * fetching in the background (useful for app-wide loading indicators).
 * @param filters - {@link QueryFilters} to narrow down which queries to count. Omit to count every fetching
 * query.
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest context will
 * be used.
 * @returns A reactive value — read `.current` to get how many matching queries are currently fetching.
 * @example
 * ```svelte
 * <script lang="ts">
 *   import { useIsFetching } from '@tanstack/svelte-query'
 *
 *   // How many queries matching the posts prefix are fetching?
 *   const isFetchingPosts = useIsFetching({ queryKey: ['posts'] })
 * </script>
 *
 * {#if isFetchingPosts.current}
 *   <span>Refreshing posts...</span>
 * {/if}
 * ```
 * @example
 * A global loading indicator for any query fetching in the background, not just the ones on screen:
 * ```svelte
 * <script lang="ts">
 *   import { useIsFetching } from '@tanstack/svelte-query'
 *
 *   const isFetching = useIsFetching()
 * </script>
 *
 * {#if isFetching.current}
 *   <div>Queries are fetching in the background...</div>
 * {/if}
 * ```
 */
export function useIsFetching(
  filters?: Omit<QueryFilters, 'fetchStatus'>,
  queryClient?: QueryClient,
): ReactiveValue<number> {
  const client = useQueryClient(queryClient)
  const queryCache = client.getQueryCache()

  return new ReactiveValue(
    () => client.isFetching(filters),
    (update) =>
      queryCache.subscribe((event) => {
        switch (event.type) {
          case 'observerAdded':
          case 'observerRemoved':
          case 'observerOptionsUpdated':
            if (
              event.query.state.fetchStatus !== 'fetching' ||
              !(
                filters &&
                ((filters.type && filters.type !== 'all') ||
                  typeof filters.stale === 'boolean' ||
                  filters.predicate)
              )
            ) {
              return
            }
            break
          case 'observerResultsUpdated':
            if (
              event.query.state.fetchStatus !== 'fetching' ||
              !(
                filters &&
                (typeof filters.stale === 'boolean' || filters.predicate)
              )
            ) {
              return
            }
            break
        }
        update()
      }),
  )
}
