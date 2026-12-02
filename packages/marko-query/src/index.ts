// Re-export core
// oxlint-disable-next-line tanstack-query/no-restricted-syntax
export * from '@tanstack/query-core'

// The package's own public surface, next to `@tanstack/query-core`.
export {
  getQueryClient,
  isRestoring,
  setIsRestoring,
  setQueryClient,
  setQueryClientFactory,
} from './core/index.js'
export type { QueryGlobal } from './core/index.js'
export {
  infiniteQueryOptions,
  mutationOptions,
  queryOptions,
} from './core/index.js'
export type {
  DefinedInitialDataInfiniteOptions,
  DefinedInitialDataOptions,
  UndefinedInitialDataInfiniteOptions,
  UndefinedInitialDataOptions,
  UnusedSkipTokenInfiniteOptions,
  UnusedSkipTokenOptions,
} from './core/index.js'
export type {
  CreateQueriesOptions,
  CreateQueriesResult,
  QueriesOptions,
  QueriesResults,
} from './core/index.js'
export type {
  Accessor,
  ClientInput,
  CreateBaseMutationResult,
  CreateBaseQueryOptions,
  CreateBaseQueryResult,
  CreateInfiniteQueryOptions,
  CreateInfiniteQueryResult,
  CreateMutateAsyncFunction,
  CreateMutateFunction,
  CreateMutationOptions,
  CreateMutationResult,
  CreateQueryOptions,
  CreateQueryResult,
  DefinedCreateBaseQueryResult,
  DefinedCreateInfiniteQueryResult,
  DefinedCreateQueryResult,
  MutationStateOptions,
  MutationTypeFromResult,
} from './core/index.js'
