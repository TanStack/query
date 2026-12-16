import { hashKey, matchQuery, partialMatchKey } from '@tanstack/query-core'
import type {
  Query,
  QueryClient,
  QueryFilters,
  QueryFunctionContext,
  QueryKey,
  QueryState,
} from '@tanstack/query-core'

/**
 * A single query as stored by {@link experimental_createQueryPersister}.
 */
export interface PersistedQuery {
  /**
   * The `buster` the query was saved with. Entries with a different `buster` are discarded.
   */
  buster: string
  /**
   * The hash of the query.
   */
  queryHash: string
  /**
   * The key of the query.
   */
  queryKey: QueryKey
  /**
   * The state of the query, including its data and when it was last updated.
   */
  state: QueryState
}

/**
 * A value, or a promise that resolves to it.
 */
export type MaybePromise<T> = T | Promise<T>

/**
 * A key-value storage, such as `localStorage` or `AsyncStorage`, whose methods may be synchronous
 * or return promises.
 */
export interface AsyncStorage<TStorageValue = string> {
  /**
   * Reads the value stored under `key`, or `null`/`undefined` if there is none.
   */
  getItem: (key: string) => MaybePromise<TStorageValue | undefined | null>
  /**
   * Stores `value` under `key`.
   */
  setItem: (key: string, value: TStorageValue) => MaybePromise<unknown>
  /**
   * Removes the value stored under `key`.
   */
  removeItem: (key: string) => MaybePromise<void>
  /**
   * Returns all stored key-value pairs. Required for removing expired entries in bulk.
   */
  entries?: () => MaybePromise<Array<[key: string, value: TStorageValue]>>
}

/**
 * Options for {@link experimental_createQueryPersister}.
 */
export interface StoragePersisterOptions<TStorageValue = string> {
  /**
   * The storage client used for setting and retrieving items from cache.
   * For SSR pass in `undefined`.
   */
  storage: AsyncStorage<TStorageValue> | undefined | null
  /**
   * How to serialize the data to storage.
   * @default `JSON.stringify`
   */
  serialize?: (persistedQuery: PersistedQuery) => MaybePromise<TStorageValue>
  /**
   * How to deserialize the data from storage.
   * @default `JSON.parse`
   */
  deserialize?: (cachedString: TStorageValue) => MaybePromise<PersistedQuery>
  /**
   * A unique string that can be used to forcefully invalidate existing caches,
   * if they do not share the same buster string
   */
  buster?: string
  /**
   * The max-allowed age of the cache in milliseconds.
   * If a persisted cache is found that is older than this
   * time, it will be discarded
   * @default 24 hours
   */
  maxAge?: number
  /**
   * Prefix to be used for storage key.
   * Storage key is a combination of prefix and query hash in a form of `prefix-queryHash`.
   * @default 'tanstack-query'
   */
  prefix?: string
  /**
   * If set to `true`, the query will refetch on successful query restoration if the data is stale.
   * If set to `false`, the query will not refetch on successful query restoration.
   * If set to `'always'`, the query will always refetch on successful query restoration.
   * @defaultValue true
   */
  refetchOnRestore?: boolean | 'always'
  /**
   * Filters to narrow down which Queries should be persisted.
   */
  filters?: QueryFilters
}

export const PERSISTER_KEY_PREFIX = 'tanstack-query'

type PendingPersist = {
  query: Query
  seq: number
  timeoutId?: ReturnType<typeof setTimeout>
  cancelled?: boolean
  superseded?: boolean
}

/**
 * Warning: experimental feature.
 * This utility function enables fine-grained query persistence.
 * Simple add it as a `persister` parameter to `useQuery` or `defaultOptions` on `queryClient`.
 *
 * ```
 * useQuery({
 *   queryKey: ['myKey'],
 *   queryFn: fetcher,
 *   persister: createPersister({
 *     storage: localStorage,
 *   }),
 * })
 * ```
 * @param options - The storage to persist to, and the options for serializing, expiring, and
 * filtering persisted queries.
 * @returns The `persisterFn` to pass as a query's `persister`, plus functions to persist, retrieve,
 * restore, remove, and garbage collect persisted queries manually.
 */
