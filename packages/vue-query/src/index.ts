// oxlint-disable-next-line tanstack-query/no-restricted-syntax
export * from '@tanstack/query-core'

export { useQueryClient } from './useQueryClient'
export { VueQueryPlugin } from './vueQueryPlugin'

export {
  QueryClient,
  countFetchingQueries,
  isMutating,
  getQueryData,
  getQueriesData,
  setQueryData,
  setQueriesData,
  getQueryState,
  removeQueries,
  resetQueries,
  cancelQueries,
  invalidateQueries,
  refetchQueries,
  query,
  infiniteQuery,
  getDefaultOptions,
  setDefaultOptions,
  setQueryDefaults,
  getQueryDefaults,
  setMutationDefaults,
  getMutationDefaults,
} from './queryClient'
export { QueryCache, findCachedQuery, findCachedQueries } from './queryCache'
export { queryOptions } from './queryOptions'
export type {
  QueryOptions,
  VueQueryEnabledOption,
  UseQueryOptions,
  UndefinedInitialQueryOptions,
  DefinedInitialQueryOptions,
  UndefinedInitialQueryOptionsWithDataTag,
  DefinedInitialQueryOptionsWithDataTag,
} from './queryOptions'
export { infiniteQueryOptions } from './infiniteQueryOptions'
export type {
  DefinedInitialDataInfiniteOptions,
  UndefinedInitialDataInfiniteOptions,
} from './infiniteQueryOptions'
export { MutationCache } from './mutationCache'
export { mutationOptions } from './mutationOptions'
export { useQuery } from './useQuery'
export { useQueries } from './useQueries'
export { useInfiniteQuery } from './useInfiniteQuery'
export { usePrefetchQuery } from './usePrefetchQuery'
export { usePrefetchInfiniteQuery } from './usePrefetchInfiniteQuery'
export { useMutation } from './useMutation'
export { useIsFetching } from './useIsFetching'
export { useIsMutating, useMutationState } from './useMutationState'
export { VUE_QUERY_CLIENT } from './utils'

export type { UsePrefetchQueryOptions } from './usePrefetchQuery'
export type { UsePrefetchInfiniteQueryOptions } from './usePrefetchInfiniteQuery'
export type { UseQueryReturnType, UseQueryDefinedReturnType } from './useQuery'
export type {
  UseInfiniteQueryOptions,
  UseInfiniteQueryReturnType,
  UseInfiniteQueryDefinedReturnType,
} from './useInfiniteQuery'
export type {
  MutationResult,
  UseMutationOptions,
  UseMutationReturnType,
} from './useMutation'
export type {
  DefaultOptions,
  MutationOptions,
  QueryClientConfig,
  ThrowOnError,
} from './types'
export type { UseQueriesOptions, UseQueriesResults } from './useQueries'
export type {
  MutationStateOptions,
  UseIsMutatingFilters,
} from './useMutationState'
export type { UseIsFetchingFilters } from './useIsFetching'
export type { VueQueryPluginOptions } from './vueQueryPlugin'
