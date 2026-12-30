import {
  getQueryState,
  hashKey,
  matchQuery,
  noop,
  partialMatchKey,
  setQueryData,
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
   * Filters the queries to persist using the query cache's key comparison and hashing.
   */
  filters?: QueryFilters
}

export const PERSISTER_KEY_PREFIX = 'tanstack-query'

/**
 * Matches scheduled saves and stored records using the client's cache configuration.
 * @param queryClient - The client whose cache defines key matching.
 * @param filters - An exact or partial key filter. An omitted key matches every query.
 * @returns A predicate that computes the exact filter hash only once per operation.
 */
function createPersistedQueryMatcher(
  queryClient: QueryClient,
  { queryKey, exact }: Pick<QueryFilters, 'queryKey' | 'exact'>,
) {
  const keyConfig = queryClient.getQueryCache().config.queryKey
  const queryHash =
    exact && queryKey ? (keyConfig?.hashFn ?? hashKey)(queryKey) : undefined

  return (query: Pick<PersistedQuery, 'queryKey' | 'queryHash'>) =>
    !queryKey ||
    (queryHash !== undefined
      ? query.queryHash === queryHash
      : partialMatchKey(query.queryKey, queryKey, keyConfig?.equalityFn))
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
  const scheduledSaves = new Map<
    string,
    Pick<PersistedQuery, 'queryKey' | 'queryHash'>
  >()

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
   * @returns A promise that resolves with the persisted query, or `undefined` if there is none.
   */
  async function readPersistedQuery(
    queryHash: string,
  ): Promise<PersistedQuery | undefined> {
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
            return persistedQuery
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
    const persistedQuery = await readPersistedQuery(queryHash)
    if (persistedQuery) {
      if (afterRestoreMacroTask) {
        setTimeout(() => afterRestoreMacroTask(persistedQuery), 0)
      }
      return persistedQuery.state.data as T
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
   * Persists the current state in place of any scheduled save for the same key.
   * @param query - The query to persist.
   * @returns A promise that resolves once the entry is written.
   */
  function persistQuery({ queryKey, queryHash, state }: Query) {
    scheduledSaves.delete(queryHash)
    return writeQuery({ queryKey, queryHash, state, buster })
  }

  /**
   * Writes a snapshot to storage.
   * @param entry - The state and key to save.
   * @returns A promise that resolves once the entry is written.
   */
  async function writeQuery(entry: PersistedQuery) {
    if (storage != null) {
      await storage.setItem(
        `${prefix}-${entry.queryHash}`,
        await serialize(entry),
      )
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
   * @param setDataUpdatedAt - Records restored data with the time it was persisted.
   * @returns A promise that resolves with the restored or fetched data.
   */
  async function persisterFn<T, TQueryKey extends QueryKey>(
    queryFn: (context: QueryFunctionContext<TQueryKey>) => T | Promise<T>,
    ctx: QueryFunctionContext<TQueryKey>,
    query: Query,
    setDataUpdatedAt: (dataUpdatedAt: number) => void,
  ) {
    // Read before the storage access, so that a newer fetch cannot replace it
    const fetchPromise = query.promise
    const snapshot = query.fetchSnapshot
    const matchesFilter = persistFilters
      ? matchQuery(
          persistFilters,
          query,
          ctx.client.getQueryCache().config.queryKey,
        )
      : true

    // Try to restore only if we do not have any data in the cache and we have persister defined
    if (matchesFilter && query.state.data === undefined && storage != null) {
      // The restore adds one update. A later write increments the count even for equal data.
      const restoredUpdateCount = query.state.dataUpdateCount + 1
      const persistedQuery = await readPersistedQuery(query.queryHash)

      if (persistedQuery?.state.data !== undefined) {
        setDataUpdatedAt(persistedQuery.state.dataUpdatedAt)
        // Runs after the query applies the restored data, and before it notifies batched listeners
        fetchPromise?.then(() => {
          if (
            ctx.client.getQueryCache().get(query.queryHash) !== query ||
            query.state.dataUpdateCount !== restoredUpdateCount
          ) {
            return
          }

          query.setState({
            errorUpdatedAt: persistedQuery.state.errorUpdatedAt,
          })

          if (
            refetchOnRestore === 'always' ||
            (refetchOnRestore === true && query.isStale())
          ) {
            query.fetch().catch(noop)
          }
        }, noop)

        return persistedQuery.state.data as T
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
   * @param queryClient - The client to restore into. Its query cache supplies `hashFn` for exact
   * matches and `equalityFn` for partial matches.
   * @param filters - The `queryKey` and `exact` filters to match. Without them, every query is
   * restored.
   * @returns A promise that resolves once every entry is checked.
   */
  async function restoreQueries(
    queryClient: QueryClient,
    filters: Pick<QueryFilters, 'queryKey' | 'exact'> = {},
  ): Promise<void> {
    if (storage?.entries) {
      const matches = createPersistedQueryMatcher(queryClient, filters)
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

          if (!matches(persistedQuery)) {
            continue
          }

          const current = getQueryState(queryClient, persistedQuery.queryKey)
          if (
            current &&
            current.dataUpdatedAt >= persistedQuery.state.dataUpdatedAt
          ) {
            continue
          }

          setQueryData(
            queryClient,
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
   * scheduled by this persister. Saves that have already started are unaffected.
   * Requires the storage to implement `entries`.
   * @param queryClient - The client whose query cache supplies `hashFn` for exact matches and
   * `equalityFn` for partial matches. Queries in memory are unchanged.
   * @param filters - The `queryKey` and `exact` filters to match. Without them, every query is
   * removed.
   * @returns A promise that resolves once every entry is checked.
   */
  async function removeQueries(
    queryClient: QueryClient,
    filters: Pick<QueryFilters, 'queryKey' | 'exact'> = {},
  ): Promise<void> {
    if (storage?.entries) {
      const matches = createPersistedQueryMatcher(queryClient, filters)
      for (const [queryHash, query] of scheduledSaves) {
        if (matches(query)) {
          scheduledSaves.delete(queryHash)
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

          if (matches(persistedQuery)) {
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
