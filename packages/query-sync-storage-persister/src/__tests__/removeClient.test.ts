import { QueryClient } from '@tanstack/query-core'
import { persistQueryClientSubscribe } from '@tanstack/query-persist-client-core'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedClient } from '@tanstack/query-persist-client-core'

function getMockStorage() {
  const dataSet = new Map<string, string>()
  return {
    getItem: (key: string) => dataSet.get(key) ?? null,
    setItem: (key: string, value: string) => {
      dataSet.set(key, value)
    },
    removeItem: (key: string) => {
      dataSet.delete(key)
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
    const persister = createSyncStoragePersister({
      storage: getMockStorage(),
      throttleTime: 1000,
    })
    const unsubscribe = persistQueryClientSubscribe({ queryClient, persister })

    queryClient.setQueryData(['user'], 'user-a')

    unsubscribe()
    persister.removeClient()
    queryClient.clear()

    await vi.advanceTimersByTimeAsync(1000)
    expect(persister.restoreClient()).toBeUndefined()
  })

  it('should save a client persisted after removeClient', async () => {
    const persister = createSyncStoragePersister({
      storage: getMockStorage(),
      throttleTime: 1000,
    })
    const persistedClient: PersistedClient = {
      timestamp: Date.now(),
      buster: '',
      clientState: { mutations: [], queries: [] },
    }

    persister.removeClient()
    persister.persistClient(persistedClient)

    await vi.advanceTimersByTimeAsync(1000)
    expect(persister.restoreClient()).toStrictEqual(persistedClient)
  })
})
