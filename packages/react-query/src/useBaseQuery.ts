'use client'
import { noop, notifyManager } from '@tanstack/query-core'
import * as React from 'react'
import { useIsRestoring } from './IsRestoringProvider'
import { useQueryClient } from './QueryClientProvider'
import { QueryErrorResetBoundaryContext } from './QueryErrorResetBoundary'
import {
  getHasError,
  prepareErrorBoundaryOptions,
  useClearResetErrorBoundary,
} from './errorBoundaryUtils'
import { useObserver } from './useObserver'
import type {
  QueryClient,
  QueryKey,
  QueryObserver,
  QueryObserverResult,
} from '@tanstack/query-core'
import type { suspenseQueryPolicy } from './suspense'
import type { DefaultedQueryOptions, UseBaseQueryOptions } from './types'

/**
 * Base implementation shared by `useQuery`, `useInfiniteQuery`, `useSuspenseQuery`, and
 * `useSuspenseInfiniteQuery`.
 * @param options - The options passed to the calling hook.
 * @param Observer - The observer class from query-core (`QueryObserver` or
 * `InfiniteQueryObserver`).
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest
 * context will be used.
 * @param suspense - Render policy used by the dedicated Suspense hooks.
 * @returns The query result, tracking which properties are read unless `notifyOnChangeProps` is
 * set.
 * @throws {Error} If `options` is not an object (outside production), or the query error when it should be
 * thrown to the nearest error boundary (see `throwOnError`). While suspending, it throws a promise instead.
 */
export function useBaseQuery<
  TQueryFnData,
  TError,
  TData,
  TQueryData,
  TQueryKey extends QueryKey,
>(
  options: UseBaseQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  >,
  Observer: typeof QueryObserver,
  queryClient?: QueryClient,
  suspense?: typeof suspenseQueryPolicy,
): QueryObserverResult<TData, TError> {
  if (process.env.NODE_ENV !== 'production') {
    if (typeof options !== 'object' || Array.isArray(options)) {
      throw new Error(
        'Bad argument type. Starting with v5, only the "Object" form is allowed when calling query related functions. Please use the error stack to find the culprit call. More info here: https://tanstack.com/query/latest/docs/react/guides/migrating-to-v5#supports-a-single-signature-one-object',
      )
    }
  }

  const isRestoring = useIsRestoring()
  const errorResetBoundary = React.useContext(QueryErrorResetBoundaryContext)
  const client = useQueryClient(queryClient)
  const defaultedOptions: DefaultedQueryOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey
  > = client.defaultQueryOptions({ ...options })

  const query = client
    .getQueryCache()
    .get<TQueryFnData, TError, TQueryData, TQueryKey>(
      defaultedOptions.queryHash,
    )

  if (process.env.NODE_ENV !== 'production') {
    if (!defaultedOptions.queryFn) {
      console.error(
        `[${defaultedOptions.queryHash}]: No query function was provided or configured in the query defaults. More info here: https://tanstack.com/query/latest/docs/framework/react/guides/default-query-function`,
      )
    }
  }

  const shouldSubscribe = !isRestoring && options.subscribed !== false

  // Make sure results are optimistically set in fetching state before subscribing or updating options
  defaultedOptions._optimisticResults = isRestoring
    ? 'isRestoring'
    : shouldSubscribe
      ? 'optimistic'
      : undefined

  suspense?.prepare(defaultedOptions)
  prepareErrorBoundaryOptions(
    defaultedOptions,
    errorResetBoundary,
    query,
    suspense,
  )
  useClearResetErrorBoundary(errorResetBoundary)

  const observer = useObserver(
    client,
    () =>
      new Observer<TQueryFnData, TError, TData, TQueryData, TQueryKey>(
        client,
        defaultedOptions,
      ),
  )

  const reader = observer.createResultReader(
    defaultedOptions,
    suspense?.canFetchOnQueryChange,
  )

  React.useEffect(() => {
    reader.commit()
  }, [reader])

  const result = React.useSyncExternalStore(
    React.useCallback(
      (onStoreChange) =>
        shouldSubscribe
          ? observer.subscribe(notifyManager.batchCalls(onStoreChange))
          : noop,
      [observer, shouldSubscribe],
    ),
    reader.getSnapshot,
    reader.getSnapshot,
  )

  // Read after useSyncExternalStore, so that use() can wait for the snapshot React chose to render.
  // It makes no difference yet, but it will when the server has a snapshot of its own.
  suspense?.read(result, defaultedOptions, client, errorResetBoundary, observer)

  // Handle error boundary
  if (
    getHasError(
      result,
      errorResetBoundary,
      defaultedOptions.throwOnError,
      query ??
        client
          .getQueryCache()
          .get<TQueryFnData, TError, TQueryData, TQueryKey>(
            defaultedOptions.queryHash,
          ),
      suspense,
    )
  ) {
    throw result.error
  }

  // Handle result property usage tracking
  return !defaultedOptions.notifyOnChangeProps
    ? observer.trackResult(result)
    : result
}
