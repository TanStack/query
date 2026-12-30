import * as core from '@tanstack/query-core'
import { nextTick } from 'vue'
import { cloneDeepUnref } from './utils'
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
  SkipToken,
  Updater,
} from '@tanstack/query-core'
import type {
  MaybeRef,
  MaybeRefDeep,
  MaybeRefOrGetter,
  NoUnknown,
} from './types'

/** Applies NoInfer to each member so TypeScript can check object literals against nullable data. */
export type DistributiveNoInfer<T> = T extends unknown ? NoInfer<T> : never

/** Excludes skipToken from the query function. */
export type WithoutSkipToken<T extends { queryFn?: unknown }> = Omit<
  T,
  'queryFn'
> & {
  queryFn?: Exclude<T['queryFn'], SkipToken>
}

/** Allows refs in execution options and a getter for the query key. */
export type VueQueryExecutionOptions<
  TOptions extends { queryKey: unknown },
  TAllowSkipToken extends boolean = true,
> = MaybeRef<{
  [Property in keyof TOptions]: Property extends 'queryFn'
    ? MaybeRefDeep<
        TAllowSkipToken extends true
          ? TOptions[Property] | symbol
          : Exclude<TOptions[Property], SkipToken>
      >
    : Property extends 'queryKey'
      ? MaybeRefOrGetter<MaybeRefDeep<TOptions[Property]>>
      : MaybeRefDeep<TOptions[Property]>
}>

/**
 * Counts matching queries that are fetching, including background fetches.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @returns The number of fetching queries.
 */
export function isFetching(
  client: core.QueryClient,
  filters: MaybeRefDeep<Omit<QueryFilters, 'fetchStatus'>> = {},
): number {
  return core.isFetching(client, cloneDeepUnref(filters))
}

/**
 * Counts pending mutations. The default predicate receives unknown data and a DefaultError.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @returns The number of matching mutations.
 */
export function isMutating<
  TMutationFilters extends MutationFilters<any, any> = MutationFilters,
>(
  client: core.QueryClient,
  filters?: NoInfer<Omit<TMutationFilters, 'status'>>,
): number

/**
 * Counts pending mutations. The default predicate receives unknown data and a DefaultError.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @returns The number of matching mutations.
 */
export function isMutating(
  client: core.QueryClient,
  filters?: MaybeRefDeep<Omit<MutationFilters, 'status'>>,
): number

export function isMutating(
  client: core.QueryClient,
  filters: MaybeRefDeep<Omit<MutationFilters, 'status'>> = {},
): number {
  return core.isMutating(client, cloneDeepUnref(filters))
}

/**
 * Reads cached data once, without subscribing to updates.
 * @param client - The client that owns the cache.
 * @param queryKey - The query key. Refs in the key are unwrapped.
 * @returns The cached data, or `undefined` if absent.
 */
export function getQueryData<
  TData = unknown,
  TTaggedQueryKey extends QueryKey = QueryKey,
>(
  client: core.QueryClient,
  queryKey: TTaggedQueryKey,
): InferDataFromTag<TData, TTaggedQueryKey> | undefined

/**
 * Reads cached data once, without subscribing to updates.
 * @param client - The client that owns the cache.
 * @param queryKey - The query key. Refs in the key are unwrapped.
 * @returns The cached data, or `undefined` if absent.
 */
export function getQueryData<TData = unknown>(
  client: core.QueryClient,
  queryKey: MaybeRefDeep<QueryKey>,
): TData | undefined

export function getQueryData<TData = unknown>(
  client: core.QueryClient,
  queryKey: MaybeRefDeep<QueryKey>,
): TData | undefined {
  return core.getQueryData(client, cloneDeepUnref(queryKey))
}

/**
 * Reads data for matching queries without subscribing to updates.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @returns Pairs of query keys and cached data.
 */
export function getQueriesData<TData = unknown>(
  client: core.QueryClient,
  filters: MaybeRefDeep<QueryFilters>,
): Array<[QueryKey, TData | undefined]> {
  return core.getQueriesData(client, cloneDeepUnref(filters))
}

/**
 * Updates cached data for one key. An undefined update leaves the cache unchanged.
 * @param client - The client that owns the cache.
 * @param queryKey - The query key. Refs in the key are unwrapped.
 * @param updater - New data or a function of the previous data.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns The updated data, or `undefined` if no update was made.
 */
export function setQueryData<
  TQueryFnData = unknown,
  TTaggedQueryKey extends QueryKey = QueryKey,
  TInferredQueryFnData = InferDataFromTag<TQueryFnData, TTaggedQueryKey>,
