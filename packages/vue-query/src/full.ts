import { clear } from '@tanstack/query-core'
import {
  cancelQueries,
  getQueriesData,
  getQueryData,
  getQueryState,
  infiniteQuery,
  invalidateQueries,
  isFetching,
  isMutating,
  query,
  refetchQueries,
  removeQueries,
  resetQueries,
  setQueriesData,
  setQueryData,
} from './clientFunctions'
import { QueryClient as BaseQueryClient } from './queryClient'
import { useQueryClient as useBaseClient } from './useQueryClient'
import { createVueQueryPlugin } from './vueQueryPlugin'
import type {
  CancelOptions,
  DefaultError,
  InferDataFromTag,
  InferErrorFromTag,
  InfiniteData,
  InfiniteQueryExecuteOptions,
  InvalidateOptions,
  InvalidateQueryFilters,
  MutationFilters,
  QueryExecuteOptions,
  QueryFilters,
  QueryKey,
  QueryState,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  SetDataOptions,
  Updater,
} from '@tanstack/query-core'
import type {
  DistributiveNoInfer,
  VueQueryExecutionOptions,
  WithoutSkipToken,
} from './clientFunctions'
import type { MaybeRefDeep, NoUnknown } from './types'
import type { VueQueryPluginOptions as BasePluginOptions } from './vueQueryPlugin'

// oxlint-disable-next-line eslint-js/no-restricted-syntax
export * from './index'

/** A Vue client with methods for every named operation. */
export class QueryClient extends BaseQueryClient {
  /**
   * Counts matching queries that are fetching, including background fetches.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @returns The number of fetching queries.
   */
  isFetching(
    filters: MaybeRefDeep<Omit<QueryFilters, 'fetchStatus'>> = {},
  ): number {
    return isFetching(this, filters)
  }

  /**
   * Counts pending mutations. The default predicate receives unknown data and a DefaultError.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @returns The number of matching mutations.
   */
  isMutating<
    TMutationFilters extends MutationFilters<any, any> = MutationFilters,
  >(filters?: NoInfer<Omit<TMutationFilters, 'status'>>): number

  /**
   * Counts pending mutations. The default predicate receives unknown data and a DefaultError.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @returns The number of matching mutations.
   */
  isMutating(filters?: MaybeRefDeep<Omit<MutationFilters, 'status'>>): number

  isMutating(
    filters: MaybeRefDeep<Omit<MutationFilters, 'status'>> = {},
  ): number {
    return isMutating(this, filters)
  }

  /**
   * Reads cached data once, without subscribing to updates.
   * @param queryKey - The query key. Refs in the key are unwrapped.
   * @returns The cached data, or `undefined` if absent.
   */
  getQueryData<TData = unknown, TTaggedQueryKey extends QueryKey = QueryKey>(
    queryKey: TTaggedQueryKey,
  ): InferDataFromTag<TData, TTaggedQueryKey> | undefined

  /**
   * Reads cached data once, without subscribing to updates.
   * @param queryKey - The query key. Refs in the key are unwrapped.
   * @returns The cached data, or `undefined` if absent.
   */
  getQueryData<TData = unknown>(
    queryKey: MaybeRefDeep<QueryKey>,
  ): TData | undefined

  getQueryData<TData = unknown>(
    queryKey: MaybeRefDeep<QueryKey>,
  ): TData | undefined {
    return getQueryData(this, queryKey)
  }

  /**
   * Reads data for matching queries without subscribing to updates.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @returns Pairs of query keys and cached data.
   */
  getQueriesData<TData = unknown>(
    filters: MaybeRefDeep<QueryFilters>,
  ): Array<[QueryKey, TData | undefined]> {
    return getQueriesData(this, filters)
  }

  /**
   * Updates cached data for one key. An undefined update leaves the cache unchanged.
   * @param queryKey - The query key. Refs in the key are unwrapped.
   * @param updater - New data or a function of the previous data.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns The updated data, or `undefined` if no update was made.
   */
  setQueryData<
    TQueryFnData = unknown,
    TTaggedQueryKey extends QueryKey = QueryKey,
    TInferredQueryFnData = InferDataFromTag<TQueryFnData, TTaggedQueryKey>,
  >(
    queryKey: TTaggedQueryKey,
    updater: Updater<
      InferDataFromTag<NoInfer<TQueryFnData>, TTaggedQueryKey> | undefined,
      DistributiveNoInfer<TInferredQueryFnData> | undefined
    >,
    options?: MaybeRefDeep<SetDataOptions>,
  ): NoInfer<TInferredQueryFnData> | undefined

