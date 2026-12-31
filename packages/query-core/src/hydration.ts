import { Mutation } from './mutation'
import { Query } from './query'
import { noop } from './utils'
import type { MutationState } from './mutation'
import type { QueryState } from './query'
import type { QueryClient } from './queryClient'
import type {
  DefaultError,
  MutationKey,
  MutationMeta,
  MutationOptions,
  MutationScope,
  QueryKey,
  QueryMeta,
  QueryOptions,
} from './types'

// TYPES
type TransformerFn = (data: any) => any

/**
 * Options for `dehydrate`, controlling which queries/mutations are included in the resulting `DehydratedState` and
 * how their data/errors are transformed before being serialized (e.g. for embedding in server-rendered markup).
 */
export interface DehydrateOptions {
  /** Transforms a query's `data` before it is dehydrated. Useful for non-JSON-serializable data. */
  serializeData?: TransformerFn
  /** Predicate to decide whether a given `Mutation` should be dehydrated. Defaults to `defaultShouldDehydrateMutation`. */
  shouldDehydrateMutation?: (mutation: Mutation) => boolean
  /** Predicate to decide whether a given `Query` should be dehydrated. Defaults to `defaultShouldDehydrateQuery`. */
  shouldDehydrateQuery?: (query: Query) => boolean
  /**
   * Predicate to decide whether a query's error should be redacted before dehydration. Errors are redacted
   * (replaced with a generic `Error('redacted')`) unless this function is provided and returns `false` for the
   * given error, in which case the original error is kept. Applies to the error a pending query's dehydrated
   * promise later rejects with, and to the `fetchFailureReason` of a query that is retrying. Queries in `error`
   * status are only dehydrated if `shouldDehydrateQuery` includes them, and always keep their original errors.
   */
  shouldRedactErrors?: (error: unknown) => boolean
}

/**
 * Options for `hydrate`, controlling the default options applied to queries/mutations restored from a
 * `DehydratedState`, and how to reverse any transformation applied by `DehydrateOptions.serializeData`.
 */
export interface HydrateOptions {
  /** Options applied to the queries and mutations restored from the dehydrated state. */
  defaultOptions?: {
    /** Transforms a query's `data` after it is read from the dehydrated state, reversing `serializeData`. */
    deserializeData?: TransformerFn
    /** Default options merged into every query restored from the dehydrated state. */
    queries?: QueryOptions
    /** Default options merged into every mutation restored from the dehydrated state. */
    mutations?: MutationOptions<unknown, DefaultError, unknown, unknown>
  }
}

interface DehydratedMutation {
  mutationKey?: MutationKey
  state: MutationState
  meta?: MutationMeta
  scope?: MutationScope
}

interface DehydratedQuery {
  queryHash: string
  queryKey: QueryKey
  state: QueryState
  dehydratedAt: number
  promise?: Promise<unknown>
  meta?: QueryMeta
  queryType?: 'infinite'
}

/**
 * A serializable snapshot of a `QueryClient`'s cache, as produced by `dehydrate` and consumed by `hydrate`. Typically
 * transported from server to client (e.g. embedded in server-rendered markup) to seed the client's cache with data
 * that has already been fetched, avoiding a redundant fetch on the client.
 */
export interface DehydratedState {
  /**
   * The dehydrated mutations, by default only the paused ones.
   */
  mutations: Array<DehydratedMutation>
  /**
   * The dehydrated queries, by default only the successful ones.
   */
  queries: Array<DehydratedQuery>
}

// FUNCTIONS

/**
 * Prepares the in-flight promise of a pending query for dehydration: applies `serializeData` to its
 * result, and redacts its rejection error unless `shouldRedactErrors` returns `false` for it.
 * @param query - The pending query whose promise is dehydrated.
 * @param serializeData - Optional transform applied to the resolved data.
 * @param shouldRedactErrors - Optional predicate; if it returns `false` for the rejection error,
 * that
 * error is kept as-is instead of being redacted.
 * @returns The transformed promise, or `undefined` if the query has no in-flight promise.
 */
function dehydratePromise(
  query: Query,
  serializeData?: TransformerFn,
  shouldRedactErrors?: (error: unknown) => boolean,
): Promise<unknown> | undefined {
  const promise = query.promise?.then(serializeData).catch((error) => {
    if (shouldRedactErrors?.(error) !== false) {
      // If not in production, log original error before rejecting redacted error
      if (process.env.NODE_ENV !== 'production') {
        console.error(
          `A query that was dehydrated as pending ended up rejecting. [${query.queryHash}]: ${error}; The error will be redacted in production builds`,
        )
      }
      error = new Error('redacted')
    }
    throw error
  })

  // Avoid unhandled promise rejections
  // We need the promise we dehydrate to reject to get the correct result into
  // the query cache, but we also want to avoid unhandled promise rejections
  // in whatever environment the prefetches are happening in.
  promise?.catch(noop)

  return promise
}