export function experimental_createQueryPersister<TStorageValue = string>({
  storage,
  buster = '',
  maxAge = 24 * 60 * 60 * 1000,
  serialize = JSON.stringify as Required<
    StoragePersisterOptions<TStorageValue>
  >['serialize'],
  deserialize = JSON.parse as Required<
    StoragePersisterOptions<TStorageValue>
  >['deserialize'],
  prefix = PERSISTER_KEY_PREFIX,
  refetchOnRestore = true,
  filters: persistFilters,
}: StoragePersisterOptions<TStorageValue>) {
  const pendingPersists = new Set<PendingPersist>()
  const activeSavesByHash = new Map<string, Set<PendingPersist>>()
  const pendingCleanups = new Map<string, Promise<void>>()
  const failedCleanupGenByKey = new Map<string, number>()
  const pendingKeyOps = new Map<string, Promise<void>>()
  const lastCommittedSeqByHash = new Map<string, number>()
  const invalidationEpochByKey = new Map<string, number>()
  const activeReadsByKey = new Map<string, number>()
  let activeBulkReads = 0
  let nextPersistSeq = 0

  const pruneInvalidation = (storageKey?: string) => {
    if (activeBulkReads > 0) return
    if (storageKey !== undefined) {
      if (!activeReadsByKey.has(storageKey)) {
        invalidationEpochByKey.delete(storageKey)
      }
      return
    }
    for (const key of invalidationEpochByKey.keys()) {
      if (!activeReadsByKey.has(key)) invalidationEpochByKey.delete(key)
    }
  }

  const releaseRead = (storageKey: string) => {
    const remaining = (activeReadsByKey.get(storageKey) ?? 1) - 1
    if (remaining <= 0) {
      activeReadsByKey.delete(storageKey)
      pruneInvalidation(storageKey)
    } else {
      activeReadsByKey.set(storageKey, remaining)
    }
  }

  const bumpInvalidation = (storageKey: string) => {
    if (activeBulkReads === 0 && !activeReadsByKey.has(storageKey)) return
    invalidationEpochByKey.set(
      storageKey,
      (invalidationEpochByKey.get(storageKey) ?? 0) + 1,
    )
  }

  const isInactive = (entry: PendingPersist) =>
    Boolean(entry.cancelled || entry.superseded)

  const shouldCleanup = (entry: PendingPersist) =>
    Boolean(entry.cancelled && !entry.superseded)

  const hasCancelledActiveSave = (queryHash: string) => {
    const storageKey = `${prefix}-${queryHash}`
    if (
      pendingCleanups.has(storageKey) ||
      failedCleanupGenByKey.has(storageKey)
    ) {
      return true
    }
    const active = activeSavesByHash.get(queryHash)
    if (!active) return false
    const lastCommittedSeq = lastCommittedSeqByHash.get(queryHash) ?? -1
    for (const entry of active) {
      if (!entry.cancelled) continue
      if (lastCommittedSeq > entry.seq) {
        continue
      }
      return true
    }
    return false
  }

  const runWithKeyLock = <T>(
    storageKey: string,
    fn: () => Promise<T>,
  ): Promise<T> => {
    const prev = pendingKeyOps.get(storageKey) ?? Promise.resolve()
    const result = prev.then(fn, fn)
    const settled = result.then(
      () => undefined,
      () => undefined,
    )
    pendingKeyOps.set(storageKey, settled)
    void settled.finally(() => {
      if (pendingKeyOps.get(storageKey) === settled) {
        pendingKeyOps.delete(storageKey)
      }
    })
    return result
  }

  const runCleanup = (storageKey: string) => {
    if (storage == null) return Promise.resolve()
    const op = Promise.resolve().then(async () => {
      const genBefore = failedCleanupGenByKey.get(storageKey)
      try {
        await storage.removeItem(storageKey)
        bumpInvalidation(storageKey)
        if (
          genBefore !== undefined &&
          failedCleanupGenByKey.get(storageKey) === genBefore
        ) {
          failedCleanupGenByKey.delete(storageKey)
        }
      } catch (err) {
        failedCleanupGenByKey.set(storageKey, nextPersistSeq++)
        throw err
      } finally {
        if (pendingCleanups.get(storageKey) === op) {
          pendingCleanups.delete(storageKey)
        }
      }
    })
    pendingCleanups.set(storageKey, op)
    return op
  }

  const removeStoredKey = async (storageKey: string) => {
    if (storage == null) return
    bumpInvalidation(storageKey)
    const genBefore = failedCleanupGenByKey.get(storageKey)
    await storage.removeItem(storageKey)
    bumpInvalidation(storageKey)
    if (
      genBefore !== undefined &&
      failedCleanupGenByKey.get(storageKey) === genBefore
    ) {
      failedCleanupGenByKey.delete(storageKey)
    }
  }

  const cancelPending = (filters: Pick<QueryFilters, 'queryKey' | 'exact'>) => {
    for (const entry of pendingPersists) {
      if (
        filters.queryKey &&
        !(filters.exact
          ? entry.query.queryHash ===
            (entry.query.options.queryKeyHashFn ?? hashKey)(filters.queryKey)
          : partialMatchKey(entry.query.queryKey, filters.queryKey))
      ) {
        continue
      }
      bumpInvalidation(`${prefix}-${entry.query.queryHash}`)
      if (entry.timeoutId !== undefined) {
        clearTimeout(entry.timeoutId)
        pendingPersists.delete(entry)
        continue
      }
      entry.cancelled = true
    }
  }

  /**
   * Checks the fields used to filter, expire, and restore a deserialized query.
   * @param value - The deserialized value to check.
   * @returns `true` if the value can be processed as a persisted query.
   */
  function isValidPersistedQuery(value: unknown) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false
    }

    const persistedQuery = value as Partial<Omit<PersistedQuery, 'state'>> & {
      state?: Partial<QueryState> | null
    }
    const state = persistedQuery.state

    return (
      typeof persistedQuery.queryHash === 'string' &&
      Array.isArray(persistedQuery.queryKey) &&
      typeof state === 'object' &&
      state !== null &&
      !Array.isArray(state) &&
      Number.isFinite(state.dataUpdatedAt)
    )
  }

  /**
   * Checks whether a persisted query should be discarded.
   * @param persistedQuery - The persisted query to check.
   * @returns `true` if it has no `dataUpdatedAt`, is older than `maxAge`, or has a different
   * `buster`.
   */
  function isExpiredOrBusted(persistedQuery: PersistedQuery) {
    if (persistedQuery.state.dataUpdatedAt) {
      const queryAge = Date.now() - persistedQuery.state.dataUpdatedAt
      const expired = queryAge > maxAge
      const busted = persistedQuery.buster !== buster

      if (expired || busted) {
        return true
      }

      return false
    }

    return true
  }

  /**
   * Reads the persisted data of a query from storage. Expired, busted, or unreadable entries are
   * removed instead.
   * @param queryHash - The hash of the query to read.
   * @param afterRestoreMacroTask - Scheduled with the persisted query after it is restored.
   * @returns A promise that resolves with the persisted data, or `undefined` if nothing was
   * restored.
   */
  async function retrieveQuery<T>(
    queryHash: string,
    afterRestoreMacroTask?: (persistedQuery: PersistedQuery) => void,
  ) {
    if (storage != null) {
      if (hasCancelledActiveSave(queryHash)) {
        return
      }
      const storageKey = `${prefix}-${queryHash}`
      activeReadsByKey.set(
        storageKey,
        (activeReadsByKey.get(storageKey) ?? 0) + 1,
      )
      const readEpoch = invalidationEpochByKey.get(storageKey) ?? 0
      try {
        const storedData = await storage.getItem(storageKey)
        if (storedData != null) {
          let persistedQuery: PersistedQuery
          try {
            persistedQuery = await deserialize(storedData)
            if (!isValidPersistedQuery(persistedQuery)) {
              throw new Error('Invalid persisted query')
            }
          } catch {
            await storage.removeItem(storageKey)
            return
          }

          if (
            (invalidationEpochByKey.get(storageKey) ?? 0) !== readEpoch ||
            hasCancelledActiveSave(queryHash)
          ) {
            return
          }

          if (isExpiredOrBusted(persistedQuery)) {
            await storage.removeItem(storageKey)
          } else {
            if (afterRestoreMacroTask) {
              // Wait for the query to apply the restored data before refetching.
              setTimeout(() => afterRestoreMacroTask(persistedQuery), 0)
            }
            // We must resolve the promise here, as otherwise we will have `loading` state in the app until `queryFn` resolves
            return persistedQuery.state.data as T
          }
        }
      } catch (err) {
        if (process.env.NODE_ENV === 'development') {
          console.error(err)
          console.warn(
            'Encountered an error attempting to restore query cache from persisted location.',
          )
        }
        await storage.removeItem(storageKey)
      } finally {
        releaseRead(storageKey)
      }
    }

    return
  }

  /**
   * Persists the query with the given key, if it exists in the client's cache.
   * @param queryKey - The key of the query to persist.
   * @param queryClient - The client whose cache holds the query.
   * @returns A promise that resolves once the query is persisted.
   */
  async function persistQueryByKey(
    queryKey: QueryKey,
    queryClient: QueryClient,
  ) {
    if (storage != null) {
      const query = queryClient.getQueryCache().find({ queryKey })
      if (query) {
        await persistQuery(query)
      } else {
        if (process.env.NODE_ENV === 'development') {
          console.warn(
            'Could not find query to be persisted. QueryKey:',
            JSON.stringify(queryKey),
          )
        }
      }
    }
  }

  /**
   * Writes a query's state, key, hash, and `buster` to storage.
   * @param query - The query to persist.
   * @returns A promise that resolves once the entry is serialized and written.
   */
  async function persistQuery(query: Query) {
    if (storage != null) {
      const storageKey = `${prefix}-${query.queryHash}`
      let activeForHash = activeSavesByHash.get(query.queryHash)
      if (!activeForHash) {
        activeForHash = new Set()
        activeSavesByHash.set(query.queryHash, activeForHash)
      }
      const pending: PendingPersist = { query, seq: nextPersistSeq++ }
      pendingPersists.add(pending)
      activeForHash.add(pending)
      try {
        const serialized = await serialize({
          state: query.state,
          queryKey: query.queryKey,
          queryHash: query.queryHash,
          buster: buster,
        })
        if (isInactive(pending)) return
        await runWithKeyLock(storageKey, async () => {
          if (isInactive(pending)) return
          try {
            await storage.setItem(storageKey, serialized)
          } catch (err) {
            if (shouldCleanup(pending)) {
              await runCleanup(storageKey).catch(() => undefined)
            }
            throw err
          }
          if (!pending.cancelled) {
            for (const active of activeForHash) {
              if (active !== pending && active.seq < pending.seq) {
                active.superseded = true
              }
            }
            if (failedCleanupGenByKey.delete(storageKey)) {
              bumpInvalidation(storageKey)
            }
            const prevCommitted =
              lastCommittedSeqByHash.get(query.queryHash) ?? -1
            if (pending.seq > prevCommitted) {
              lastCommittedSeqByHash.set(query.queryHash, pending.seq)
            }
          }
          if (shouldCleanup(pending)) {
            await runCleanup(storageKey)
          }
        })
      } finally {
        pendingPersists.delete(pending)
        activeForHash.delete(pending)
        if (activeForHash.size === 0) {
          activeSavesByHash.delete(query.queryHash)
          lastCommittedSeqByHash.delete(query.queryHash)
        }
      }
    }
  }

  /**
   * The `persister` of a query: restores its data from storage if the query has none yet, otherwise
   * runs `queryFn` and persists the result.
   * @param queryFn - The query's own query function.
   * @param ctx - The context passed to `queryFn`.
   * @param query - The query being fetched.
   * @returns A promise that resolves with the restored or fetched data.
   */
  async function persisterFn<T, TQueryKey extends QueryKey>(
    queryFn: (context: QueryFunctionContext<TQueryKey>) => T | Promise<T>,
    ctx: QueryFunctionContext<TQueryKey>,
    query: Query,
  ) {
    const matchesFilter = persistFilters
      ? matchQuery(persistFilters, query)
      : true

    // Try to restore only if we do not have any data in the cache and we have persister defined
    if (matchesFilter && query.state.data === undefined && storage != null) {
      const restoredData = await retrieveQuery(
        query.queryHash,
        (persistedQuery: PersistedQuery) => {
          // Set proper updatedAt, since resolving in the first pass overrides those values
          query.setState({
            dataUpdatedAt: persistedQuery.state.dataUpdatedAt,
            errorUpdatedAt: persistedQuery.state.errorUpdatedAt,
          })

          if (
            refetchOnRestore === 'always' ||
            (refetchOnRestore === true && query.isStale())
          ) {
            query.fetch()
          }
        },
      )

      if (restoredData !== undefined) {
        return Promise.resolve(restoredData as T)
      }
    }

    // If we did not restore, or restoration failed - fetch
    const queryFnResult = await queryFn(ctx)

    if (matchesFilter && storage != null) {
      // Wait for the query to apply the fetched data before persisting its state.
      const pending: PendingPersist = {
        query,
        seq: nextPersistSeq++,
        timeoutId: setTimeout(() => {
          pendingPersists.delete(pending)
          void persistQuery(query).catch((err) => {
            if (process.env.NODE_ENV === 'development') {
              console.error(err)
            }
          })
        }, 0),
      }
      pendingPersists.add(pending)
    }

    return Promise.resolve(queryFnResult)
  }

  /**
   * Removes expired, busted, or unreadable entries from storage. Requires the storage to implement
   * `entries`.
   * @returns A promise that resolves once every entry is checked.
   */
  async function persisterGc() {
    if (storage?.entries) {
      const storageKeyPrefix = `${prefix}-`
      const entries = await storage.entries()
      for (const [key, value] of entries) {
        if (key.startsWith(storageKeyPrefix)) {
          let persistedQuery: PersistedQuery
          try {
            persistedQuery = await deserialize(value)
            if (!isValidPersistedQuery(persistedQuery)) {
              throw new Error('Invalid persisted query')
            }
          } catch {
            await storage.removeItem(key)
            continue
          }
          if (isExpiredOrBusted(persistedQuery)) {
            await storage.removeItem(key)
          }
        }
      }
    } else if (process.env.NODE_ENV === 'development') {
      throw new Error(
        'Provided storage does not implement `entries` method. Garbage collection is not possible without ability to iterate over storage items.',
      )
    }
  }

  /**
   * Restores every persisted query matching `filters` into the client's cache with
   * `queryClient.setQueryData`. Requires the storage to implement `entries`.
   * @param queryClient - The client to restore the queries into.
   * @param filters - The `queryKey` and `exact` filters to match. Without them, every query is
   * restored.
   * @returns A promise that resolves once every entry is checked.
   */
  async function restoreQueries(
    queryClient: QueryClient,
    filters: Pick<QueryFilters, 'queryKey' | 'exact'> = {},
  ): Promise<void> {
    const { exact, queryKey } = filters

    if (!storage?.entries) {
      if (process.env.NODE_ENV === 'development') {
        throw new Error(
          'Provided storage does not implement `entries` method. Restoration of all stored entries is not possible without ability to iterate over storage items.',
        )
      }
      return
    }

    const storageKeyPrefix = `${prefix}-`
    activeBulkReads++
    const readEpochs = new Map(invalidationEpochByKey)
    try {
      const entries = await storage.entries()
      for (const [key, value] of entries) {
        if (key.startsWith(storageKeyPrefix)) {
          let persistedQuery: PersistedQuery
          try {
            persistedQuery = await deserialize(value)
            if (!isValidPersistedQuery(persistedQuery)) {
              throw new Error('Invalid persisted query')
            }
          } catch {
            await storage.removeItem(key)
            continue
          }
          if (isExpiredOrBusted(persistedQuery)) {
            await storage.removeItem(key)
            continue
          }

          if (
            (invalidationEpochByKey.get(key) ?? 0) !==
              (readEpochs.get(key) ?? 0) ||
            hasCancelledActiveSave(persistedQuery.queryHash)
          ) {
            continue
          }

          if (queryKey) {
            if (exact) {
              if (persistedQuery.queryHash !== hashKey(queryKey)) {
                continue
              }
            } else if (!partialMatchKey(persistedQuery.queryKey, queryKey)) {
              continue
            }
          }

          queryClient.setQueryData(
            persistedQuery.queryKey,
            persistedQuery.state.data,
            {
              updatedAt: persistedQuery.state.dataUpdatedAt,
            },
          )
        }
      }
    } finally {
      activeBulkReads--
      pruneInvalidation()
    }
  }

  /**
   * Removes every persisted query matching `filters` from storage. Requires the storage to implement
   * `entries`.
   * @param filters - The `queryKey` and `exact` filters to match. Without them, every query is
   * removed.
   * @returns A promise that resolves once every entry is checked.
   */
  async function removeQueries(
    filters: Pick<QueryFilters, 'queryKey' | 'exact'> = {},
  ): Promise<void> {
    const { exact, queryKey } = filters

    if (storage?.entries) {
      cancelPending(filters)
      const entries = await storage.entries()
      const storageKeyPrefix = `${prefix}-`
      for (const [key, value] of entries) {
        if (key.startsWith(storageKeyPrefix)) {
          if (!queryKey) {
            await removeStoredKey(key)
            continue
          }

          let persistedQuery: PersistedQuery
          try {
            persistedQuery = await deserialize(value)
            if (!isValidPersistedQuery(persistedQuery)) {
              throw new Error('Invalid persisted query')
            }
          } catch {
            await removeStoredKey(key)
            continue
          }

          if (exact) {
            if (persistedQuery.queryHash !== hashKey(queryKey)) {
              continue
            }
          } else if (!partialMatchKey(persistedQuery.queryKey, queryKey)) {
            continue
          }

          await removeStoredKey(key)
        }
      }
    } else if (process.env.NODE_ENV === 'development') {
      throw new Error(
        'Provided storage does not implement `entries` method. Removal of stored entries is not possible without ability to iterate over storage items.',
      )
    }
  }

  return {
    persisterFn,
    persistQuery,
    persistQueryByKey,
    retrieveQuery,
    persisterGc,
    restoreQueries,
    removeQueries,
  }
}
