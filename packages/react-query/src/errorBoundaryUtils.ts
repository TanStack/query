'use client'
import * as React from 'react'
import { shouldThrowError } from './utils'
import type { Query, QueryKey, QueryObserverResult } from '@tanstack/query-core'
import type { QueryErrorResetBoundaryState } from './QueryErrorResetBoundary'
import type { DefaultedQueryOptions, ThrowOnError } from './types'

/**
 * Turns off `retryOnMount` for a query that throws its errors (with `suspense` or `throwOnError`),
 * unless the error boundary has been reset, so a remount doesn't retry the failed query before the
 * user resets the boundary. Mutates the options.
 * @param options - The defaulted query options to adjust.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param query - The query, used to evaluate a `throwOnError` function against its error.
 * @param suspense - Whether the hook uses Suspense.
 */
export const prepareErrorBoundaryOptions = <
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  options: DefaultedQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  >,
  errorResetBoundary: QueryErrorResetBoundaryState,
  query: Query<TQueryFnData, TError, TQueryData, TQueryKey> | undefined,
  suspense: boolean,
) => {
  if (options.notifyOnChangeProps === 'none') {
    options.throwOnError = false
  }

  const throwOnError =
    query?.state.status === 'error'
      ? shouldThrowError(options.throwOnError, [
          query.state.error as TError,
          query,
        ])
      : options.throwOnError

  if (suspense || throwOnError) {
    // Prevent retrying failed query if the error boundary has not been reset yet
    if (!errorResetBoundary.isReset) {
      options.retryOnMount = false
    }
  }
}

/**
 * Clears the reset state of the error boundary after the component mounts, so later errors are
 * thrown to the boundary again.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 */
export const useClearResetErrorBoundary = (
  errorResetBoundary: QueryErrorResetBoundaryState,
) => {
  React.useEffect(() => {
    // oxlint-disable-next-line react/immutability -- the boundary shares this object so that the hooks can clear the flag
    errorResetBoundary.isReset = false
  }, [errorResetBoundary])
}

/**
 * Checks whether the query error should be thrown to the nearest error boundary: the query errored
 * and isn't fetching, the boundary hasn't been reset, and either `suspense` is enabled with no data
 * or `throwOnError` says so.
 * @param result - The observer result.
 * @param errorResetBoundary - The state of the nearest `QueryErrorResetBoundary`.
 * @param throwOnError - The rule for throwing query errors.
 * @param query - The query that produced the result, if present.
 * @param suspense - Whether Suspense is active.
 * @returns `true` if the error should be thrown.
 */
export const getHasError = <
  TData,
  TError,
  TQueryFnData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  result: QueryObserverResult<TData, TError>,
  errorResetBoundary: QueryErrorResetBoundaryState,
  throwOnError:
    | ThrowOnError<TQueryFnData, TError, TQueryData, TQueryKey>
    | undefined,
  query: Query<TQueryFnData, TError, TQueryData, TQueryKey> | undefined,
  suspense: boolean | undefined,
) => {
  return (
    result.isError &&
    !errorResetBoundary.isReset &&
    !result.isFetching &&
    query &&
    ((suspense && result.data === undefined) ||
      shouldThrowError(throwOnError, [result.error, query]))
  )
}