/**
 * Dehydrates a single `Query` into a serializable `DehydratedQuery` snapshot. Note that most query config (e.g.
 * `queryFn`, `staleTime`) is not dehydrated but instead meant to be configured again when consuming the
 * de/rehydrated data, typically with `useQuery` on the client. If the query is still `pending`, its in-flight
 * promise is dehydrated too so it can be resumed on the other side instead of re-fetched.
 * @param query - The query to dehydrate.
 * @param serializeData - Optional transform applied to `query.state.data` before it is included in the snapshot.
 * @param shouldRedactErrors - Optional predicate; if it returns `false` for the promise's rejection error or the
 * query's `fetchFailureReason`, that error is kept as-is instead of being redacted. Queries in `error` status
 * always keep their original errors.
 * @returns The dehydrated query.
 */
export function dehydrateQuery(
  query: Query,
  serializeData?: TransformerFn,
  shouldRedactErrors?: (error: unknown) => boolean,
): DehydratedQuery {
  return {
    queryKey: query.queryKey,
    queryHash: query.queryHash,
    dehydratedAt: Date.now(),
    state: {
      ...query.state,
      data:
        serializeData && query.state.data !== undefined
          ? serializeData(query.state.data)
          : query.state.data,
      // A query in error status is only included by choice, so its errors are kept
      ...(query.state.status !== 'error' &&
        query.state.fetchFailureReason &&
        shouldRedactErrors?.(query.state.fetchFailureReason) !== false && {
          fetchFailureReason: new Error('redacted'),
        }),
    },
    ...(query.state.status === 'pending' && {
      promise: dehydratePromise(query, serializeData, shouldRedactErrors),
    }),
    ...(query.meta && { meta: query.meta }),
    ...(query.queryType && { queryType: query.queryType }),
  }
}

/**
 * The default `shouldDehydrateMutation` predicate used by `dehydrate`. Only dehydrates mutations that are
 * currently paused (e.g. paused by `networkMode` while offline).
 * @param mutation - The mutation to check.
 * @returns `true` if the mutation is paused.
 */
export function defaultShouldDehydrateMutation(mutation: Mutation) {
  return mutation.state.isPaused
}

/**
 * The default `shouldDehydrateQuery` predicate used by `dehydrate`. Only dehydrates queries whose status is
 * `'success'`.
 * @param query - The query to check.
 * @returns `true` if the query's status is `'success'`.
 */
export function defaultShouldDehydrateQuery(query: Query) {
  return query.state.status === 'success'
}

/**
 * Dehydrates a `QueryClient`'s cache (queries and mutations) into a plain, serializable `DehydratedState`,
 * typically to embed in server-rendered markup and later restore into a client-side `QueryClient` via `hydrate`.
 * Which queries/mutations are included, and how their data/errors are transformed, is controlled by `options`,
 * falling back to the client's `dehydrate` default options, and finally to `defaultShouldDehydrateQuery` /
 * `defaultShouldDehydrateMutation`.
 * @param client - The client whose cache is dehydrated.
 * @param options - Controls which queries and mutations are included and how their data and errors
 * are transformed. Each option falls back to the client's `defaultOptions.dehydrate`.
 * @returns The dehydrated state, with the included `queries` and `mutations`.
 * @example
 * ```ts
 * const queryClient = new QueryClient()
 *
 * await queryClient.query({
 *   queryKey: ['posts'],
 *   queryFn: getPosts,
 * })
 *
 * const dehydratedState = dehydrate(queryClient)
 * ```
 */
export function dehydrate(
  client: QueryClient,
  options: DehydrateOptions = {},
): DehydratedState {
  const defaultOptions = client.getDefaultOptions().dehydrate

  return {
    mutations: client
      .getMutationCache()
      .getAll()
      .filter((mutation) =>
        (
          options.shouldDehydrateMutation ??
          defaultOptions?.shouldDehydrateMutation ??
          defaultShouldDehydrateMutation
        )(mutation),
      )
      .map((mutation) => ({
        mutationKey: mutation.options.mutationKey,
        state: mutation.state,
        ...(mutation.options.scope && { scope: mutation.options.scope }),
        ...(mutation.meta && { meta: mutation.meta }),
      })),
    queries: client
      .getQueryCache()
      .getAll()
      .filter((query) =>
        (
          options.shouldDehydrateQuery ??
          defaultOptions?.shouldDehydrateQuery ??
          defaultShouldDehydrateQuery
        )(query),
      )
      .map((query) =>
        dehydrateQuery(
          query,
          options.serializeData ?? defaultOptions?.serializeData,
          options.shouldRedactErrors ?? defaultOptions?.shouldRedactErrors,
        ),
      ),
  }
}

