import { createContext, isHydratable, onCleanup, useContext } from 'solid-js'
import { REVALIDATE_HEADER, getHydrationWriter } from '@solidjs/web'
import { hydrate } from '@tanstack/query-core'
import { subscribeFlightData } from '@solidjs/web/server-functions'
import type { DehydratedState, Query } from '@tanstack/query-core'
import type { QueryClient } from './QueryClient'
import type { JSX } from '@solidjs/web'

const isServer = typeof window === 'undefined'

/**
 * Namespace prefix for cache entries in Solid's hydration registry — the
 * registry is shared with positional node ids and other libraries'
 * content-addressed keys (Solid Router uses its own cache keys), so query
 * hashes get their own prefix.
 */
export const HYDRATION_KEY_PREFIX = 'sq:'

/**
 * The query cache's single-flight source id. Mutation responses can fold
 * fresh data for multiple caches at once (Solid's multi-source
 * single-flight protocol); this is the slice the query cache claims — the
 * provider subscribes its consumer under it, and server collectors
 * register under it to produce the data:
 *
 * ```ts
 * import { registerFlightDataSource } from '@solidjs/web/server-functions/server'
 * import { FLIGHT_DATA_SOURCE, dehydrate } from '@tanstack/solid-query'
 *
 * registerFlightDataSource(FLIGHT_DATA_SOURCE, async (event, outcome) => {
 *   // rebuild the data for outcome.targetUrl into a QueryClient, then
 *   return dehydrate(queryClient)
 * })
 * ```
 *
 * The slice's payload is a `DehydratedState`; the provider consumes it
 * with `hydrate()`, so every mounted query on those keys updates before
 * the mutation's promise resolves — no follow-up refetches.
 *
 * A mutation can additionally declare its invalidation SCOPE with
 * `X-Revalidate` keys (the `revalidate` option of Solid's `reload`/
 * `redirect`/`respond` response helpers). The payload covers the slice of
 * that scope the server could recompute; whatever a declared key matches
 * beyond it is swept client-side (see the consumer below). The transport
 * delivers a response carrying keys to the consumer whether or not the
 * collector contributed a slice — with no slice, the whole scope is swept.
 */
export const FLIGHT_DATA_SOURCE = 'sq'

/**
 * The reserved `X-Revalidate` key meaning every entry: `revalidate: '*'`
 * on Solid's response helpers. Named so a host that keys its cache
 * differently still reads the same spelling as "all".
 */
const REVALIDATE_ALL = '*'

/**
 * The client half of key-scoped invalidation. A mutation declares its
 * invalidation scope with `X-Revalidate` keys; the flight payload covers
 * the part of that scope the server's collector recomputed (typically the
 * target page's loader graph). Whatever a declared key matches BEYOND the
 * payload — parameterized instances only this client holds, queries no
 * loader owns — is invalidated here: active queries refetch in the
 * background, inactive ones are marked stale for their next mount. This
 * mirrors how Solid Router consumes the same header for its own cache.
 *
 * A key matches by queryKey prefix — `revalidate: 'users'` sweeps every
 * query whose key begins with `'users'`. Payload-covered hashes are exempt:
 * they hydrated with fresh data a moment ago, and refetching them would
 * spend the round trip single flight just saved. The payload is absent
 * when the server folded no slice for this cache (no collector registered,
 * a redirect leaving the app) — then nothing is covered and the declared
 * scope is swept in full.
 *
 * The header's three states are three scopes. Absent: the mutation
 * declared nothing, and this cache is left as it is — the route data the
 * router reloads is its own business, and a response helper without
 * `revalidate` is a host-default that Solid Router reads as "everything"
 * but the query cache does not presume. Empty (`revalidate: []`): nothing,
 * explicitly. The reserved key `*` (`revalidate: '*'`): every query in the
 * cache, minus what the payload covered — the way to say "all" to any
 * host, rather than relying on one host's default.
 * @param client - The `QueryClient` whose queries are invalidated.
 * @param payload - The dehydrated slice the response carried for this cache, if any.
 * @param response - The mutation response, read for its `X-Revalidate` header.
 */
function sweepRevalidatedQueries(
  client: QueryClient,
  payload: DehydratedState | undefined,
  response: Response,
): void {
  const declared = response.headers.get(REVALIDATE_HEADER)
  if (declared === null) return
  const covered = new Set(
    payload?.queries.map((query) => query.queryHash) ?? [],
  )
  const uncovered = (query: Query) => !covered.has(query.queryHash)
  const keys = declared.split(',')
  // Background refetch failures surface through the queries' own error
  // states; an unhandled rejection here would fail the mutation instead.
  if (keys.includes(REVALIDATE_ALL)) {
    client.invalidateQueries({ predicate: uncovered }).catch(() => undefined)
    return
  }
  for (const key of keys) {
    // An empty key is the empty declaration's spelling, not a prefix that
    // happens to match everything.
    if (!key) continue
    client
      .invalidateQueries({ queryKey: [key], predicate: uncovered })
      .catch(() => undefined)
  }
}

export const QueryClientContext = createContext<(() => QueryClient) | null>(
  null,
)

/**
 * The `useQueryClient` primitive returns the current `QueryClient` instance.
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest context will
 * be used.
 * @returns The current `QueryClient` instance.
 * @throws {Error} If no `queryClient` argument is passed and no `QueryClientProvider` is found in the
 * component tree.
 */
