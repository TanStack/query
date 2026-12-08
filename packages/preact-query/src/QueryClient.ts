import {
  QueryClient as CoreQueryClient,
  getDefaultOptions as coreGetDefaultOptions,
  getMutationDefaults as coreGetMutationDefaults,
  getQueryDefaults as coreGetQueryDefaults,
  setDefaultOptions as coreSetDefaultOptions,
  setMutationDefaults as coreSetMutationDefaults,
  setQueryDefaults as coreSetQueryDefaults,
} from '@tanstack/query-core'
import type {
  DefaultOptions as CoreDefaultOptions,
  QueryClientConfig as CoreQueryClientConfig,
  DefaultError,
  MutationKey,
  QueryKey,
} from '@tanstack/query-core'
import type {
  AdapterErrorRule,
  UseBaseQueryOptions,
  UseMutationOptions,
} from './types'

/** Client defaults, including the adapter's error boundary options. */
export interface DefaultOptions<
  TError = DefaultError,
> extends CoreDefaultOptions<TError> {
  /** Default query options, including whether to throw errors to an error boundary. */
  queries?: CoreDefaultOptions<TError>['queries'] &
    Pick<UseBaseQueryOptions<unknown, TError>, 'throwOnError'>
  /** Default mutation options, including whether to throw errors to an error boundary. */
  mutations?: CoreDefaultOptions<TError>['mutations'] &
    Pick<UseMutationOptions<unknown, TError, unknown>, 'throwOnError'>
}

/** Configuration for a query client with adapter-specific defaults. */
export interface QueryClientConfig extends CoreQueryClientConfig {
  /** Default options for all queries and mutations created through this client. */
  defaultOptions?: DefaultOptions
}

/** The client shared with query-core. */
export type QueryClient = CoreQueryClient

/** Reads the client defaults, including adapter-specific error handling. */
export const getDefaultOptions: (client: QueryClient) => DefaultOptions =
  coreGetDefaultOptions
/** Sets the global defaults, including adapter-specific error handling. */
export const setDefaultOptions: (
  client: QueryClient,
  options: DefaultOptions,
) => void = coreSetDefaultOptions

/** Sets default observer options for matching query keys. */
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
      UseBaseQueryOptions<TQueryFnData, TError, TData, TQueryData>,
      'queryKey' | 'subscribed'
    >
  >,
) => void = coreSetQueryDefaults

/** Reads defaults assigned to matching query keys. */
export const getQueryDefaults: (
  client: QueryClient,
  queryKey: QueryKey,
) => ReturnType<typeof coreGetQueryDefaults> & {
  throwOnError?: AdapterErrorRule<any, any, any, any>
} = coreGetQueryDefaults

/** Sets default observer options for matching mutation keys. */
export const setMutationDefaults: <
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  client: QueryClient,
  mutationKey: MutationKey,
  options: Omit<
    UseMutationOptions<TData, TError, TVariables, TOnMutateResult>,
    'mutationKey'
  >,
) => void = coreSetMutationDefaults

/** Reads defaults assigned to matching mutation keys. */
export const getMutationDefaults: (
  client: QueryClient,
  mutationKey: MutationKey,
) => ReturnType<typeof coreGetMutationDefaults> &
  Pick<UseMutationOptions<any, any, any, any>, 'throwOnError'> =
  coreGetMutationDefaults

/** Creates a query client. The constructor is shared with query-core. */
export const QueryClient: {
  new (config?: QueryClientConfig): QueryClient
  readonly prototype: QueryClient
} = CoreQueryClient
