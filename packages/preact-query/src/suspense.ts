import { QueryObserver } from '@tanstack/query-core'
import { fetchOptimistic } from '@tanstack/query-core/internal'
import { use } from 'preact/compat'
import { getHasError } from './errorBoundaryUtils'
import type {
  DefaultError,
  DefaultedQueryObserverOptions,
  Query,
  QueryClient,
  QueryKey,
  QueryObserverResult,
} from '@tanstack/query-core'
import type { QueryErrorResetBoundaryState } from './QueryErrorResetBoundary'

type SuspenseOptions = DefaultedQueryObserverOptions<any, any, any, any, any>
type SuspenseResult = QueryObserverResult<any, any>
type SnapshotReader<T> = { getSnapshot: () => T }

const suspensePromiseCache = new WeakMap<
  Query<any, any, any, any>,
  { fetchPromise: Promise<unknown>; promise: Promise<void> }
>()

/**
 * Uses the nearest error boundary when the query has no data to show.
 * @param _error - The query error.
 * @param query - The query that failed.
 * @returns Whether the query has no data.
 */
export const defaultThrowOnError = <
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  _error: TError,
  query: Query<TQueryFnData, TError, TData, TQueryKey>,
) => query.state.data === undefined

/**
 * Raises `staleTime` and a numeric `gcTime` to at least 1000ms when `suspense` is enabled, so a
 * component that remounts after suspending doesn't refetch right away or find the query garbage
 * collected. A `'static'` `staleTime` is kept as is. Mutates the options.
 * @param defaultedOptions - The defaulted query options to adjust.
 */
export const prepareSuspenseOptions = (defaultedOptions: SuspenseOptions) => {
  const MIN_SUSPENSE_TIME_MS = 1000
  const { staleTime, gcTime } = defaultedOptions

  const clamp = (value: number | 'static' | undefined) =>
    value === 'static' ? value : Math.max(value ?? 0, MIN_SUSPENSE_TIME_MS)

  defaultedOptions.staleTime =
    typeof staleTime === 'function'
      ? (query) => clamp(staleTime(query))
      : clamp(staleTime)

  if (gcTime !== undefined) {
    defaultedOptions.gcTime = Math.max(gcTime, MIN_SUSPENSE_TIME_MS)
  }
}

/**
 * Fetches a query that has nothing to show yet or shows placeholder data. A fetch that was started
 * by an earlier render is reused.
 * @param result - The result for this render.
 * @param defaultedOptions - The options of the query.
 * @param client - The client that owns the query.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param observer - The observer that starts the fetch. By default, a new one is created.
 * @returns A promise to suspend on until the fetch settles, or `undefined` if there is data to show.
 * @throws {Error} The error of a failed query without data, unless the error boundary has been reset.
 */
export function getSuspensePromise(
  result: SuspenseResult,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer?: QueryObserver<any, any, any, any, any>,
): Promise<void> | undefined {
  const query = client.getQueryCache().build(client, defaultedOptions)
  const { isPending } = result

  // The observer has applied `initialData`, so a query that failed before may have data now.
  if (
    getHasError(
      query.state,
      query,
      defaultedOptions,
      errorResetBoundary,
      suspenseQueryPolicy,
    )
  ) {
    throw query.state.error
  }

  if (!isPending && !(result.isFetching && result.isPlaceholderData)) {
    return undefined
  }

  let entry = suspensePromiseCache.get(query)
  if (!entry) {
    const fetchPromise = fetchOptimistic(
      client,
      observer || new QueryObserver(client, defaultedOptions),
      defaultedOptions,
    )
    const settle = () => {
      suspensePromiseCache.delete(query)
    }
    // Retry the render when the fetch settles, even on failure.
    entry = { fetchPromise, promise: fetchPromise.then(settle, settle) }
    suspensePromiseCache.set(query, entry)
  }

  entry.fetchPromise.catch(() => {
    errorResetBoundary.isReset = false
  })
  return isPending ? entry.promise : undefined
}

const useReadSuspenseQuery = (
  reader: SnapshotReader<SuspenseResult>,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer: QueryObserver<any, any, any, any, any>,
) => {
  const promise = getSuspensePromise(
    reader.getSnapshot(),
    defaultedOptions,
    client,
    errorResetBoundary,
    observer,
  )
  if (promise) {
    use(promise)
  }
}

const useReadSuspenseQueries = (
  reader: SnapshotReader<Array<SuspenseResult>>,
  defaultedQueries: Array<SuspenseOptions>,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
) => {
  const promises = reader
    .getSnapshot()
    .map((result, index) =>
      getSuspensePromise(
        result,
        defaultedQueries[index]!,
        client,
        errorResetBoundary,
      ),
    )

  if (promises.some(Boolean)) {
    // Keep the boundary suspended until every pending query has settled.
    use(Promise.all(promises))
  }
}

/** Supplies Suspense behavior for one query. */
export const suspenseQueryPolicy = {
  prepare: prepareSuspenseOptions,
  read: useReadSuspenseQuery,
}

/** Supplies Suspense behavior for parallel queries. */
export const suspenseQueriesPolicy = {
  prepare: prepareSuspenseOptions,
  read: useReadSuspenseQueries,
  canCombine: (results: Array<SuspenseResult>) =>
    results.every((result) => result.data !== undefined),
}
