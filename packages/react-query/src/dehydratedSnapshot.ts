'use client'
import { QueryClient, replaceEqualDeep } from '@tanstack/query-core'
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
  /** When its data was updated, which is 0 without data. */
  dataUpdatedAt: number
}

/**
 * Finds a query exactly as a `HydrationBoundary` received it: the one with the newest data, and the
 * nearest of those. That state is the only thing the server render and the hydrating client share, so
 * hooks read it as their server snapshot. Only a boundary that hydrates the `QueryClient` of the hook answers.
 * Returns `undefined` for a query that no such boundary carries.
 */
export type DehydratedSnapshot = (
  queryHash: string,
  client: QueryClient,
) => DehydratedSource | undefined

export const DehydratedSnapshotContext = React.createContext<
  DehydratedSnapshot | undefined
>(undefined)

type DeserializeData = (data: any) => any

/** The serialized data that a boundary deserialized each data object from. */
const serializedDataOf = new WeakMap<object, unknown>()

/**
 * Makes a transform remember what it deserialized, so that data in the cache can be compared with
 * dehydrated data without deserializing that too.
 * @param deserializeData - The transform that reverses `serializeData`, if any.
 * @returns The transform to hydrate the cache with.
 */
export function trackDeserializeData(
  deserializeData: DeserializeData | undefined,
): DeserializeData | undefined {
  return (
    deserializeData &&
    ((serialized) => {
      const data = deserializeData(serialized)
      if (typeof data === 'object' && data) {
        serializedDataOf.set(data, serialized)
      }
      return data
    })
  )
}

/**
 * Creates the snapshot of one `HydrationBoundary`. Its client is built on first use, which only
 * happens on the server and while hydrating.
 * @param owner - The `QueryClient` the boundary hydrates. Hooks of other clients are passed to `parent`.
 * @param state - The dehydrated state the boundary received.
 * @param getDeserializeData - Reads the transform that reverses `serializeData`, if any.
 * @param parent - The snapshot of the enclosing boundary, used for queries this state lacks or has
 *   older data for. The real cache keeps the newest data too.
 * @returns A lookup from a query hash and the client of a hook to that query as dehydrated.
 */
export function createDehydratedSnapshot(
  owner: QueryClient,
  state: DehydratedState,
  getDeserializeData: () => DeserializeData | undefined,
  parent: DehydratedSnapshot | undefined,
): DehydratedSnapshot {
  let client: QueryClient | undefined

  return (queryHash, hookClient) => {
    const dehydratedQuery =
      hookClient === owner
        ? state.queries.find((query) => query.queryHash === queryHash)
        : undefined
    const inherited = parent?.(queryHash, hookClient)
    if (
      !dehydratedQuery ||
      (inherited &&
        inherited.dataUpdatedAt > dehydratedQuery.state.dataUpdatedAt)
    ) {
      return inherited
    }

    client ??= new QueryClient()
    const queryCache = client.getQueryCache()
    // Deserialize the data once, however many hooks read the query.
    if (!queryCache.get(queryHash)) {
      const { queryKey, meta, queryType } = dehydratedQuery
      const { state: dehydratedState } = dehydratedQuery
      const liveData: any = owner.getQueryCache().get(queryHash)?.state.data
      const deserializeData = getDeserializeData()
      let { data } = dehydratedState
      if (data !== undefined) {
        // Share the data of the real cache when it is equal. A copy would look like a change once
        // the hook reads the real cache. Compare the data itself, because the cache can hold other
        // data with the same `dataUpdatedAt`, such as from a persister that omits a field.
        const comparable = deserializeData
          ? serializedDataOf.get(liveData)
          : liveData
        if (replaceEqualDeep(comparable, data) === comparable) {
          data = liveData
        } else if (deserializeData) {
          data = deserializeData(data)
        }
      }
      queryCache.build(
        client,
        { queryKey, queryHash, meta, _type: queryType },
        { ...dehydratedState, data },
      )
    }
    return {
      client,
      dehydratedAt: dehydratedQuery.dehydratedAt,
      // Not read from the client, because `initialData` of a hook can update its query.
      dataUpdatedAt: dehydratedQuery.state.dataUpdatedAt,
    }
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
  // A selector or a placeholder function can return a new object for the same input, so keep the
  // object of the real cache.
  const { queryHash } = options
  if (
    result.isPlaceholderData === liveResult.isPlaceholderData &&
    client.getQueryCache().get(queryHash)?.state.data ===
      hookClient.getQueryCache().get(queryHash)?.state.data
  ) {
    result.data = liveResult.data
  }
  return result as unknown as QueryObserverResult<any, any>
}

/**
 * Decides whether a component that hydrated with `hydratedResult` needs the result for the real
 * cache: when the observer would notify it of the difference, and always when the data or the status
 * changed. Nothing notifies the component of a change from before it hydrated, so with
 * `notifyOnChangeProps: 'none'`, or when only a child reads the data, it would keep the old data.
 * @param observer - The observer of the hook.
 * @param result - The result for the real cache.
 * @param hydratedResult - The result the component hydrated with.
 * @returns Whether to render the component with `result`.
 */
export function shouldLeaveHydratedResult(
  observer: QueryObserver<any, any, any, any, any>,
  result: QueryObserverResult<any, any>,
  hydratedResult: QueryObserverResult<any, any>,
): boolean {
  return (
    result.data !== hydratedResult.data ||
    result.status !== hydratedResult.status ||
    observer.shouldNotifyListeners(result, hydratedResult)
  )
}

/**
 * Creates the snapshots of a hook. The server snapshot is the result for the dehydrated state when a
 * boundary carries the hook's queries, and the result for the real cache otherwise. React requires
 * it to be the same on the server and on the client, and to be cached.
 *
 * After hydration React compares `getSnapshot` with the server snapshot by reference, and renders
 * the component again when they differ. Such a render discards the server HTML of every Suspense
 * boundary below that has not hydrated yet, so `getSnapshot` keeps returning the server snapshot
 * until the component needs another result.
 * @param client - The `QueryClient` of the hook. Only a boundary that hydrates it supplies results.
 * @param key - Identifies the queries of the hook.
 * @param getSnapshot - Reads the result for the real cache.
 * @param getDehydrated - Reads the result for the dehydrated state.
 * @param shouldRender - Decides whether a component that has `prevResult` needs `result`.
 * @returns The `getSnapshot` and `getServerSnapshot` to pass to `useSyncExternalStore`.
 */
export function useHydrationSnapshots<TResult>(
  client: QueryClient,
  key: string,
  getSnapshot: () => TResult,
  getDehydrated: (
    snapshot: DehydratedSnapshot,
    client: QueryClient,
  ) => TResult | undefined,
  shouldRender: (result: TResult, prevResult: TResult) => boolean,
): [getSnapshot: () => TResult, getServerSnapshot: () => TResult] {
  const snapshot = React.useContext(DehydratedSnapshotContext)
  const cacheRef = React.useRef<{
    snapshot: DehydratedSnapshot
    client: QueryClient
    key: string
    result: TResult | undefined
  }>(undefined)

  if (!snapshot) {
    return [getSnapshot, getSnapshot]
  }

  // Belongs to this render. React only reads the server snapshot while hydrating, so it stays
  // empty in every later render, and those read the real cache.
  const hydrated: { result?: TResult } = {}

  return [
    () => {
      const result = getSnapshot()
      return hydrated.result && !shouldRender(result, hydrated.result)
        ? hydrated.result
        : result
    },
    () => {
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
      hydrated.result = cached.result
      return cached.result ?? getSnapshot()
    },
  ]
}