  /**
   * Updates cached data for one key. An undefined update leaves the cache unchanged.
   * @param queryKey - The query key. Refs in the key are unwrapped.
   * @param updater - New data or a function of the previous data.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns The updated data, or `undefined` if no update was made.
   */
  setQueryData<TQueryFnData, TData = NoUnknown<TQueryFnData>>(
    queryKey: MaybeRefDeep<QueryKey>,
    updater: Updater<
      NoInfer<TData> | undefined,
      DistributiveNoInfer<TData> | undefined
    >,
    options?: MaybeRefDeep<SetDataOptions>,
  ): NoInfer<TData> | undefined

  setQueryData<TData>(
    queryKey: MaybeRefDeep<QueryKey>,
    updater: Updater<TData | undefined, TData | undefined>,
    options: MaybeRefDeep<SetDataOptions> = {},
  ): NoInfer<TData> | undefined {
    return setQueryData<TData, TData>(this, queryKey, updater, options)
  }

  /**
   * Updates existing queries that match the filters.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @param updater - New data or a function of the previous data.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns Pairs of query keys and updated data.
   */
  setQueriesData<TData>(
    filters: MaybeRefDeep<QueryFilters>,
    updater: Updater<TData | undefined, TData | undefined>,
    options: MaybeRefDeep<SetDataOptions> = {},
  ): Array<[QueryKey, TData | undefined]> {
    return setQueriesData<TData>(this, filters, updater, options)
  }

  /**
   * Reads the current state of one query without subscribing to updates.
   * @param queryKey - The query key. Refs in the key are unwrapped.
   * @returns The query state, or `undefined` if absent.
   */
  getQueryState<
    TQueryFnData = unknown,
    TError = DefaultError,
    TTaggedQueryKey extends QueryKey = QueryKey,
    TInferredQueryFnData = InferDataFromTag<TQueryFnData, TTaggedQueryKey>,
    TInferredError = InferErrorFromTag<TError, TTaggedQueryKey>,
  >(
    queryKey: TTaggedQueryKey,
  ): QueryState<TInferredQueryFnData, TInferredError> | undefined

  /**
   * Reads the current state of one query without subscribing to updates.
   * @param queryKey - The query key. Refs in the key are unwrapped.
   * @returns The query state, or `undefined` if absent.
   */
  getQueryState<TData = unknown, TError = DefaultError>(
    queryKey: MaybeRefDeep<QueryKey>,
  ): QueryState<TData, TError> | undefined

  getQueryState<TData = unknown, TError = DefaultError>(
    queryKey: MaybeRefDeep<QueryKey>,
  ): QueryState<TData, TError> | undefined {
    return getQueryState(this, queryKey)
  }

