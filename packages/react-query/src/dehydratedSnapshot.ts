'use client'
import { QueryClient } from '@tanstack/query-core'
import * as React from 'react'
import type {
  DefaultedQueryObserverOptions,
  DehydratedState,
  Query,
  QueryObserver,
  QueryObserverResult,
} from '@tanstack/query-core'

interface DehydratedSource {
  /** Holds the query exactly as the boundary received it. */
  client: QueryClient
  /** When the query was dehydrated. */
  dehydratedAt: number
}

/**
 * Finds a query exactly as the nearest `HydrationBoundary` received it. That
 * state is the only thing the server render and the hydrating client share, so hooks read it as
 * their server snapshot. Only a boundary that hydrates the `QueryClient` of the hook answers.
 * Returns `undefined` for a query that no such boundary carries.
 */
export type DehydratedSnapshot = (
  queryHash: string,
  client: QueryClient,
) => DehydratedSource | undefined

export const DehydratedSnapshotContext = React.createContext<
  DehydratedSnapshot | undefined
>(undefined)

/**
 * Creates the snapshot of one `HydrationBoundary`. Its client is built on first use, which only
 * happens on the server and while hydrating.
 * @param owner - The `QueryClient` the boundary hydrates. Hooks of other clients are passed to `parent`.
 * @param state - The dehydrated state the boundary received.
 * @param getDeserializeData - Reads the transform that reverses `serializeData`, if any.
 * @param parent - The snapshot of the enclosing boundary, asked for queries this state lacks.
 * @returns A lookup from a query hash and the client of a hook to that query as dehydrated.
 */
export function createDehydratedSnapshot(
  owner: QueryClient,
  state: DehydratedState,
  getDeserializeData: () => ((data: any) => any) | undefined,
  parent: DehydratedSnapshot | undefined,
): DehydratedSnapshot {
  let client: QueryClient | undefined

  return (queryHash, hookClient) => {
    const dehydratedQuery =
      hookClient === owner
        ? state.queries.find((query) => query.queryHash === queryHash)
        : undefined
    if (!dehydratedQuery) {
      return parent?.(queryHash, hookClient)
    }

    client ??= new QueryClient()
    const queryCache = client.getQueryCache()
    // Deserialize the data once, however many hooks read the query.
    if (!queryCache.get(queryHash)) {
      const { queryKey, meta, queryType } = dehydratedQuery
      const { data } = dehydratedQuery.state
      const deserializeData = getDeserializeData()
      queryCache.build(
        client,
        { queryKey, queryHash, meta, _type: queryType },
        {
          ...dehydratedQuery.state,
          data:
            data !== undefined && deserializeData
              ? deserializeData(data)
              : data,
        },
      )
    }
    return { client, dehydratedAt: dehydratedQuery.dehydratedAt }
  }
}

/**
 * Judges staleness at the time of dehydration instead of now. Data can go stale between the server
 * render and hydration, and the first render must not show the refetch that causes.
 * @param staleTime - The `staleTime` of the hook.
 * @param dehydratedAt - When the query was dehydrated.
 * @returns A `staleTime` under which data is stale exactly when it was at dehydration.
 */
function staleTimeAt(
  staleTime: DefaultedQueryObserverOptions['staleTime'],
  dehydratedAt: number,
): DefaultedQueryObserverOptions['staleTime'] {
  return (query) => {
    const value = typeof staleTime === 'function' ? staleTime(query) : staleTime
    if (value === 'static') return value
    return query.state.dataUpdatedAt + (value ?? 0) > dehydratedAt
      ? Infinity
      : -Infinity
  }
}

/**
 * Computes the result a hook has for a query as its `HydrationBoundary` received it.
 * @param snapshot - The snapshot of the nearest boundary.
 * @param hookClient - The `QueryClient` of the hook.
 * @param Observer - The observer class of the hook.
 * @param options - The defaulted options of the hook.
 * @param liveResult - The result for the real cache, whose observer methods (`refetch`, and
 *   `fetchNextPage` and `fetchPreviousPage` for infinite queries) the returned result keeps.
 * @param canUse - Decides whether the hook can render the query as dehydrated.
 * @returns The result, or `undefined` when the hook has to read the real cache.
 */
export function getDehydratedResult(
  snapshot: DehydratedSnapshot,
  hookClient: QueryClient,
  Observer: typeof QueryObserver,
  options: DefaultedQueryObserverOptions<any, any, any, any, any>,
  liveResult: QueryObserverResult<any, any>,
  canUse?: (query: Query<any, any, any, any>) => boolean,
): QueryObserverResult<any, any> | undefined {
  const source = snapshot(options.queryHash, hookClient)
  if (!source) {
    return undefined
  }

  let { client } = source
  if (canUse?.(client.getQueryCache().get(options.queryHash)!) === false) {
    // The hook has to read the real cache, which only shows a refetch the server did not when its
    // data is stale by now. Copy the query, because an observer writes its options to its query.
    const query = hookClient.getQueryCache().get(options.queryHash)
    if (!query || !liveResult.isStale) {
      return undefined
    }
    client = new QueryClient()
    client.getQueryCache().build(client, options, query.state)
  }

  const result: Record<string, unknown> = {
    ...new Observer(client, {
      ...options,
      staleTime: staleTimeAt(options.staleTime, source.dehydratedAt),
    }).getCurrentResult(),
  }
  // The observer methods must act on the real cache. Other fields can hold functions too, such as
  // `data` from a selector that returns one, and have to stay as dehydrated.
  for (const key of ['refetch', 'fetchNextPage', 'fetchPreviousPage']) {
    if (key in result) {
      result[key] = (liveResult as unknown as Record<string, unknown>)[key]
    }
  }
  return result as unknown as QueryObserverResult<any, any>
}

/**
 * Creates the `getServerSnapshot` of a hook: the result for the dehydrated state when a boundary
 * carries the hook's queries, and the result for the real cache otherwise. React requires the
 * server snapshot to be the same on the server and on the client, and to be cached.
 * @param client - The `QueryClient` of the hook. Only a boundary that hydrates it supplies results.
 * @param key - Identifies the queries of the hook.
 * @param getSnapshot - Reads the result for the real cache.
 * @param getDehydrated - Reads the result for the dehydrated state.
 * @returns The `getServerSnapshot` to pass to `useSyncExternalStore`.
 */
export function useGetServerSnapshot<TResult>(
  client: QueryClient,
  key: string,
  getSnapshot: () => TResult,
  getDehydrated: (
    snapshot: DehydratedSnapshot,
    client: QueryClient,
  ) => TResult | undefined,
): () => TResult {
  const snapshot = React.useContext(DehydratedSnapshotContext)
  const cacheRef = React.useRef<{
    snapshot: DehydratedSnapshot
    client: QueryClient
    key: string
    result: TResult | undefined
  }>(undefined)

  return () => {
    if (!snapshot) {
      return getSnapshot()
    }
    let cached = cacheRef.current
    if (
      cached?.snapshot !== snapshot ||
      cached.client !== client ||
      cached.key !== key
    ) {
      cached = {
        snapshot,
        client,
        key,
        result: getDehydrated(snapshot, client),
      }
      cacheRef.current = cached
    }
    return cached.result ?? getSnapshot()
  }
}
