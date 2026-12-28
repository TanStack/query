'use client'
import { noop, notifyManager } from '@tanstack/query-core'
import * as React from 'react'
import { useRestoringContext } from './IsRestoringProvider'
import { useQueryClient } from './QueryClientProvider'
import { useQueryErrorResetBoundary } from './QueryErrorResetBoundary'
import {
  ensurePreventErrorBoundaryRetry,
  getHasError,
  useClearResetErrorBoundary,
} from './errorBoundaryUtils'
import {
  ensureSuspenseTimers,
  fetchOptimistic,
  shouldSuspend,
} from './suspense'
import type {
  InfiniteQueryObserverResult,
  QueryClient,
  QueryKey,
  QueryObserver,
  QueryObserverResult,
  QueryState,
} from '@tanstack/query-core'
import type { UseBaseQueryOptions } from './types'

// React reads this marker only while hydrating a query that persistence changed.
const preRestoreSnapshot = Symbol()

/**
 * Base implementation shared by `useQuery`, `useInfiniteQuery`, `useSuspenseQuery`, and
 * `useSuspenseInfiniteQuery`.
 * @param options - The options passed to the calling hook.
 * @param Observer - The observer class from query-core (`QueryObserver` or
 * `InfiniteQueryObserver`).
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest
 * context will be used.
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
): QueryObserverResult<TData, TError> {
  if (process.env.NODE_ENV !== 'production') {
    if (typeof options !== 'object' || Array.isArray(options)) {
      throw new Error(
        'Bad argument type. Starting with v5, only the "Object" form is allowed when calling query related functions. Please use the error stack to find the culprit call. More info here: https://tanstack.com/query/latest/docs/react/guides/migrating-to-v5#supports-a-single-signature-one-object',
      )
    }
  }

  const restoration = useRestoringContext()
  const isRestoring =
    typeof restoration === 'boolean' ? restoration : restoration.isRestoring
  const errorResetBoundary = useQueryErrorResetBoundary()
  const client = useQueryClient(queryClient)
  const defaultedOptions = client.defaultQueryOptions(options)

  const query = client
    .getQueryCache()
    .get<TQueryFnData, TError, TQueryData, TQueryKey>(
      defaultedOptions.queryHash,
    )

  if (process.env.NODE_ENV !== 'production') {
    if (!defaultedOptions.queryFn) {
      console.error(
        `[${defaultedOptions.queryHash}]: No queryFn was passed as an option, and no default queryFn was found. The queryFn parameter is only optional when using a default queryFn. More info here: https://tanstack.com/query/latest/docs/framework/react/guides/default-query-function`,
      )
    }
  }

  const subscribed = options.subscribed !== false

  // Make sure results are optimistically set in fetching state before subscribing or updating options
  defaultedOptions._optimisticResults = isRestoring
    ? 'isRestoring'
    : subscribed
      ? 'optimistic'
      : undefined

  ensureSuspenseTimers(defaultedOptions)
  ensurePreventErrorBoundaryRetry(defaultedOptions, errorResetBoundary, query)
  useClearResetErrorBoundary(errorResetBoundary)

  const [observer] = React.useState(
    () =>
      new Observer<TQueryFnData, TError, TData, TQueryData, TQueryKey>(
        client,
        defaultedOptions,
      ),
  )

  // note: this must be called before useSyncExternalStore
  const optimisticResult = observer.getOptimisticResult(defaultedOptions)

  React.useEffect(() => {
    observer.setOptions(defaultedOptions)
  }, [defaultedOptions, observer])

  const shouldSubscribe = !isRestoring && subscribed
  const restoreSnapshot =
    typeof restoration !== 'boolean' &&
    restoration.client === client &&
    !defaultedOptions.suspense
      ? restoration
      : undefined
  const subscribedResult = React.useSyncExternalStore<
    QueryObserverResult<TData, TError> | typeof preRestoreSnapshot
  >(
    React.useCallback(
      (onStoreChange) => {
        const unsubscribe = shouldSubscribe
          ? observer.subscribe(notifyManager.batchCalls(onStoreChange))
          : noop

        // Update result to make sure we did not miss any query updates
        // between creating the observer and subscribing to it.
        observer.updateResult()

        return unsubscribe
      },
      [observer, shouldSubscribe],
    ),
    () => observer.getCurrentResult(),
    () =>
      restoreSnapshot?.states.has(defaultedOptions.queryHash)
        ? preRestoreSnapshot
        : observer.getCurrentResult(),
  )

  let result = optimisticResult
  if (subscribedResult === preRestoreSnapshot && restoreSnapshot) {
    const replayClient = restoreSnapshot.getReplayClient()
    const state = restoreSnapshot.states.get(defaultedOptions.queryHash) as
      | QueryState<TQueryData, TError>
      | undefined
    const snapshotOptions = {
      ...defaultedOptions,
      _optimisticResults: 'isRestoring' as const,
      gcTime: Infinity,
    }
    // Hooks for the same key need to share initialData as they do during SSR.
    const replayQuery = replayClient
      .getQueryCache()
      .build(replayClient, snapshotOptions, state)
    const snapshotObserver = new Observer<
      TQueryFnData,
      TError,
      TData,
      TQueryData,
      TQueryKey
    >(replayClient, snapshotOptions)
    const snapshotResult = snapshotObserver.getCurrentResult()
    let isStale = snapshotResult.isStale
    // Preserve live freshness for time-based staleness with the same duration.
    if (
      isStale !== optimisticResult.isStale &&
      snapshotResult.isEnabled &&
      optimisticResult.isEnabled &&
      replayQuery.state.data !== undefined &&
      query?.state.data !== undefined &&
      !replayQuery.state.isInvalidated &&
      !query.state.isInvalidated
    ) {
      const staleTime = defaultedOptions.staleTime ?? 0
      const liveStaleTime =
        typeof staleTime === 'function' ? staleTime(query) : staleTime
      if (
        Number.isFinite(liveStaleTime) &&
        (typeof staleTime !== 'function' ||
          liveStaleTime === staleTime(replayQuery))
      ) {
        isStale = optimisticResult.isStale
      }
    }

    result = {
      ...snapshotResult,
      isStale,
      refetch: optimisticResult.refetch,
    }
    if ('fetchNextPage' in optimisticResult) {
      const live = optimisticResult as InfiniteQueryObserverResult<
        TData,
        TError
      >
      Object.assign(result, {
        fetchNextPage: live.fetchNextPage,
        fetchPreviousPage: live.fetchPreviousPage,
      })
    }
    snapshotObserver.destroy()
  }

  // Handle suspense
  if (shouldSuspend(defaultedOptions, result)) {
    throw fetchOptimistic(defaultedOptions, observer, errorResetBoundary)
  }

  // Handle error boundary
  if (
    getHasError({
      result,
      errorResetBoundary,
      throwOnError: defaultedOptions.throwOnError,
      query:
        query ??
        client
          .getQueryCache()
          .get<TQueryFnData, TError, TQueryData, TQueryKey>(
            defaultedOptions.queryHash,
          ),
      suspense: defaultedOptions.suspense,
    })
  ) {
    throw result.error
  }

  // Handle result property usage tracking
  return !defaultedOptions.notifyOnChangeProps
    ? observer.trackResult(result)
    : result
}
