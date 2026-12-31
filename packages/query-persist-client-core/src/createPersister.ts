import {
  hashKey,
  matchQuery,
  noop,
  partialMatchKey,
} from '@tanstack/query-core'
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
 * Called when serializing a query or writing it to storage fails. Returns, or resolves to, a query
 * to try saving again, or `undefined` to give up.
 */
export type PersistQueryRetryer = (props: {
  persistedQuery: PersistedQuery
  error: Error
  errorCount: number
}) => MaybePromise<PersistedQuery | undefined>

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
   * If set to `'always'`, the query will refetch even if the restored data is fresh.
   * Removing the query or updating its data before the refetch runs skips the refetch.
   * If the background refetch fails, the query keeps the restored data and records the error.
   * @defaultValue true
   */
  refetchOnRestore?: boolean | 'always'
  /**
   * Filters to narrow down which Queries should be persisted.
   */
  filters?: QueryFilters
  /**
   * Called when saving a query fails, with the query, the error, and the number of failed attempts.
   * Return a query to try again, or `undefined` to give up. A retry is skipped if a newer save of
   * the query has started or `removeQueries` has removed it in the meantime.
   */
  retry?: PersistQueryRetryer
}

export const PERSISTER_KEY_PREFIX = 'tanstack-query'

/**
 * Checks scheduled saves and stored records against the same filters.
 * @param query - The query key and hash used for persistence.
 * @param filters - An exact or partial key filter. An omitted key matches every query.
 * @returns Whether the query matches the filter.
 */