/**
 * Restores a `DehydratedState` (as produced by `dehydrate`) into a `QueryClient`'s cache, typically to seed the
 * client with data already fetched on the server. `mutations` and `queries` are each optional on `dehydratedState`.
 * Queries not yet in the cache are built from the dehydrated snapshot; queries that already exist are only updated
 * when the dehydrated data is newer than what's already cached. Newly built queries have their `fetchStatus` reset
 * to `'idle'` so they don't hydrate stuck in a fetching state. If a dehydrated query still had an in-flight
 * promise, the query waits for that promise rather than invoking `queryFn`.
 * @param client - The client whose cache is restored into.
 * @param dehydratedState - The dehydrated state, e.g. produced by `dehydrate` on the server.
 * @param options - `defaultOptions` merged into every restored query and mutation (on top of the
 * client's `defaultOptions.hydrate`), and `deserializeData` to reverse `serializeData`.
 * @example
 * ```ts
 * // dehydratedState was produced by `dehydrate` on the server
 * // and sent to the client, e.g. embedded in server-rendered markup.
 * const queryClient = new QueryClient()
 *
 * hydrate(queryClient, dehydratedState)
 * ```
 */
export function hydrate(
  client: QueryClient,
  dehydratedState: Partial<DehydratedState>,
  options?: HydrateOptions,
): void {
  dehydratedState.mutations?.forEach(({ state, ...mutationOptions }) => {
    new Mutation(
      client,
      {
        ...client.getDefaultOptions().hydrate?.mutations,
        ...options?.defaultOptions?.mutations,
        ...mutationOptions,
      },
      state,
    )
  })

  hydrateQueries(client, dehydratedState.queries, options)
}

/**
 * Restores queries from a dehydrated state into the client's query cache.
 * @param client - The client whose query cache is restored into.
 * @param queries - The dehydrated queries, for example `dehydrate(client).queries`.
 * @param options - Query defaults and the data deserializer. Mutation options do not apply.
 * @param skipExisting - If `true`, queries that are already in the cache are left alone.
 * @returns The skipped queries, so that they can be restored later.
 */
export function hydrateQueries(
  client: QueryClient,
  queries: ReadonlyArray<DehydratedQuery> | undefined,
  options?: HydrateOptions,
  skipExisting?: boolean,
): Array<DehydratedQuery> | undefined {
  const deserializeData =
    options?.defaultOptions?.deserializeData ??
    client.getDefaultOptions().hydrate?.deserializeData ??
    ((data: unknown) => data)
  const queryDefaults = {
    ...client.getDefaultOptions().hydrate?.queries,
    ...options?.defaultOptions?.queries,
  }

  return queries?.filter(
    ({
      state,
      promise,
      dehydratedAt,
      queryKey,
      queryHash,
      meta,
      queryType,
    }) => {
      let query = client.getQueryCache().get(queryHash)
      if (query && skipExisting) {
        return true
      }

      // A promise that has already resolved can call back synchronously, e.g. one streamed by React.
      // The query is then restored as if it had been dehydrated with this data.
      promise?.then((data) => {
        if (data !== undefined) {
          state = {
            ...state,
            data,
            status: 'success',
            dataUpdatedAt: dehydratedAt,
          }
        }
      }, noop)

      // Do not hydrate if an existing query exists with newer data
      if (!query || state.dataUpdatedAt > query.state.dataUpdatedAt) {
        state = {
          ...state,
          data:
            state.data === undefined ? undefined : deserializeData(state.data),
          // Ignore the dehydrated fetchStatus, so that a new query isn't stuck in fetching state
          fetchStatus: query?.state.fetchStatus ?? 'idle',
        }

        if (query) {
          query.setState(state)
        } else {
          // Cache listeners read the state when the query is added, so it has its data from the start
          query = new Query(
            client,
            {
              ...queryDefaults,
              queryKey,
              queryHash,
              meta,
              queryType,
            },
            state,
          )
        }
      }

      // Only hydrate if dehydration is newer than any existing data. This is always true for new
      // queries, and never if the data was synchronously available.
      if (
        promise &&
        query.state.fetchStatus === 'idle' &&
        dehydratedAt > query.state.dataUpdatedAt
      ) {
        const currentOptions = query.options
        // This doesn't actually fetch, it only waits for the promise. A persister can return the
        // data of any query, also all pages of an infinite one.
        query
          .fetch({
            ...currentOptions,
            queryType: undefined,
            queryFn: noop,
            // RSC transformed promises are not thenable
            persister: () => Promise.resolve(promise).then(deserializeData),
          })
          // Avoid unhandled promise rejections
          .catch(noop)
        // A retry and later fetches call the `queryFn`, as soon as an observer has set one
        query.options = currentOptions
      }

      return false
    },
  )
}
