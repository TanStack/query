import { QueryObserver, fetchOptimistic } from '@tanstack/query-core'
import { use } from 'react'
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
type SuspenseEntry = {
  fetchPromise: Promise<unknown>
  promise: Promise<void>
  hasSuspended?: boolean
}

const suspensePromiseCache = new WeakMap<
  Query<any, any, any, any>,
  SuspenseEntry
>()

/**
 * Marks a promise as fulfilled the way React does, so that `use()` doesn't suspend on it, even if
 * React hasn't seen it before.
 * @param promise - The promise to mark.
 * @returns The same promise.
 */
const markFulfilled = (promise: Promise<void>) =>
  Object.assign(promise, { status: 'fulfilled', value: undefined })

const fulfilledPromise = markFulfilled(Promise.resolve())

/**
 * The last promise returned for a pending query, once it has settled. React may not have seen it if
 * an earlier query suspended first. When React continues a suspended render, it warns in
 * development if `use()` gets another promise than before.
 */
const settledPromiseCache = new WeakMap<
  Query<any, any, any, any>,
  Promise<void>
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
 * @returns A promise for `use()`. It's already fulfilled if there is nothing to wait for.
 */
export function getSuspensePromise(
  result: SuspenseResult,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer?: QueryObserver<any, any, any, any, any>,
): Promise<void> {
  const query = client.getQueryCache().build(client, defaultedOptions)
  const suspend =
    result.isPending ||
    (query.state.status === 'error' && errorResetBoundary.isReset)

  if (!suspend && !(result.isFetching && result.isPlaceholderData)) {
    return settledPromiseCache.get(query) ?? fulfilledPromise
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
      if (entry?.hasSuspended) {
        settledPromiseCache.set(query, markFulfilled(entry.promise))
      }
    }
    // Retry the render when the fetch settles, even on failure.
    entry = { fetchPromise, promise: fetchPromise.then(settle, settle) }
    suspensePromiseCache.set(query, entry)
  }

  entry.fetchPromise.catch(() => {
    errorResetBoundary.isReset = false
  })

  if (!suspend) {
    return fulfilledPromise
  }
  entry.hasSuspended = true
  return entry.promise
}

const useReadSuspenseQuery = (
  result: SuspenseResult,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer: QueryObserver<any, any, any, any, any>,
) => {
  // Don't skip use() when there is data. The cache can fill while React waits, and if the
  // resumed render then skips use(), the hooks after it throw (React error #467).
  use(
    getSuspensePromise(
      result,
      defaultedOptions,
      client,
      errorResetBoundary,
      observer,
    ),
  )
}

const useReadSuspenseQueries = (
  results: Array<SuspenseResult>,
  defaultedQueries: Array<SuspenseOptions>,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
) => {
  // Start every fetch before calling use(), because use() suspends immediately.
  const promises = results.map((result, index) =>
    getSuspensePromise(
      result,
      defaultedQueries[index]!,
      client,
      errorResetBoundary,
    ),
  )

  // Don't skip use() when there is data. The cache can fill while React waits, and if the
  // resumed render then skips use(), the hooks after it throw (React error #467).
  for (const promise of promises) {
    use(promise)
  }
}

const canFetchOnQueryChange = (query: Query<any, any, any, any>) =>
  query.state.status !== 'error'

/** Supplies Suspense behavior for one query. */
export const suspenseQueryPolicy = {
  prepare: prepareSuspenseOptions,
  canFetchOnQueryChange,
  read: useReadSuspenseQuery,
}

/** Supplies Suspense behavior for parallel queries. */
export const suspenseQueriesPolicy = {
  prepare: prepareSuspenseOptions,
  canFetchOnQueryChange,
  read: useReadSuspenseQueries,
  canCombine: (results: Array<SuspenseResult>) =>
    results.every((result) => result.data !== undefined),
}