>(
  client: core.QueryClient,
  queryKey: TTaggedQueryKey,
  updater: Updater<
    InferDataFromTag<NoInfer<TQueryFnData>, TTaggedQueryKey> | undefined,
    DistributiveNoInfer<TInferredQueryFnData> | undefined
  >,
  options?: MaybeRefDeep<SetDataOptions>,
): NoInfer<TInferredQueryFnData> | undefined

/**
 * Updates cached data for one key. An undefined update leaves the cache unchanged.
 * @param client - The client that owns the cache.
 * @param queryKey - The query key. Refs in the key are unwrapped.
 * @param updater - New data or a function of the previous data.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns The updated data, or `undefined` if no update was made.
 */
export function setQueryData<TQueryFnData, TData = NoUnknown<TQueryFnData>>(
  client: core.QueryClient,
  queryKey: MaybeRefDeep<QueryKey>,
  updater: Updater<
    NoInfer<TData> | undefined,
    DistributiveNoInfer<TData> | undefined
  >,
  options?: MaybeRefDeep<SetDataOptions>,
): NoInfer<TData> | undefined

export function setQueryData<TData>(
  client: core.QueryClient,
  queryKey: MaybeRefDeep<QueryKey>,
  updater: Updater<TData | undefined, TData | undefined>,
  options: MaybeRefDeep<SetDataOptions> = {},
): NoInfer<TData> | undefined {
  return core.setQueryData<TData>(
    client,
    cloneDeepUnref(queryKey),
    updater,
    cloneDeepUnref(options),
  )
}

/**
 * Updates existing queries that match the filters.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @param updater - New data or a function of the previous data.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns Pairs of query keys and updated data.
 */
export function setQueriesData<TData>(
  client: core.QueryClient,
  filters: MaybeRefDeep<QueryFilters>,
  updater: Updater<TData | undefined, TData | undefined>,
  options: MaybeRefDeep<SetDataOptions> = {},
): Array<[QueryKey, TData | undefined]> {
  return core.setQueriesData(
    client,
    cloneDeepUnref(filters),
    updater,
    cloneDeepUnref(options),
  )
}

/**
 * Reads the current state of one query without subscribing to updates.
 * @param client - The client that owns the cache.
 * @param queryKey - The query key. Refs in the key are unwrapped.
 * @returns The query state, or `undefined` if absent.
 */
export function getQueryState<
  TQueryFnData = unknown,
  TError = DefaultError,
  TTaggedQueryKey extends QueryKey = QueryKey,
  TInferredQueryFnData = InferDataFromTag<TQueryFnData, TTaggedQueryKey>,
  TInferredError = InferErrorFromTag<TError, TTaggedQueryKey>,
>(
  client: core.QueryClient,
  queryKey: TTaggedQueryKey,
): QueryState<TInferredQueryFnData, TInferredError> | undefined

/**
 * Reads the current state of one query without subscribing to updates.
 * @param client - The client that owns the cache.
 * @param queryKey - The query key. Refs in the key are unwrapped.
 * @returns The query state, or `undefined` if absent.
 */
export function getQueryState<TData = unknown, TError = DefaultError>(
  client: core.QueryClient,
  queryKey: MaybeRefDeep<QueryKey>,
): QueryState<TData, TError> | undefined

export function getQueryState<TData = unknown, TError = DefaultError>(
  client: core.QueryClient,
  queryKey: MaybeRefDeep<QueryKey>,
): QueryState<TData, TError> | undefined {
  return core.getQueryState(client, cloneDeepUnref(queryKey))
}

/**
 * Removes matching queries from the cache.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 */
export function removeQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
  client: core.QueryClient,
  filters?: QueryFilters<TTaggedQueryKey>,
): void

export function removeQueries(
  client: core.QueryClient,
  filters: MaybeRefDeep<QueryFilters> = {},
): void {
  core.removeQueries(client, cloneDeepUnref(filters))
}

/**
 * Resets matching queries to their initial state and refetches active matches.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise that resolves after refetching.
 */
export function resetQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
  client: core.QueryClient,
  filters?: QueryFilters<TTaggedQueryKey>,
  options?: MaybeRefDeep<ResetOptions>,
): Promise<void>

export function resetQueries(
  client: core.QueryClient,
  filters: MaybeRefDeep<QueryFilters> = {},
  options: MaybeRefDeep<ResetOptions> = {},
): Promise<void> {
  return core.resetQueries(
    client,
    cloneDeepUnref(filters),
    cloneDeepUnref(options),
  )
}

/**
 * Cancels matching requests and reverts their state by default.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise that resolves after cancellation.
 */
