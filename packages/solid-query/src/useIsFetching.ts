import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js'
import { useQueryClientResolver } from './QueryClientProvider'
import type { QueryFilters } from '@tanstack/query-core'
import type { Accessor } from 'solid-js'
import type { QueryClient } from './QueryClient'

/**
 * The `useIsFetching` primitive returns the `number` of the queries that your application is loading or fetching
 * in the background (useful for app-wide loading indicators).
 * @param filters - An accessor returning the {@link QueryFilters} to narrow down the matched queries.
 * @param queryClient - An accessor for a custom `QueryClient`. Otherwise, the one from the nearest context
 * will be used.
 * @returns An accessor for the `number` of the queries that your application is currently loading or fetching
 * in the background.
 * @example
 * ```tsx
 * import { useIsFetching } from '@tanstack/solid-query'
 *
 * function GlobalLoadingIndicator() {
 *   // How many queries matching the posts prefix are fetching?
 *   const isFetchingPosts = useIsFetching(() => ({ queryKey: ['posts'] }))
 *
 *   return isFetchingPosts() > 0 ? <span>Loading posts...</span> : null
 * }
 * ```
 */
export function useIsFetching(
  filters?: Accessor<Omit<QueryFilters, 'fetchStatus'>>,
  queryClient?: Accessor<QueryClient>,
): Accessor<number> {
  const resolveClient = useQueryClientResolver(queryClient)
  const client = createMemo(() => resolveClient())
  const queryCache = createMemo(() => client().getQueryCache())

  const [fetches, setFetches] = createSignal(client().isFetching(filters?.()))

  createEffect(() => {
    const currentClient = client()
    const currentFilters = filters?.()
    setFetches(currentClient.isFetching(currentFilters))

    const watchObserverResults = Boolean(
      typeof currentFilters?.stale === 'boolean' || currentFilters?.predicate,
    )
    const watchObserver =
      watchObserverResults ||
      Boolean(currentFilters?.type && currentFilters.type !== 'all')

    const unsubscribe = queryCache().subscribe((event) => {
      switch (event.type) {
        case 'observerAdded':
        case 'observerRemoved':
        case 'observerOptionsUpdated':
          if (!watchObserver || event.query.state.fetchStatus !== 'fetching') {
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
      setFetches(currentClient.isFetching(filters?.()))
    })

    onCleanup(unsubscribe)
  })

  return fetches
}