export const useQueryClient = (queryClient?: QueryClient) => {
  if (queryClient) {
    return queryClient
  }
  const client = useContext(QueryClientContext)

  if (!client) {
    throw new Error('No QueryClient set, use QueryClientProvider to set one')
  }

  return client()
}

/**
 * The props accepted by `QueryClientProvider`.
 */
export type QueryClientProviderProps = {
  /**
   * **Required**
   *
   * The `QueryClient` instance to provide.
   */
  client: QueryClient
  /**
   * The components that get access to the provided `QueryClient`.
   */
  children?: JSX.Element
}

/**
 * Server side of hydration: serialize every query the request touches into
 * Solid's hydration registry, content-addressed by query hash (the Solid
 * Router `query()` pattern). Serialization happens at fetch-DISPATCH time —
 * synchronously, while the request's serialization context is live — by
 * handing seroval the fetch promise; it streams the `{ data, t }` payload
 * whenever the fetch settles. Settled entries (initialData, setQueryData,
 * loader prefetches that already landed) serialize their value directly.
 *
 * Content addressing is what makes this cover MORE than rendered
 * components: a query prefetched in a loader and never read by any
 * component still transfers, and any client hook (hydrating or mounted
 * long after) finds it by hash. One entry per hash regardless of how many
 * hooks read it; the payload object is the same reference the data nodes
 * serialize, so seroval's cross-reference dedupe emits it once.
 * @param client - The request's `QueryClient`.
 */
function serializeCacheOnServer(client: QueryClient): void {
  const writer = getHydrationWriter()
  if (!writer || !writer.async || !isHydratable()) return

  const cache = client.getQueryCache()
  // The standard dehydrate filter gates the wire here too, so apps keep
  // sensitive or oversized queries out of the HTML with the same option
  // they'd pass any other transport.
  const shouldDehydrateQuery =
    client.getDefaultOptions().dehydrate?.shouldDehydrateQuery
  const seen = new Set<string>()
  const serializeQuery = (query: Query<any, any, any, any>) => {
    if (seen.has(query.queryHash)) return
    // Consulted per cache event until it passes, so a filter that rejects
    // pending queries (e.g. the core default) still admits the settled
    // value if it lands while the request's serialization context is live.
    if (shouldDehydrateQuery && !shouldDehydrateQuery(query)) return
    const state = query.state
    if (state.status === 'success') {
      seen.add(query.queryHash)
      writer.write(HYDRATION_KEY_PREFIX + query.queryHash, {
        data: state.data,
        t: state.dataUpdatedAt,
      })
    } else if (state.fetchStatus !== 'idle') {
      // Serialize the PROMISE now, while the context is live — the settle
      // event fires from IO, where no request context exists anymore.
      // query-core emits 'fetch' before it creates the retryer
      const promise = (query.promise ??
        Promise.resolve().then(() => query.promise)) as Promise<unknown>
      seen.add(query.queryHash)
      writer.write(
        HYDRATION_KEY_PREFIX + query.queryHash,
        promise.then(() => ({
          data: query.state.data,
          t: query.state.dataUpdatedAt,
        })),
      )
    }
  }

  for (const query of cache.getAll()) serializeQuery(query)
  onCleanup(cache.subscribe((event) => serializeQuery(event.query)))
}

/**
 * Provides the QueryClient and manages its mount lifecycle. On the server
 * it also registers the cache serializer above; on the client, hooks prime
 * the cache from their hash-keyed registry entries themselves (see
 * `useBaseQuery`) and the provider subscribes the cache's single-flight
 * consumer: mutation responses carrying a `FLIGHT_DATA_SOURCE` slice (a
 * `DehydratedState` produced by a server collector registered under the
 * same id) hydrate this client before the mutation's promise resolves.
 * Subscribing is inert when no server collector exists — the server just
 * folds nothing — so it is unconditional. One consumer per source: with
 * nested providers, the innermost mounted one owns the slice.
 * @param props - The `client` to provide, and the `children` that get access to it.
 * @returns The provided `children`, wrapped so they can read the `QueryClient` via `useQueryClient`.
 */
export const QueryClientProvider = (
  props: QueryClientProviderProps,
): JSX.Element => {
  props.client.mount()
  onCleanup(() => props.client.unmount())
  if (isServer) {
    serializeCacheOnServer(props.client)
    // Render disposal ends the request: abort what's still in flight and
    // drop the cache so user-configured finite gcTime timers can't pin
    // the per-request client (and whatever its queries closed over) until
    // they fire. Serialized promises are already in seroval's hands, so
    // clearing here can't affect the streamed payload.
    onCleanup(() => {
      props.client.cancelQueries().catch(() => undefined)
      props.client.clear()
    })
  } else {
    // Client-only: the server's consumer registry is module state shared
    // across requests — registering there would leak between them.
    onCleanup(
      subscribeFlightData<DehydratedState>(
        FLIGHT_DATA_SOURCE,
        (data, context) => {
          // `data` is undefined for a response that carried metadata but
          // no slice for this cache.
          if (data) hydrate(props.client, data)
          // Fresh data first, then the declared-scope sweep: stale marks
          // land synchronously, refetches run in the background — the
          // mutation's promise never waits on them.
          sweepRevalidatedQueries(props.client, data, context.response)
        },
      ),
    )
  }

  return (
    <QueryClientContext value={() => props.client}>
      {props.children}
    </QueryClientContext>
  )
}