export function cancelQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
  client: core.QueryClient,
  filters?: QueryFilters<TTaggedQueryKey>,
  options?: MaybeRefDeep<CancelOptions>,
): Promise<void>

export function cancelQueries(
  client: core.QueryClient,
  filters: MaybeRefDeep<QueryFilters> = {},
  options: MaybeRefDeep<CancelOptions> = {},
): Promise<void> {
  return core.cancelQueries(
    client,
    cloneDeepUnref(filters),
    cloneDeepUnref(options),
  )
}

/**
 * Invalidates matching queries immediately and refetches active matches on the next Vue tick.
 * @param client - The client that owns the cache.
 * @param filters - Selects which queries to invalidate and refetch. A getter is called once
 * and refs in its result are unwrapped before matching. Omit to invalidate all queries.
 * @param options - Options for the refetch, such as `cancelRefetch` and `throwOnError`.
 * @returns A promise that resolves after refetching, or immediately for `refetchType: 'none'`.
 */
export function invalidateQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
  client: core.QueryClient,
  filters:
    | InvalidateQueryFilters<TTaggedQueryKey>
    | (() => InvalidateQueryFilters<TTaggedQueryKey>) = {},
  options: MaybeRefDeep<InvalidateOptions> = {},
): Promise<void> {
  const filtersCloned = cloneDeepUnref<InvalidateQueryFilters>(
    typeof filters === 'function' ? filters() : filters,
  )
  const optionsCloned = cloneDeepUnref(options)

  core.invalidateQueries(
    client,
    { ...filtersCloned, refetchType: 'none' },
    optionsCloned,
  )

  if (filtersCloned.refetchType === 'none') {
    return Promise.resolve()
  }

  const refetchFilters: RefetchQueryFilters = {
    ...filtersCloned,
    type: filtersCloned.refetchType ?? filtersCloned.type ?? 'active',
  }

  // Let Vue apply reactive option changes before refetching.
  return nextTick().then(() => {
    return core.refetchQueries(client, refetchFilters, optionsCloned)
  })
}

/**
 * Refetches matching queries that can be fetched.
 * @param client - The client that owns the cache.
 * @param filters - Selects matching entries. An empty filter matches all entries.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise that resolves after refetching.
 */
export function refetchQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
  client: core.QueryClient,
  filters?: RefetchQueryFilters<TTaggedQueryKey>,
  options?: MaybeRefDeep<RefetchOptions>,
): Promise<void>

export function refetchQueries(
  client: core.QueryClient,
  filters: MaybeRefDeep<RefetchQueryFilters> = {},
  options: MaybeRefDeep<RefetchOptions> = {},
): Promise<void> {
  return core.refetchQueries(
    client,
    cloneDeepUnref(filters),
    cloneDeepUnref(options),
  )
}

/**
 * Runs a query once. Call a top-level options getter before passing its result.
 * @param client - The client that owns the cache.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise for the data, or `undefined` if skipped.
 */
export function query<
  TQueryFnData,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
>(
  client: core.QueryClient,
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
 * @param client - The client that owns the cache.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise for the data, or `undefined` if skipped.
 */
export function query<
  TQueryFnData,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
>(
  client: core.QueryClient,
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
 * @param client - The client that owns the cache.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise for the data, or `undefined` if skipped.
 */
export function query<
  TQueryFnData,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
>(
  client: core.QueryClient,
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

export function query<
  TQueryFnData,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
>(
  client: core.QueryClient,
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
  return core.query(
    client,
    cloneDeepUnref(
      options as MaybeRefDeep<
        QueryExecuteOptions<
          TQueryFnData,
          TError,
          TData,
          TQueryData,
          TQueryKey,
          TPageParam
        >
      >,
    ),
  )
}

/**
 * Runs an infinite query once. Call a top-level options getter before passing its result.
 * @param client - The client that owns the cache.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise for the infinite data, or `undefined` if skipped.
 */
export function infiniteQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = InfiniteData<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  client: core.QueryClient,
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
 * @param client - The client that owns the cache.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise for the infinite data, or `undefined` if skipped.
 */
export function infiniteQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = InfiniteData<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  client: core.QueryClient,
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
 * @param client - The client that owns the cache.
 * @param options - Options for this operation. Refs are unwrapped before execution.
 * @returns A promise for the infinite data, or `undefined` if skipped.
 */
export function infiniteQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = InfiniteData<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  client: core.QueryClient,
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

export function infiniteQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = InfiniteData<TQueryFnData>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  client: core.QueryClient,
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
  return core.infiniteQuery(client, cloneDeepUnref(options))
}
