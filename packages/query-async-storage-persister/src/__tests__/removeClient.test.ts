import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { QueryClient, clear, setQueryData } from '@tanstack/query-core'
import { persistQueryClientSubscribe } from '@tanstack/query-persist-client-core'
import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedClient } from '@tanstack/query-persist-client-core'

function getMockStorage() {
  const dataSet = new Map<string, string>()
  return {
    getItem: (key: string) => Promise.resolve(dataSet.get(key) ?? null),
    setItem: (key: string, value: string) => {
      dataSet.set(key, value)
      return Promise.resolve()
    },
    removeItem: (key: string) => {
      dataSet.delete(key)
      return Promise.resolve()
    },
  }
}

describe('removeClient', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should not write a pending save back to the storage after removeClient', async () => {
    const queryClient = new QueryClient()
    const persister = createAsyncStoragePersister({
      storage: getMockStorage(),
      throttleTime: 1000,
    })
    const unsubscribe = persistQueryClientSubscribe({ queryClient, persister })

    setQueryData(queryClient, ['user'], 'user-a')
    await vi.advanceTimersByTimeAsync(0)

    unsubscribe()
    await persister.removeClient()
    clear(queryClient)

    await vi.advanceTimersByTimeAsync(1000)
    await expect(persister.restoreClient()).resolves.toBeUndefined()
  })

  it('should save a client persisted after removeClient', async () => {
    const persister = createAsyncStoragePersister({
      storage: getMockStorage(),
      throttleTime: 1000,
    })
    const persistedClient: PersistedClient = {
      timestamp: Date.now(),
      buster: '',
      clientState: { mutations: [], queries: [] },
    }

    persister.persistClient(persistedClient)
    await vi.advanceTimersByTimeAsync(0)
    await persister.removeClient()
    persister.persistClient(persistedClient)

    await vi.advanceTimersByTimeAsync(1000)
    await expect(persister.restoreClient()).resolves.toStrictEqual(
      persistedClient,
    )
  })

  it('should not write a save whose serialize is in progress back to the storage after removeClient', async () => {
    const persister = createAsyncStoragePersister({
      storage: getMockStorage(),
      throttleTime: 1000,
      serialize: (client) => sleep(100).then(() => JSON.stringify(client)),
    })
    const persistedClient: PersistedClient = {
      timestamp: Date.now(),
      buster: '',
      clientState: { mutations: [], queries: [] },
    }

    persister.persistClient(persistedClient)
    await vi.advanceTimersByTimeAsync(50)
    await persister.removeClient()

    await vi.advanceTimersByTimeAsync(50)
    await expect(persister.restoreClient()).resolves.toBeUndefined()
  })

  it('should not write a save whose retry is in progress back to the storage after removeClient', async () => {
    const storage = getMockStorage()
    const setItem = storage.setItem
    let setItemCount = 0
    storage.setItem = (key, value) => {
      setItemCount++
      if (setItemCount === 1) {
        return Promise.reject(new Error('quota exceeded'))
      }
      return setItem(key, value)
    }
    const persister = createAsyncStoragePersister({
      storage,
      throttleTime: 1000,
      retry: ({ persistedClient }) => sleep(100).then(() => persistedClient),
    })
    const persistedClient: PersistedClient = {
      timestamp: Date.now(),
      buster: '',
      clientState: { mutations: [], queries: [] },
    }

    persister.persistClient(persistedClient)
    await vi.advanceTimersByTimeAsync(50)
    await persister.removeClient()

    await vi.advanceTimersByTimeAsync(50)
    await expect(persister.restoreClient()).resolves.toBeUndefined()
  })
})
