import { hydrate } from '@tanstack/query-core'
import { Fragment } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { useQueryClient } from './QueryClientProvider'
import type {
  DehydratedState,
  HydrateOptions,
  OmitKeyof,
  QueryClient,
} from '@tanstack/query-core'
import type { ComponentChildren } from 'preact'

/**
 * The props accepted by `HydrationBoundary`.
 */
export interface HydrationBoundaryProps {
  /**
   * The state to hydrate.
   */
  state: DehydratedState | null | undefined
  /**
   * Options for this state, including `onQueryHydrated` which can run during render for new queries.
   * Changing only the options does not replay hydration. Unlike `hydrate`, `mutations` cannot be set here.
   */
  options?: OmitKeyof<HydrateOptions, 'defaultOptions'> & {
    defaultOptions?: OmitKeyof<
      Exclude<HydrateOptions['defaultOptions'], undefined>,
      'mutations'
    >
  }
  /**
   * The components to render — always rendered unconditionally, not gated on hydration. New queries are
   * hydrated into the cache during render; for queries that already exist in the cache, only newer dehydrated
   * data is hydrated, and that happens in an effect after commit, so `children` may render briefly before it
   * lands.
   */
  children?: ComponentChildren
  /**
   * Use this to use a custom `QueryClient`. Otherwise, the one from the nearest context will be used.
   */
  queryClient?: QueryClient
}

/**
 * `HydrationBoundary` adds a previously dehydrated state into the `queryClient` that would be returned by
 * `useQueryClient()`. If the client already contains data, the new queries will be intelligently merged based on
 * update timestamp.
 *
 * Note: Only `queries` can be dehydrated with an `HydrationBoundary`.
 * @param props - The dehydrated `state` to hydrate, the hydrate `options`, an optional custom
 * `queryClient`, and the `children` to render.
 * @returns The provided `children`, rendered unconditionally. New queries in `state` are hydrated into the
 * cache during render; for queries already in the cache, only newer dehydrated data is hydrated, in an effect
 * after commit.
 * @example
 * ```tsx
 * import { HydrationBoundary } from '@tanstack/preact-query'
 *
 * function App() {
 *   return <HydrationBoundary state={dehydratedState}>...</HydrationBoundary>
 * }
 * ```
 * @example
 * Server-side prefetch handed off to the client via `dehydrate`:
 * ```tsx
 * import { HydrationBoundary, dehydrate, noop } from '@tanstack/preact-query'
 *
 * async function ServerComponent() {
 *   const queryClient = getQueryClient()
 *
 *   await queryClient
 *     .query({
 *       queryKey: ['posts'],
 *       queryFn: fetchPosts,
 *     })
 *     .catch(noop)
 *
 *   return (
 *     <HydrationBoundary state={dehydrate(queryClient)}>
 *       <Posts />
 *     </HydrationBoundary>
 *   )
 * }
 * ```
 */
export const HydrationBoundary = ({
  children,
  options,
  state,
  queryClient,
}: HydrationBoundaryProps) => {
  const client = useQueryClient(queryClient)

  /**
   * Hydrate new queries before rendering children. Defer existing queries
   * until commit so an aborted transition doesn't change the current page.
   * @returns The existing queries and the options for this state and client.
   */
  function prepareBatch() {
    const existingQueries: DehydratedState['queries'] = []
    if (state && typeof state === 'object') {
      const queryCache = client.getQueryCache()
      // State is supplied from the outside and we might as well fail
      // gracefully if it has the wrong shape, so while we type `queries`
      // as required, we still provide a fallback.
      // oxlint-disable-next-line typescript/no-unnecessary-condition
      const queries = state.queries || []

      const newQueries: DehydratedState['queries'] = []
      for (const dehydratedQuery of queries) {
        const existingQuery = queryCache.get(dehydratedQuery.queryHash)

        if (!existingQuery) {
          newQueries.push(dehydratedQuery)
        } else {
          const hydrationIsNewer =
            dehydratedQuery.state.dataUpdatedAt >
              existingQuery.state.dataUpdatedAt ||
            (dehydratedQuery.promise &&
              existingQuery.state.status !== 'pending' &&
              existingQuery.state.fetchStatus !== 'fetching' &&
              dehydratedQuery.dehydratedAt > existingQuery.state.dataUpdatedAt)

          if (hydrationIsNewer) {
            existingQueries.push(dehydratedQuery)
          }
        }
      }

      if (newQueries.length > 0) {
        // It's actually fine to call this with queries/state that already exists
        // in the cache, or is older. hydrate() is idempotent for queries.
        hydrate(client, { queries: newQueries }, options)
      }
    }
    return { client, state, options, queries: existingQueries }
  }

  const [batch, setBatch] = useState(prepareBatch)
  if (batch.client !== client || !Object.is(batch.state, state)) {
    setBatch(prepareBatch())
  }

  useEffect(() => {
    if (batch.queries.length) {
      hydrate(batch.client, batch, batch.options)
    }
  }, [batch])

  return <Fragment>{children}</Fragment>
}
