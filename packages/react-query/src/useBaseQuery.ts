'use client'
import { useQuery } from './useQuery'
import type {
  QueryClient,
  QueryKey,
  QueryObserver,
  QueryObserverResult,
} from '@tanstack/query-core'
import type { UseBaseQueryOptions } from './types'

/**
 * `useQuery` with its internal third parameter, for the hooks that are built on it.
 * @param options - The options passed to the calling hook.
 * @param queryClient - Use this to use a custom `QueryClient`. Otherwise, the one from the nearest
 * context will be used.
 * @param Observer - The observer class from query-core. By default, `QueryObserver` is used.
 * @returns The query result, tracking which properties are read unless `notifyOnChangeProps` is set.
 * @throws {Error} If `options` is not an object (outside production), or the query error when it should be
 * thrown to the nearest error boundary (see `throwOnError`).
 */
export const useBaseQuery = useQuery as <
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
  queryClient?: QueryClient,
  Observer?: typeof QueryObserver,
) => QueryObserverResult<TData, TError>
