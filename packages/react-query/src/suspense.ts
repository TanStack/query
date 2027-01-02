import { noop } from '@tanstack/query-core'
import * as React from 'react'
import { QueryErrorResetBoundaryContext } from './QueryErrorResetBoundary'
import type {
  DefaultedQueryObserverOptions,
  Query,
  QueryClient,
  QueryObserverResult,
} from '@tanstack/query-core'
import type { QueryErrorResetBoundaryValue } from './QueryErrorResetBoundary'
import type { AnyUseBaseQueryOptions } from './types'

type SuspenseOptions = DefaultedQueryObserverOptions<any, any, any, any, any>
type SuspenseResult = QueryObserverResult<any, any>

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

/** React reads `status` to see without waiting whether a promise has settled. */
type SuspensePromise = Promise<void> & { status?: string }

/** The query keeps the promise for all components that wait for its data. */
type SuspenseQuery = Query<any, any, any, any> & {
  suspensePromise?: SuspensePromise
}

/**
 * Defaults the options of a query for a hook that uses Suspense. Raises `staleTime` and a numeric
 * `gcTime` to at least 1000ms, so a component that remounts after suspending doesn't refetch right
 * away or find the query garbage collected. A `'static'` `staleTime` is kept as is.
 * @param options - The options passed to the calling hook.
 * @param client - The client that owns the query.
 * @returns The defaulted options.
 */
export const getSuspenseOptions = <TOptions extends AnyUseBaseQueryOptions>(
  options: TOptions,
  client: QueryClient,
): TOptions => {
  // Keeps `'static'` and `undefined`, because comparing them with a number is always false.
  const atLeastOneSecond = <T>(time: T): T =>
    (typeof time === 'function'
      ? (query: Query) => atLeastOneSecond(time(query) ?? 0)
      : (time as number) < 1000
        ? 1000
        : time) as T

  const defaultedOptions: SuspenseOptions = client.defaultQueryOptions({
    ...options,
    enabled: true,
    throwOnError: false,
  })

  defaultedOptions.gcTime = atLeastOneSecond(defaultedOptions.gcTime)
  defaultedOptions.staleTime = atLeastOneSecond(defaultedOptions.staleTime ?? 0)
  return defaultedOptions as TOptions
}

/**
 * Fetches a query that has nothing to show yet or shows placeholder data. A fetch that was started
 * by an earlier render is reused. A query that failed is only fetched again after the error boundary
 * has been reset.
 * @param result - The result for this render.
 * @param defaultedOptions - The options of the query.
 * @param client - The client that owns the query.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @returns A promise for `use` that ends when there is data or the fetch settles, or `undefined` if there
 * was nothing to wait for.
 * @throws {Error} The query error if there is no data to show and the error boundary hasn't been reset.
 */
export const getSuspensePromise = (
  result: SuspenseResult,
  defaultedOptions: SuspenseOptions,
  client: QueryClient,
  errorResetBoundary: QueryErrorResetBoundaryValue,
): SuspensePromise | undefined => {
  const queryCache = client.getQueryCache()
  const query: SuspenseQuery = queryCache.build(client, defaultedOptions)
  let promise = query.suspensePromise
  const isSettled = promise?.status === 'fulfilled'

  if (query.state.data !== undefined) {
    if (result.isError && result.data === undefined) {
      // `select` failed. A reset doesn't help here, because it only lets the query fetch again.
      throw result.error
    }
  } else if (query.state.status === 'error' && !errorResetBoundary.isReset()) {
    throw query.state.error
  } else if (result.isEnabled) {
    if (result.data === undefined) {
      if (!promise || isSettled) {
        // Retry the render when there is data or the fetch settles, even on failure.
        promise = new Promise<void>((resolve) => {
          const unsubscribe = queryCache.subscribe(() => {
            if (query.state.data !== undefined) {
              unsubscribe()
              resolve()
            }
          })
          query
            .fetch(defaultedOptions)
            .catch(noop)
            .then(unsubscribe)
            .then(resolve)
        }).then(() => {
          promise!.status = 'fulfilled'
        })
        query.suspensePromise = promise
      }
      query.promise?.catch(() => {
        errorResetBoundary.clearReset()
      })
      return promise
    }
    if (result.isFetching) {
      // The hook returns placeholder data. Its render may never be committed, so fetch now.
      query.fetch(defaultedOptions).catch(noop)
    }
  }

  // Reuse the settled promise when React repeats a suspended render.
  return isSettled ? promise : undefined
}

/**
 * Combines parallel queries into one stable promise for React.
 * @param observer - The observer of the hook, which is stable while React continues a render.
 * @param promises - The promises from `getSuspensePromise`.
 * @returns The promise for this render.
 */
const getCombinedPromise = (
  observer: object,
  promises: Array<Promise<void> | undefined>,
) => {
  const pending = promises.filter(
    (promise): promise is Promise<void> => !!promise && !isFulfilled(promise),
  )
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
  return last?.promise ?? fulfilledPromise
}

/**
 * Suspends or throws until every query has data.
 * @param results - The results of the queries.
 * @param queries - The options of the queries.
 * @param client - The client that owns the queries.
 * @param observer - The observer for a group of parallel queries.
 * @throws {Promise<unknown>} The pending promise if React used an earlier one.
 */
export const useReadSuspense = (
  results: Array<SuspenseResult>,
  queries: Array<SuspenseOptions>,
  client: QueryClient,
  observer?: object,
) => {
  const errorResetBoundary = React.use(QueryErrorResetBoundaryContext)
  const promises = results.map((result, index) =>
    getSuspensePromise(result, queries[index]!, client, errorResetBoundary),
  )

  const promise = observer
    ? getCombinedPromise(observer, promises)
    : (promises[0] ?? fulfilledPromise)

  // Always call this, also when there is nothing to wait for. The cache can fill while React waits,
  // and if the resumed render then skips `use()`, the hooks after it throw (React error #467).
  //
  // Only call it once, also for several queries. React matches promises by position, so if the number
  // of calls changes while React waits, the next `use()` in the component gets the wrong promise.
  React.use(promise)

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