function matchesPersistedQuery(
  query: Pick<PersistedQuery, 'queryKey' | 'queryHash'>,
  filters: Pick<QueryFilters, 'queryKey' | 'exact'>,
) {
  const { queryKey, exact } = filters
  return (
    !queryKey ||
    (exact
      ? query.queryHash === hashKey(queryKey)
      : partialMatchKey(query.queryKey, queryKey))
  )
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
  retry,
}: StoragePersisterOptions<TStorageValue>) {
  const scheduledSaves = new Map<
    string,
    Pick<PersistedQuery, 'queryKey' | 'queryHash'>
  >()
  // The latest started save of each query, so that a retry cannot overwrite newer data.
  const startedSaves = new Map<string, PersistedQuery>()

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
   * Removes an item from storage, ignoring any error.
   * @param key - The storage key to remove.
   */
  async function tryRemoveItem(key: string) {
    try {
      await storage?.removeItem(key)
    } catch {}
  }

  /**
   * Reads the persisted data of a query from storage. If an entry is expired, busted, or
   * unreadable, the persister tries to remove it and returns `undefined` even if removal fails.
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
      const storageKey = `${prefix}-${queryHash}`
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
            await tryRemoveItem(storageKey)
            return
          }

          if (isExpiredOrBusted(persistedQuery)) {
            await tryRemoveItem(storageKey)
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
        await tryRemoveItem(storageKey)
      }
    }

    return
  }

  /**
   * Persists the query with the given key, if it exists in the client's cache.
   * @param queryKey - The key of the query to persist.
   * @param queryClient - The client whose cache holds the query.
   * @returns A promise that resolves once the query is persisted, or once a retry is skipped because
   * the query was saved again or removed. It rejects if saving fails and is not retried.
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
   * Persists the current state in place of any scheduled save for the same key.
   * @param query - The query to persist.
   * @returns A promise that resolves once the entry is written, or once a retry is skipped because
   * the query was saved again or removed. It rejects if saving fails and is not retried.
   */
  function persistQuery({ queryKey, queryHash, state }: Query) {
    scheduledSaves.delete(queryHash)
    return writeQuery({ queryKey, queryHash, state, buster })
  }

  /**
   * Writes a snapshot to storage. If that fails, `retry` decides whether to try again.
   * @param entry - The state and key to save.
   * @returns A promise that resolves once the entry is written or a retry is skipped, and rejects
   * with the last error if no retry is left.
   */
  async function writeQuery(entry: PersistedQuery) {
    if (storage != null) {
      const { queryHash } = entry
      let persistedQuery = entry
      startedSaves.set(queryHash, entry)

      try {
        for (let errorCount = 1; ; errorCount++) {
          try {
            const serialized = await serialize(persistedQuery)
            if (errorCount > 1 && startedSaves.get(queryHash) !== entry) {
              return
            }
            await storage.setItem(`${prefix}-${queryHash}`, serialized)
            return
          } catch (error) {
            const nextQuery = await retry?.({
              persistedQuery,
              error: error as Error,
              errorCount,
            })
            if (!nextQuery) {
              throw error
            }
            if (startedSaves.get(queryHash) !== entry) {
              return
            }
            persistedQuery = nextQuery
          }
        }
      } finally {
        if (startedSaves.get(queryHash) === entry) {
          startedSaves.delete(queryHash)
        }
      }
    }
  }

  /**
   * The `persister` of a query: restores its data from storage if the query has none yet, otherwise
   * runs `queryFn` and persists the fetched state. A failed cleanup does not prevent the fetch.
   * If the background save fails, the query keeps its result and the persister logs the error
   * outside production. Later manual updates stay in memory unless explicitly saved.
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
    const snapshot = query.fetchSnapshot
    const matchesFilter = persistFilters
      ? matchQuery(persistFilters, query)
      : true

    // Try to restore only if we do not have any data in the cache and we have persister defined
    if (matchesFilter && query.state.data === undefined && storage != null) {
      // The restore adds one update. A later write increments the count even for equal data.
      const restoredUpdateCount = query.state.dataUpdateCount + 1
      const restoredData = await retrieveQuery(
        query.queryHash,
        (persistedQuery: PersistedQuery) => {
          if (
            ctx.client.getQueryCache().get(query.queryHash) !== query ||
            query.state.dataUpdateCount !== restoredUpdateCount
          ) {
            return
          }

          // Set proper updatedAt, since resolving in the first pass overrides those values
          query.setState({
            dataUpdatedAt: persistedQuery.state.dataUpdatedAt,
            errorUpdatedAt: persistedQuery.state.errorUpdatedAt,
          })

          if (
            refetchOnRestore === 'always' ||
            (refetchOnRestore === true && query.isStale())
          ) {
            query.fetch().catch(noop)
          }
        },
      )

      if (restoredData !== undefined) {
        return Promise.resolve(restoredData as T)
      }
    }

    // If we did not restore, or restoration failed - fetch
    const queryFnResult = await queryFn(ctx)

    if (
      matchesFilter &&
      storage != null &&
      snapshot &&
      query.fetchSnapshot === snapshot
    ) {
      const { queryHash, queryKey } = query
      const save = { queryHash, queryKey }
      scheduledSaves.set(queryHash, save)

      setTimeout(() => {
        if (scheduledSaves.get(queryHash) !== save) {
          return
        }
        scheduledSaves.delete(queryHash)
        if (snapshot.state) {
          writeQuery({ ...save, state: snapshot.state, buster }).catch(
            (err) => {
              if (process.env.NODE_ENV !== 'production') {
                console.error(err)
                console.warn('Failed to save the query to storage.')
              }
            },
          )
        }
      }, 0)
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
   * Restores persisted queries matching `filters` into the client's cache with
   * `queryClient.setQueryData`. Requires the storage to implement `entries`.
   * Replaces cached data only when the stored entry has a later `dataUpdatedAt` timestamp.
   * If removing an expired, busted, or unreadable entry fails, restoration continues with
   * the remaining entries.
   * @param queryClient - The client to restore the queries into.
   * @param filters - The `queryKey` and `exact` filters to match. Without them, all queries match.
   * @returns A promise that resolves once every entry is checked.
   */
  async function restoreQueries(
    queryClient: QueryClient,
    filters: Pick<QueryFilters, 'queryKey' | 'exact'> = {},
  ): Promise<void> {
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
            await tryRemoveItem(key)
            continue
          }
          if (isExpiredOrBusted(persistedQuery)) {
            await tryRemoveItem(key)
            continue
          }

          if (!matchesPersistedQuery(persistedQuery, filters)) {
            continue
          }

          const current = queryClient.getQueryState(persistedQuery.queryKey)
          if (
            current &&
            current.dataUpdatedAt >= persistedQuery.state.dataUpdatedAt
          ) {
            continue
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
    } else if (process.env.NODE_ENV === 'development') {
      throw new Error(
        'Provided storage does not implement `entries` method. Restoration of all stored entries is not possible without ability to iterate over storage items.',
      )
    }
  }

  /**
   * Removes every persisted query matching `filters` from storage and cancels matching saves
   * scheduled by this persister. A write in progress is unaffected, but is not retried if it fails.
   * Requires the storage to implement `entries`.
   * @param filters - The `queryKey` and `exact` filters to match. Without them, every query is
   * removed.
   * @returns A promise that resolves once every entry is checked.
   */
  async function removeQueries(
    filters: Pick<QueryFilters, 'queryKey' | 'exact'> = {},
  ): Promise<void> {
    if (storage?.entries) {
      for (const saves of [scheduledSaves, startedSaves]) {
        for (const [queryHash, query] of saves) {
          if (matchesPersistedQuery(query, filters)) {
            saves.delete(queryHash)
          }
        }
      }

      const entries = await storage.entries()
      const storageKeyPrefix = `${prefix}-`
      for (const [key, value] of entries) {
        if (key.startsWith(storageKeyPrefix)) {
          if (!filters.queryKey) {
            await storage.removeItem(key)
            continue
          }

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

          if (matchesPersistedQuery(persistedQuery, filters)) {
            await storage.removeItem(key)
          }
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
