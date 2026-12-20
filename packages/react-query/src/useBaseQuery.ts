'use client'
import { noop, notifyManager } from '@tanstack/query-core'
import * as React from 'react'
import { useIsRestoring } from './IsRestoringProvider'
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
  QueryClient,
  QueryKey,
  QueryObserver,
  QueryObserverOptions,
  QueryObserverResult,
} from '@tanstack/query-core'
import type { UseBaseQueryOptions } from './types'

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

  const isRestoring = useIsRestoring()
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
  const result = observer.getOptimisticResult(defaultedOptions)

  React.useEffect(() => {
    observer.setOptions(defaultedOptions)
  }, [defaultedOptions, observer])

  const shouldSubscribe = !isRestoring && subscribed

  // The observer's current result is a new object whenever any of its fields
  // changes (e.g. `isStale` or `fetchStatus`). The observer only notifies for
  // changes to the props the component reads, but React also compares the
  // snapshot when it subscribes again (e.g. when an `<Activity>` is shown
  // again), so returning the raw result would re-render the component for
  // fields it never read. Keep the previous snapshot unless a read prop changed.
  const [trackedProps] = React.useState(
    () => new Set<keyof QueryObserverResult>(),
  )
  const snapshotRef =
    React.useRef<QueryObserverResult<TData, TError>>(undefined)
  const getSnapshot = React.useCallback(() => {
    const next = observer.getCurrentResult()
    const previous = snapshotRef.current
    if (
      previous === undefined ||
      previous === next ||
      hasReadPropChanged(observer.options, trackedProps, previous, next)
    ) {
      snapshotRef.current = next
    }
    return snapshotRef.current
  }, [observer, trackedProps])

  React.useSyncExternalStore(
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
    getSnapshot,
    getSnapshot,
  )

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
      query,
      suspense: defaultedOptions.suspense,
    })
  ) {
    throw result.error
  }

  // Handle result property usage tracking
  return !defaultedOptions.notifyOnChangeProps
    ? observer.trackResult(result, (key) => trackedProps.add(key))
    : result
}

/**
 * Whether `next` differs from `previous` in a prop the component reads, using
 * the same rule `QueryObserver` uses to decide whether to notify its listeners.
 * @param options - The observer's options (`notifyOnChangeProps`, `throwOnError`).
 * @param trackedProps - The result props the component has read.
 * @param previous - The snapshot the component last rendered with.
 * @param next - The observer's current result.
 * @returns `true` when the component should render with `next`.
 */
function hasReadPropChanged(
  options: Pick<
    QueryObserverOptions<any, any, any, any, any>,
    'notifyOnChangeProps' | 'throwOnError'
  >,
  trackedProps: Set<keyof QueryObserverResult>,
  previous: QueryObserverResult<any, any>,
  next: QueryObserverResult<any, any>,
): boolean {
  const { notifyOnChangeProps } = options
  const notifyOnChangePropsValue =
    typeof notifyOnChangeProps === 'function'
      ? notifyOnChangeProps()
      : notifyOnChangeProps

  if (
    notifyOnChangePropsValue === 'all' ||
    (!notifyOnChangePropsValue && !trackedProps.size)
  ) {
    return true
  }

  if (options.throwOnError && next.error !== previous.error) {
    return true
  }

  for (const key of notifyOnChangePropsValue ?? trackedProps) {
    if (
      next[key as keyof QueryObserverResult] !==
      previous[key as keyof QueryObserverResult]
    ) {
      return true
    }
  }
  return false
}
