import { useEffect } from 'preact/hooks'
import { shouldThrowError } from './utils'
import type { Query, QueryKey, QueryState } from '@tanstack/query-core'
import type { QueryErrorResetBoundaryState } from './QueryErrorResetBoundary'
import type { DefaultedQueryOptions } from './types'

/**
 * Prevents that a mount retries a failed query before the user resets the error boundary, by turning
 * off `retryOnMount`. Mutates the options.
 * @param query - The query to read.
 * @param options - The defaulted query options to adjust.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param suspense - Whether the hook uses Suspense.
 */
export const prepareErrorBoundaryOptions = <
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  query: Query<TQueryFnData, TError, TQueryData, TQueryKey> | undefined,
  options: DefaultedQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  >,
  errorResetBoundary: QueryErrorResetBoundaryState,
  suspense: object | undefined,
) => {
  if (
    query &&
    getHasError(query.state, query, options, errorResetBoundary, suspense)
  ) {
    options.retryOnMount = false
  }
}

/**
 * Clears the reset state of the error boundary once the component subscribes, so later errors are
 * thrown to the boundary again.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param shouldSubscribe - Whether the component subscribes to its queries.
 */
export const useClearResetErrorBoundary = (
  errorResetBoundary: QueryErrorResetBoundaryState,
  shouldSubscribe: boolean,
) => {
  useEffect(() => {
    if (shouldSubscribe) {
      errorResetBoundary.isReset = false
    }
  }, [errorResetBoundary, shouldSubscribe])
}

/**
 * Checks whether an error should be thrown to the nearest error boundary: the query errored and isn't
 * fetching, the boundary hasn't been reset, and either `suspense` is enabled with no data or
 * `throwOnError` says so. With `notifyOnChangeProps: 'none'`, the hook never throws by `throwOnError`.
 * @param state - The state of the query or the observer result.
 * @param query - The query that produced the state.
 * @param options - The defaulted query options.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param suspense - Whether the hook uses Suspense.
 * @returns `true` if the error should be thrown.
 */
export const getHasError = <
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  state: Pick<
    QueryState<unknown, TError>,
    'data' | 'error' | 'fetchStatus' | 'status'
  >,
  query: Query<TQueryFnData, TError, TQueryData, TQueryKey>,
  options: DefaultedQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  >,
  errorResetBoundary: QueryErrorResetBoundaryState,
  suspense: object | undefined,
) =>
  state.status === 'error' &&
  state.fetchStatus !== 'fetching' &&
  !errorResetBoundary.isReset &&
  ((suspense && state.data === undefined) ||
    (options.notifyOnChangeProps !== 'none' &&
      shouldThrowError(options.throwOnError, state.error as TError, query)))
