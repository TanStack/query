import {
  QueryClient as QueryCoreClient,
  getDefaultOptions as coreGetDefaultOptions,
  getMutationDefaults as coreGetMutationDefaults,
  getQueryDefaults as coreGetQueryDefaults,
  setDefaultOptions as coreSetDefaultOptions,
  setMutationDefaults as coreSetMutationDefaults,
  setQueryDefaults as coreSetQueryDefaults,
} from '@tanstack/query-core'
import type {
  DefaultOptions as CoreDefaultOptions,
  DefaultError,
  InfiniteData,
  MutationKey,
  OmitKeyof,
  QueryClientConfig as QueryCoreClientConfig,
  InfiniteQueryObserverOptions as QueryCoreInfiniteQueryObserverOptions,
  QueryObserverOptions as QueryCoreObserverOptions,
  QueryKey,
} from '@tanstack/query-core'
import type { MutationOptions, ThrowOnError } from './types'

/**
 * The core `QueryObserverOptions`, with Solid's `reconcile` option added.
 * @template TQueryFnData - The type your `queryFn` resolves to.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryData - The type of the data actually held in the query cache.
 * @template TQueryKey - The type of your `queryKey`.
 * @template TPageParam - The type of the parameter passed to `queryFn` to fetch a given page, when this type
 * is shared with an infinite query's observer options. Defaults to `never` for regular queries.
 */
export interface QueryObserverOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
> extends OmitKeyof<
  QueryCoreObserverOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryData,
    TQueryKey,
    TPageParam
  >,
  'structuralSharing'
> {
  /**
   * A boolean or predicate that sends errors to the nearest error boundary.
   * This option is ignored when `notifyOnChangeProps` is `'none'`.
   * @defaultValue false
   */
  throwOnError?: ThrowOnError<TQueryFnData, TError, TQueryData, TQueryKey>
  /**
   * Set this to a reconciliation key to enable reconciliation between query results.
   * Set this to `false` to disable reconciliation between query results.
   * Set this to a function which accepts the old and new data and returns resolved data of the same type to implement custom reconciliation logic.
   * Defaults reconciliation to false.
   */
  reconcile?:
    | string
    | false
    | ((oldData: TData | undefined, newData: TData) => TData)
}

/**
 * The core `InfiniteQueryObserverOptions`, with Solid's `reconcile` option added.
 * @template TQueryFnData - The type of a single page, as your `queryFn` resolves it.
 * @template TError - The type of errors your `queryFn` may throw.
 * @template TData - The type `data` ends up as after `select` runs.
 * @template TQueryKey - The type of your `queryKey`.
 * @template TPageParam - The type of the parameter passed to `queryFn` to fetch a given page.
 */
export interface InfiniteQueryObserverOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends OmitKeyof<
  QueryCoreInfiniteQueryObserverOptions<
    TQueryFnData,
    TError,
    TData,
    TQueryKey,
    TPageParam
  >,
  'structuralSharing'
> {
  /**
   * A boolean or predicate that sends errors to the nearest error boundary.
   * This option is ignored when `notifyOnChangeProps` is `'none'`.
   * @defaultValue false
   */
  throwOnError?: ThrowOnError<
    TQueryFnData,
    TError,
    InfiniteData<TQueryFnData, TPageParam>,
    TQueryKey
  >

  /**
   * Set this to a reconciliation key to enable reconciliation between query results.
   * Set this to `false` to disable reconciliation between query results.
   * Set this to a function which accepts the old and new data and returns resolved data of the same type to implement custom reconciliation logic.
   * Defaults reconciliation to false.
   */
  reconcile?:
    | string
    | false
    | ((oldData: TData | undefined, newData: TData) => TData)
}

/**
 * The default options a `QueryClient` applies to every query, with Solid's `reconcile` option added to
 * `queries`.
 * @template TError - The default type of errors thrown by queries and mutations using this `QueryClient`.
 */
export interface DefaultOptions<
  TError = DefaultError,
> extends CoreDefaultOptions<TError> {
  /**
   * Default options applied to every query, unless overridden per-query, including Solid's
   * `reconcile` option.
   */
  queries?: OmitKeyof<
    NonNullable<CoreDefaultOptions<TError>['queries']>,
    'structuralSharing'
  > &
    Pick<QueryObserverOptions<unknown, TError>, 'reconcile' | 'throwOnError'>
  /** Default mutation options, including whether to throw errors to an error boundary. */
  mutations?: CoreDefaultOptions<TError>['mutations'] &
    Pick<MutationOptions<unknown, TError, unknown>, 'throwOnError'>
}

/**
 * The config accepted by `new QueryClient(config)`, with Solid's extended {@link DefaultOptions}.
 */
export interface QueryClientConfig extends QueryCoreClientConfig {
  /**
   * The default options of the queries and mutations of this `QueryClient`.
   */
  defaultOptions?: DefaultOptions
}

/**
 * The core `@tanstack/query-core` `QueryClient`, typed so its `defaultOptions.queries` accepts Solid's
 * `reconcile` option.
 */
export class QueryClient extends QueryCoreClient {
  constructor(config: QueryClientConfig = {}) {
    super(config)
  }
}

/** Reads the global defaults, including Solid query and error boundary options. */
export const getDefaultOptions: (client: QueryClient) => DefaultOptions =
  coreGetDefaultOptions

/** Sets the global defaults, including Solid query and error boundary options. */
export const setDefaultOptions: (
  client: QueryClient,
  options: DefaultOptions,
) => void = coreSetDefaultOptions

/** Reads the defaults registered for queries matching the key. */
export const getQueryDefaults: (
  client: QueryClient,
  queryKey: QueryKey,
) => ReturnType<typeof coreGetQueryDefaults> &
  Pick<QueryObserverOptions<any, any, any, any>, 'throwOnError'> =
  coreGetQueryDefaults

/** Reads the defaults registered for mutations matching the key. */
export const getMutationDefaults: (
  client: QueryClient,
  mutationKey: MutationKey,
) => ReturnType<typeof coreGetMutationDefaults> &
  Pick<MutationOptions<any, any, any, any>, 'throwOnError'> =
  coreGetMutationDefaults

/** Sets the defaults for queries matching the key. */
export const setQueryDefaults: <
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryData = TQueryFnData,
>(
  client: QueryClient,
  queryKey: QueryKey,
  options: Partial<
    Omit<
      QueryObserverOptions<TQueryFnData, TError, TData, TQueryData>,
      'queryKey' | 'reconcile'
    >
  >,
) => void = coreSetQueryDefaults

/** Sets the defaults for mutations matching the key. */
export const setMutationDefaults: <
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  client: QueryClient,
  mutationKey: MutationKey,
  options: Omit<
    MutationOptions<TData, TError, TVariables, TOnMutateResult>,
    'mutationKey'
  >,
) => void = coreSetMutationDefaults
