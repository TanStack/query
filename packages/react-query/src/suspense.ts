import { QueryObserver, fetchOptimistic } from '@tanstack/query-core'
import { use } from 'react'
import type {
  DefaultError,
  DefaultedQueryObserverOptions,
  QueriesObserver,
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
}

const suspensePromiseCache = new WeakMap<
  Query<any, any, any, any>,
  SuspenseEntry
>()

const isFulfilled = (promise: Promise<unknown> & { status?: string }) =>
  promise.status === 'fulfilled'

// Marked the way React does, so that use() doesn't suspend on it.
const fulfilledPromise = Object.assign(Promise.resolve(), {
  status: 'fulfilled',
  value: undefined,
})

type LastPromise = {
  pending: Array<Promise<void>>
  promise: Promise<unknown>
}

/**
 * The last promise that each hook passed to `use()`, and the pending promises it was made from. When
 * React continues a suspended render, it warns in development if `use()` gets another promise than
 * before. The observer is a safe key for this, because it's the same for as long as React remembers
 * the earlier promises in the browser. On the server it can be a new one, but React doesn't warn there.
 */
const lastPromiseCache = new WeakMap<object, LastPromise>()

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
 * @returns A promise that settles with the fetch, or `undefined` if there is nothing to wait for.
 */
export function getSuspensePromise(
  result: SuspenseResult,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer?: QueryObserver<any, any, any, any, any>,
): Promise<void> | undefined {
  const query = client.getQueryCache().build(client, defaultedOptions)
  const suspend =
    result.isPending ||
    (query.state.status === 'error' && errorResetBoundary.isReset)

  if (!suspend && !(result.isFetching && result.isPlaceholderData)) {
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

  return suspend ? entry.promise : undefined
}

/**
 * Waits for the pending promises with one `use()`, and handles when React continues a suspended
 * render with the result of an outdated promise.
 * @param observer - The observer of the hook, which is stable while React continues a render.
 * @param promises - The promises from `getSuspensePromise`.
 * @throws {Promise<unknown>} The promise, if React used the result of an earlier one instead.
 */
const useSuspensePromises = (
  observer: object,
  promises: Array<Promise<void> | undefined>,
) => {
  const pending = promises.filter((promise) => promise !== undefined)
  let last = lastPromiseCache.get(observer)

  if (pending.length > 0) {
    if (
      last?.pending.length !== pending.length ||
      pending.some((promise, index) => promise !== last?.pending[index])
    ) {
      last = {
        pending,
        promise: pending.length === 1 ? pending[0]! : Promise.all(pending),
      }
      lastPromiseCache.set(observer, last)
    }
  } else if (last && !isFulfilled(last.promise)) {
    // Nothing is pending anymore, for example because the key changed back to a query with data. Don't
    // wait for the old promise.
    lastPromiseCache.delete(observer)
    last = undefined
  }
  const promise = last?.promise ?? fulfilledPromise

  // Always call this, also when there is nothing to wait for. The cache can fill while React waits,
  // and if the resumed render then skips `use()`, the hooks after it throw (React error #467).
  //
  // Only call it once, also for several queries. React matches promises by position, so if the number
  // of calls changes while React waits, the next `use()` in the component gets the wrong promise.
  use(promise)

  // When React continues a suspended render, use() returns the result of the promise that was in
  // the same position before, from a React-internal cache. This cache is invalidated if state, props
  // or context has changed in between, but it does not currently invalidate on changes from external
  // stores via useSyncExternalStore, which includes our own query cache. In this latter case, the
  // `promise` here is new and might not have resolved yet, and use(promise) returns the result from
  // the earlier promise instead.
  // When we detect that is the case, we throw the new promise, which makes React forget the earlier
  // promises and start the component over, before it can render without data.
  // When this happens, the "uncached promise" warning might appear in the console in the dev build, but
  // it does not affect the correctness of the render.
  if (!isFulfilled(promise)) {
    throw promise
  }
}

const useReadSuspenseQuery = (
  result: SuspenseResult,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer: QueryObserver<any, any, any, any, any>,
) => {
  useSuspensePromises(observer, [
    getSuspensePromise(
      result,
      defaultedOptions,
      client,
      errorResetBoundary,
      observer,
    ),
  ])
}

const useReadSuspenseQueries = (
  results: Array<SuspenseResult>,
  defaultedQueries: Array<SuspenseOptions>,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryState,
  observer: QueriesObserver<any>,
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

  useSuspensePromises(observer, promises)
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
