import { timeoutManager } from '@tanstack/query-core'
import { noop } from './utils'
import type { ManagedTimerId } from '@tanstack/query-core'
import type {
  PersistRetryer,
  PersistedClient,
  Persister,
} from '@tanstack/query-persist-client-core'

interface Storage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

interface CreateSyncStoragePersisterOptions {
  /**
   * The storage client used for setting and retrieving items from cache.
   * For SSR pass in `undefined`. Note that window.localStorage can be
   * `null` in Android WebViews depending on how they are configured.
   */
  storage: Storage | undefined | null
  /** The key to use when storing the cache */
  key?: string
  /**
   * To avoid spamming,
   * pass a time in ms to throttle saving the cache to disk
   */
  throttleTime?: number
  /**
   * How to serialize the data to storage.
   * @default `JSON.stringify`
   */
  serialize?: (client: PersistedClient) => string
  /**
   * How to deserialize the data from storage.
   * @default `JSON.parse`
   */
  deserialize?: (cachedString: string) => PersistedClient

  retry?: PersistRetryer
}

/**
 * Creates a persister that stores the client in a synchronous storage such as
 * `window.localStorage`.
 * @param options - The `storage` to persist to, the `key`, `throttleTime`, `serialize`,
 * `deserialize`, and `retry` options.
 * @returns A persister that saves, restores, and removes the client in `storage`. Removing the
 * client also drops a save that is still waiting for `throttleTime`. Without `storage`, its methods
 * do nothing.
 * @deprecated use `createAsyncStoragePersister` from `@tanstack/query-async-storage-persister` instead.
 */
export function createSyncStoragePersister({
  storage,
  key = `REACT_QUERY_OFFLINE_CACHE`,
  throttleTime = 1000,
  serialize = JSON.stringify,
  deserialize = JSON.parse,
  retry,
}: CreateSyncStoragePersisterOptions): Persister {
  if (storage) {
    const trySave = (persistedClient: PersistedClient): Error | undefined => {
      try {
        storage.setItem(key, serialize(persistedClient))
        return
      } catch (error) {
        return error as Error
      }
    }
    let generation = 0
    const throttledPersistClient = throttle(
      (persistedClient: PersistedClient, persistGeneration: number) => {
        if (persistGeneration !== generation) {
          return
        }
        let client: PersistedClient | undefined = persistedClient
        let error = trySave(client)
        let errorCount = 0
        while (error && client) {
          errorCount++
          client = retry?.({
            persistedClient: client,
            error,
            errorCount,
          })

          if (client) {
            error = trySave(client)
          }
        }
      },
      throttleTime,
    )
    return {
      persistClient: (persistedClient) => {
        throttledPersistClient(persistedClient, generation)
      },
      restoreClient: () => {
        const cacheString = storage.getItem(key)

        if (!cacheString) {
          return
        }

        return deserialize(cacheString)
      },
      removeClient: () => {
        generation++
        storage.removeItem(key)
      },
    }
  }

  return {
    persistClient: noop,
    restoreClient: noop,
    removeClient: noop,
  }
}

/**
 * Wraps a function so it runs at most once per `wait` milliseconds, with the arguments of the latest
 * call.
 * @param func - The function to throttle.
 * @param wait - The time to wait before running `func`, in milliseconds.
 * @returns The throttled function.
 */
function throttle<TArgs extends Array<any>>(
  func: (...args: TArgs) => any,
  wait = 100,
) {
  let timer: ManagedTimerId | null = null
  let params: TArgs
  return function (...args: TArgs) {
    params = args
    if (timer === null) {
      timer = timeoutManager.setTimeout(() => {
        func(...params)
        timer = null
      }, wait)
    }
  }
}
