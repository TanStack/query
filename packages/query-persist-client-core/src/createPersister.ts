import { hashKey, matchQuery, partialMatchKey } from '@tanstack/query-core'
import type {
  Query,
  QueryCacheNotifyEvent,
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
            await storage.removeItem(storageKey)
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
        const pendingSave = pendingFetchSaves.get(query.queryHash)
        if (pendingSave) {
          pendingSave.explicitPersist = true
        }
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

  // Fetch saves that are scheduled but have not run yet, keyed by query hash.
  const pendingFetchSaves = new Map<string, { explicitPersist: boolean }>()

  /**
   * Writes a query's state, key, hash, and `buster` to storage.
   * @param query - The query to persist.
   * @returns A promise that resolves once the entry is serialized and written.
   */
  async function persistQuery(query: Query) {
    await persistState(query, query.state)
  }

  /**
   * Writes the given state of a query to storage.
   * @param query - The query whose key identifies the stored entry.
   * @param state - The state to store.
   */
  async function persistState(query: Query, state: QueryState) {
    if (storage != null) {
      const storageKey = `${prefix}-${query.queryHash}`
      await storage.setItem(
        storageKey,
        await serialize({
          state,
          queryKey: query.queryKey,
          queryHash: query.queryHash,
          buster: buster,
        }),
      )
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
      // The query applies the fetched result after `persisterFn` returns, as a
      // non-manual success. Remember the data and timestamp of that success, so
      // a manual write such as an optimistic update made before the save timer
      // runs is not stored instead. They are read from the action, because an
      // earlier cache subscriber may already have written other data by the
      // time this listener sees the event.
      let fetched:
        | { data: QueryState['data']; dataUpdatedAt: number }
        | undefined
      const stopWatchingFetch = ctx.client
        .getQueryCache()
        .subscribe((event: QueryCacheNotifyEvent) => {
          if (
            event.query === query &&
            event.type === 'updated' &&
            event.action.type === 'success' &&
            !event.action.manual
          ) {
            fetched = {
              data: event.action.data,
              dataUpdatedAt: event.action.dataUpdatedAt ?? Date.now(),
            }
          }
        })

      const pendingSave = { explicitPersist: false }
      pendingFetchSaves.set(query.queryHash, pendingSave)

      // Wait for the query to apply the fetched data before persisting its state.
      setTimeout(() => {
        stopWatchingFetch()
        if (pendingFetchSaves.get(query.queryHash) === pendingSave) {
          pendingFetchSaves.delete(query.queryHash)
        }
        // The application saved this query itself, for example an optimistic
        // update with `persistQueryByKey`. Do not overwrite that write.
        if (pendingSave.explicitPersist) {
          return
        }
        if (fetched) {
          void persistState(query, {
            ...query.state,
            data: fetched.data,
            dataUpdatedAt: fetched.dataUpdatedAt,
          })
          return
        }
        persistQuery(query)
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
    } else if (process.env.NODE_ENV === 'development') {
      throw new Error(
        'Provided storage does not implement `entries` method. Restoration of all stored entries is not possible without ability to iterate over storage items.',
      )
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
      const entries = await storage.entries()
      const storageKeyPrefix = `${prefix}-`
      for (const [key, value] of entries) {
        if (key.startsWith(storageKeyPrefix)) {
          if (!queryKey) {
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

          if (exact) {
            if (persistedQuery.queryHash !== hashKey(queryKey)) {
              continue
            }
          } else if (!partialMatchKey(persistedQuery.queryKey, queryKey)) {
            continue
          }

          await storage.removeItem(key)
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
