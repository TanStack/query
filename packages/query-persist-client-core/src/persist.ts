import {
  dehydrate,
  getMutationCache,
  getQueryCache,
  hydrate,
} from '@tanstack/query-core'
import type {
  DehydrateOptions,
  DehydratedState,
  HydrateOptions,
  NotifyEventType,
  QueryClient,
} from '@tanstack/query-core'

/**
 * A value, or a promise-like that resolves to it.
 */
export type Promisable<T> = T | PromiseLike<T>

/**
 * Saves, restores, and removes a {@link PersistedClient} in a storage.
 */
export interface Persister {
  /**
   * Saves the persisted client to the storage.
   */
  persistClient: (persistClient: PersistedClient) => Promisable<void>
  /**
   * Reads the persisted client from the storage, or `undefined` if nothing was saved.
   */
  restoreClient: () => Promisable<PersistedClient | undefined>
  /**
   * Removes the persisted client from the storage.
   */
  removeClient: () => Promisable<void>
}

/**
 * The dehydrated state of a `QueryClient` as it is persisted, with the time it was saved and its
 * `buster`.
 */
export interface PersistedClient {
  /**
   * When the client was saved, in milliseconds since the epoch. Compared with `maxAge` on restore.
   */
  timestamp: number
  /**
   * The `buster` the client was saved with. A persisted client with a different `buster` is
   * discarded.
   */
  buster: string
  /**
   * The dehydrated cache of the `QueryClient`.
   */
  clientState: DehydratedState
}

/**
 * The options shared by restoring and saving a persisted `QueryClient`.
 */
export interface PersistQueryClientRootOptions {
  /** The QueryClient to persist */
  queryClient: QueryClient
  /**
   * The Persister interface for storing and restoring the cache
   * to/from a persisted location
   */
  persister: Persister
  /**
   * A unique string that can be used to forcefully
   * invalidate existing caches if they do not share the same buster string
   */
  buster?: string
}

/**
 * Options for restoring a persisted `QueryClient` with {@link persistQueryClientRestore}.
 */
export interface PersistedQueryClientRestoreOptions extends PersistQueryClientRootOptions {
  /**
   * The max-allowed age of the cache in milliseconds.
   * If a persisted cache is found that is older than this
   * time, it will be discarded
   */
  maxAge?: number
  /** The options passed to the hydrate function */
  hydrateOptions?: HydrateOptions
}

/**
 * Options for saving a `QueryClient` with {@link persistQueryClientSave}.
 */
export interface PersistedQueryClientSaveOptions extends PersistQueryClientRootOptions {
  /** The options passed to the dehydrate function */
  dehydrateOptions?: DehydrateOptions
}

/**
 * Options for {@link persistQueryClient}, which both restores and saves a `QueryClient`.
 */
export interface PersistQueryClientOptions
  extends
    PersistedQueryClientRestoreOptions,
    PersistedQueryClientSaveOptions,
    PersistQueryClientRootOptions {}

const cacheEventTypes: Array<NotifyEventType> = ['added', 'removed', 'updated']

/**
 * Checks if emitted event is about cache change and not about observers.
 * Useful for persist, where we only want to trigger save when cache is changed.
 * @param eventType - The type of the emitted event.
 * @returns `true` if the event is `'added'`, `'removed'`, or `'updated'`.
 */
function isCacheEventType(eventType: NotifyEventType) {
  return cacheEventTypes.includes(eventType)
}

/**
 * Restores persisted data to the QueryCache.
 *  - data obtained from persister.restoreClient.
 *  - data is hydrated using hydrateOptions.
 * If data is expired, busted, empty, or throws, it runs persister.removeClient.
 * @param options - The `queryClient` to restore into, the `persister`, and the `maxAge`, `buster`,
 * and `hydrateOptions` that decide whether and how the persisted data is restored.
 * @returns A promise that resolves once the data is restored or removed. If restoring throws, it
 * attempts to remove the persisted data and then rejects with the restore error, or with the removal
 * error if the removal fails too.
 */