  /**
   * Removes matching queries from the cache.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   */
  removeQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
    filters?: QueryFilters<TTaggedQueryKey>,
  ): void

  removeQueries(filters: QueryFilters = {}): void {
    removeQueries(this, filters)
  }

  /**
   * Resets matching queries to their initial state and refetches active matches.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise that resolves after refetching.
   */
  resetQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
    filters?: QueryFilters<TTaggedQueryKey>,
    options?: MaybeRefDeep<ResetOptions>,
  ): Promise<void>

  resetQueries(
    filters: QueryFilters = {},
    options: MaybeRefDeep<ResetOptions> = {},
  ): Promise<void> {
    return resetQueries(this, filters, options)
  }

  /**
   * Cancels matching requests and reverts their state by default.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise that resolves after cancellation.
   */
  cancelQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
    filters?: QueryFilters<TTaggedQueryKey>,
    options?: MaybeRefDeep<CancelOptions>,
  ): Promise<void>

  cancelQueries(
    filters: QueryFilters = {},
    options: MaybeRefDeep<CancelOptions> = {},
  ): Promise<void> {
    return cancelQueries(this, filters, options)
  }

  /**
   * Invalidates matching queries immediately and refetches active matches on the next Vue tick.
   * @param filters - Selects which queries to invalidate and refetch. A getter is called once
   * and refs in its result are unwrapped before matching. Omit to invalidate all queries.
   * @param options - Options for the refetch, such as `cancelRefetch` and `throwOnError`.
   * @returns A promise that resolves after refetching, or immediately for `refetchType: 'none'`.
   */
  invalidateQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
    filters:
      | InvalidateQueryFilters<TTaggedQueryKey>
      | (() => InvalidateQueryFilters<TTaggedQueryKey>) = {},
    options: MaybeRefDeep<InvalidateOptions> = {},
  ): Promise<void> {
    return invalidateQueries(this, filters, options)
  }

  /**
   * Refetches matching queries that can be fetched.
   * @param filters - Selects matching entries. An empty filter matches all entries.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise that resolves after refetching.
   */
  refetchQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
    filters?: RefetchQueryFilters<TTaggedQueryKey>,
    options?: MaybeRefDeep<RefetchOptions>,
  ): Promise<void>

  refetchQueries(
    filters: RefetchQueryFilters = {},
    options: MaybeRefDeep<RefetchOptions> = {},
  ): Promise<void> {
    return refetchQueries(this, filters, options)
  }

  /**
   * Runs a query once. Call a top-level options getter before passing its result.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise for the data, or `undefined` if skipped.
   */
  query<
    TQueryFnData,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(
    options: WithoutSkipToken<
      QueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryData,
        TQueryKey,
        TPageParam
      >
    >,
  ): Promise<TData>

  /**
   * Runs a query once. Call a top-level options getter before passing its result.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise for the data, or `undefined` if skipped.
   */
  query<
    TQueryFnData,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(
    options: VueQueryExecutionOptions<
      QueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryData,
        TQueryKey,
        TPageParam
      >,
      false
    >,
  ): Promise<TData>

  /**
   * Runs a query once. Call a top-level options getter before passing its result.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise for the data, or `undefined` if skipped.
   */
  query<
    TQueryFnData,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(
    options: VueQueryExecutionOptions<
      QueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryData,
        TQueryKey,
        TPageParam
      >
    >,
  ): Promise<TData | undefined>

  query<
    TQueryFnData,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(
    options: VueQueryExecutionOptions<
      QueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryData,
        TQueryKey,
        TPageParam
      >
    >,
  ): Promise<TData | undefined> {
    return query(this, options)
  }

  /**
   * Runs an infinite query once. Call a top-level options getter before passing its result.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise for the infinite data, or `undefined` if skipped.
   */
  infiniteQuery<
    TQueryFnData = unknown,
    TError = DefaultError,
    TData = InfiniteData<TQueryFnData>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: WithoutSkipToken<
      InfiniteQueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryKey,
        TPageParam
      >
    >,
  ): Promise<
    Array<TData> extends Array<InfiniteData<TQueryFnData>>
      ? InfiniteData<TQueryFnData, TPageParam>
      : TData
  >

  /**
   * Runs an infinite query once. Call a top-level options getter before passing its result.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise for the infinite data, or `undefined` if skipped.
   */
  infiniteQuery<
    TQueryFnData = unknown,
    TError = DefaultError,
    TData = InfiniteData<TQueryFnData>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: MaybeRefDeep<
      WithoutSkipToken<
        InfiniteQueryExecuteOptions<
          TQueryFnData,
          TError,
          TData,
          TQueryKey,
          TPageParam
        >
      >
    >,
  ): Promise<
    Array<TData> extends Array<InfiniteData<TQueryFnData>>
      ? InfiniteData<TQueryFnData, TPageParam>
      : TData
  >

  /**
   * Runs an infinite query once. Call a top-level options getter before passing its result.
   * @param options - Options for this operation. Refs are unwrapped before execution.
   * @returns A promise for the infinite data, or `undefined` if skipped.
   */
  infiniteQuery<
    TQueryFnData = unknown,
    TError = DefaultError,
    TData = InfiniteData<TQueryFnData>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: MaybeRefDeep<
      InfiniteQueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryKey,
        TPageParam
      >
    >,
  ): Promise<
    | undefined
    | (Array<TData> extends Array<InfiniteData<TQueryFnData>>
        ? InfiniteData<TQueryFnData, TPageParam>
        : TData)
  >

  infiniteQuery<
    TQueryFnData = unknown,
    TError = DefaultError,
    TData = InfiniteData<TQueryFnData>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: MaybeRefDeep<
      InfiniteQueryExecuteOptions<
        TQueryFnData,
        TError,
        TData,
        TQueryKey,
        TPageParam
      >
    >,
  ): Promise<
    | undefined
    | (Array<TData> extends Array<InfiniteData<TQueryFnData>>
        ? InfiniteData<TQueryFnData, TPageParam>
        : TData)
  > {
    return infiniteQuery(this, options)
  }

  /** Clears both caches. */
  clear(): void {
    clear(this)
  }
}

/** Options for installing the full Vue client. */
export type VueQueryPluginOptions = BasePluginOptions<QueryClient>
/** Installs a full client under the same injection key as the default plugin. */
export const VueQueryPlugin = /* @__PURE__ */ createVueQueryPlugin(QueryClient)

/**
 * Reads the full client installed by the Vue plugin.
 * @param id - Optional client key supplied to the plugin.
 * @returns The selected full client.
 * @throws {Error} If there is no provider or the client lacks methods in development.
 */
export function useQueryClient(id = ''): QueryClient {
  const client = useBaseClient(id)
  if (
    process.env.NODE_ENV !== 'production' &&
    !('invalidateQueries' in client)
  ) {
    throw new Error(
      'useQueryClient from /full requires a QueryClient from /full.',
    )
  }
  return client as QueryClient
}
