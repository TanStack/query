// Used by this package's tags. Not public API: it can change in any release.
export {
  CacheWatcher,
  MutationBinding,
  QueriesBinding,
  QueryBinding,
  hydrateBoundary,
  readIsFetching,
  readIsMutating,
  idleMutationResult,
  readMutationState,
  readQueries,
  readQuery,
  toPlainQueries,
  toPlainResult,
  watchIsFetching,
  watchIsMutating,
  watchMutationState,
} from './core/internal.js'
export type {
  QueriesInput,
  QueriesListener,
  QueriesValue,
  QueryListener,
  Snapshot,
  Thrown,
} from './core/internal.js'
export {
  DEHYDRATED_STATE_KEY,
  acquireClient,
  holdClient,
  onPageClientChange,
  onRestoringChange,
  registerQueryClientFactory,
  resolveClient,
} from './core/internal.js'
export type { ClientHold } from './core/internal.js'