export async function persistQueryClientRestore({
  queryClient,
  persister,
  maxAge = 24 * 60 * 60 * 1000,
  buster = '',
  hydrateOptions,
}: PersistedQueryClientRestoreOptions) {
  try {
    const persistedClient = await persister.restoreClient()

    if (persistedClient) {
      if (persistedClient.timestamp) {
        const expired = Date.now() - persistedClient.timestamp > maxAge
        const busted = persistedClient.buster !== buster
        if (expired || busted) {
          return persister.removeClient()
        } else {
          hydrate(queryClient, persistedClient.clientState, hydrateOptions)
        }
      } else {
        return persister.removeClient()
      }
    }
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') {
      console.error(err)
      console.warn(
        'Encountered an error attempting to restore client cache from persisted location. As a precaution, the persisted cache will be discarded.',
      )
    }

    await persister.removeClient()

    throw err
  }
}

/**
 * Persists data from the QueryCache.
 *  - data dehydrated using dehydrateOptions.
 *  - data is persisted using persister.persistClient.
 * @param options - The `queryClient` to persist, the `persister`, the `buster`, and the
 * `dehydrateOptions`.
 */
export async function persistQueryClientSave({
  queryClient,
  persister,
  buster = '',
  dehydrateOptions,
}: PersistedQueryClientSaveOptions) {
  const persistClient: PersistedClient = {
    buster,
    timestamp: Date.now(),
    clientState: dehydrate(queryClient, dehydrateOptions),
  }

  await persister.persistClient(persistClient)
}

/**
 * Subscribe to QueryCache and MutationCache updates (for persisting). Changes that happen in the same
 * tick are saved together, in one microtask.
 * @param props - The `queryClient` to monitor, the `persister`, the `buster`, and the
 * `dehydrateOptions` used for each save.
 * @returns an unsubscribe function (to discontinue monitoring). It saves a change that is still
 * waiting for its microtask.
 */
export function persistQueryClientSubscribe(
  props: PersistedQueryClientSaveOptions,
) {
  let isScheduled = false
  const save = () => {
    if (!isScheduled) {
      return
    }
    isScheduled = false
    persistQueryClientSave(props).catch((err) => {
      if (process.env.NODE_ENV !== 'production') {
        console.error(err)
        console.warn(
          'Encountered an error attempting to persist client cache to persisted location.',
        )
      }
    })
  }
  const scheduleSave = () => {
    if (!isScheduled) {
      isScheduled = true
      queueMicrotask(save)
    }
  }

  const unsubscribeQueryCache = getQueryCache(props.queryClient).subscribe(
    (event) => {
      if (isCacheEventType(event.type)) {
        scheduleSave()
      }
    },
  )

  const unsubscribeMutationCache = getMutationCache(
    props.queryClient,
  ).subscribe((event) => {
    if (isCacheEventType(event.type)) {
      scheduleSave()
    }
  })

  return () => {
    unsubscribeQueryCache()
    unsubscribeMutationCache()
    save()
  }
}

/**
 * Restores persisted data to QueryCache and persists further changes.
 * @param props - The options for both restoring and saving.
 * @returns A tuple of a function that stops persisting, and a promise that resolves once the
 * restore is done.
 */
export function persistQueryClient(
  props: PersistQueryClientOptions,
): [() => void, Promise<void>] {
  let hasUnsubscribed = false
  let persistQueryClientUnsubscribe: (() => void) | undefined
  const unsubscribe = () => {
    hasUnsubscribed = true
    persistQueryClientUnsubscribe?.()
  }

  // Attempt restore
  const restorePromise = persistQueryClientRestore(props).then(() => {
    if (!hasUnsubscribed) {
      // Subscribe to changes in the query cache to trigger the save
      persistQueryClientUnsubscribe = persistQueryClientSubscribe(props)
    }
  })

  return [unsubscribe, restorePromise]
}
