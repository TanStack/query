import {
  Mutation,
  MutationObserver,
  QueriesObserver,
  QueryClient,
  clear,
  dehydrate,
  getQueryData,
  setQueryData,
} from '@tanstack/query-core'
import {
  persistQueryClient,
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from '@tanstack/query-persist-client-core'
import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockPersister, createSpyPersister } from './utils'

describe('persist', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    clear(queryClient)
  })

  describe('persistQueryClientSubscribe', () => {
    it('should persist mutations', async () => {
      const persister = createMockPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
        dehydrateOptions: { shouldDehydrateMutation: () => true },
      })

      Mutation.build(queryClient, {
        mutationFn: (text: string) => Promise.resolve(text),
      })

      const result = await persister.restoreClient()
      expect(result?.clientState.mutations).toHaveLength(1)

      unsubscribe()
    })

    it('should save changes of the same tick once', async () => {
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      setQueryData(queryClient, ['one'], 1)
      setQueryData(queryClient, ['two'], 2)
      expect(persister.persistClient).not.toHaveBeenCalled()
      await sleep(0)

      expect(persister.persistClient).toHaveBeenCalledTimes(1)
      expect(persister.persistClient).toHaveBeenCalledWith(
        expect.objectContaining({
          clientState: expect.objectContaining({
            queries: [
              expect.objectContaining({ queryKey: ['one'] }),
              expect.objectContaining({ queryKey: ['two'] }),
            ],
          }),
        }),
      )

      unsubscribe()
    })

    it('should save a pending change on unsubscribe, and nothing after it', async () => {
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      setQueryData(queryClient, ['key'], 'data')
      unsubscribe()
      expect(persister.persistClient).toHaveBeenCalledTimes(1)

      clear(queryClient)
      await sleep(0)

      expect(persister.persistClient).toHaveBeenCalledTimes(1)
      expect(persister.persistClient).toHaveBeenCalledWith(
        expect.objectContaining({
          clientState: expect.objectContaining({
            queries: [expect.objectContaining({ queryKey: ['key'] })],
          }),
        }),
      )
    })

    it('should catch and log errors in `persistClient`', async () => {
      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)
      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockReturnValue(undefined)

      const persistError = new Error('Error persisting client')
      const persister = createSpyPersister()
      vi.spyOn(persister, 'persistClient').mockRejectedValue(persistError)

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      // Triggers 1 save: the query being added and its data being updated
      // happen in the same tick
      setQueryData(queryClient, ['key'], 'data')
      await vi.waitFor(() => expect(consoleErrorMock).toHaveBeenCalledTimes(1))

      expect(persister.persistClient).toHaveBeenCalledTimes(1)
      expect(consoleErrorMock).toHaveBeenNthCalledWith(1, persistError)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)

      unsubscribe()
      consoleErrorMock.mockRestore()
      consoleWarnMock.mockRestore()
    })

    it('should catch and log errors thrown while dehydrating', async () => {
      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)
      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockReturnValue(undefined)

      const dehydrateError = new Error('Error dehydrating query')
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
        dehydrateOptions: {
          shouldDehydrateQuery: () => {
            throw dehydrateError
          },
        },
      })

      // Triggers 1 save: the query being added and its data being updated
      // happen in the same tick
      setQueryData(queryClient, ['key'], 'data')
      await vi.waitFor(() => expect(consoleErrorMock).toHaveBeenCalledTimes(1))

      expect(persister.persistClient).not.toHaveBeenCalled()
      expect(consoleErrorMock).toHaveBeenNthCalledWith(1, dehydrateError)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)

      unsubscribe()
      consoleErrorMock.mockRestore()
      consoleWarnMock.mockRestore()
    })
  })

  describe('persistQueryClientSave', () => {
    it('should not be triggered on observer type events', async () => {
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      const queryKey = ['test']
      const queryFn = vi.fn<() => number>().mockReturnValue(1)
      const observer = new QueriesObserver(queryClient, [{ queryKey, queryFn }])
      const unsubscribeObserver = observer.subscribe(vi.fn())
      await sleep(0)

      // persistClient is called 2 times so far:
      // 1. When query is added and starts to fetch, in the same tick
      // 2. When queryFn is resolved
      expect(persister.persistClient).toHaveBeenCalledTimes(2)

      observer
        .getObservers()[0]
        ?.setOptions({ queryKey, queryFn, refetchOnWindowFocus: false })
      unsubscribeObserver()
      await sleep(0)

      // All events fired by manipulating observers are ignored
      expect(persister.persistClient).toHaveBeenCalledTimes(2)

      setQueryData(queryClient, queryKey, 2)
      await sleep(0)

      // 3. When setQueryData is called
      expect(persister.persistClient).toHaveBeenCalledTimes(3)

      unsubscribe()
    })

    it('should not be triggered on mutation observer type events', async () => {
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      const observer = new MutationObserver(queryClient, {
        mutationFn: () => Promise.resolve('data'),
      })
      const unsubscribeObserver = observer.subscribe(vi.fn())
      observer.setOptions({ mutationKey: ['test'] })
      unsubscribeObserver()
      await sleep(0)

      // Events fired by manipulating the mutation observer are not cache
      // events, so they must not trigger a persist.
      expect(persister.persistClient).not.toHaveBeenCalled()

      unsubscribe()
    })
  })

  describe('persistQueryClientRestore', () => {
    let persister: ReturnType<typeof createSpyPersister>

    beforeEach(() => {
      persister = createSpyPersister()
    })

    it('should rethrow exceptions in `restoreClient`', async () => {
      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)

      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockReturnValue(undefined)

      const restoreError = new Error('Error restoring client')

      persister.restoreClient = () => Promise.reject(restoreError)

      await expect(
        persistQueryClientRestore({
          queryClient,
          persister,
        }),
      ).rejects.toBe(restoreError)

      expect(consoleErrorMock).toHaveBeenCalledTimes(1)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)
      expect(consoleErrorMock).toHaveBeenNthCalledWith(1, restoreError)
    })

    it('should rethrow exceptions in `removeClient` before `restoreClient`', async () => {
      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)

      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockReturnValue(undefined)

      const restoreError = new Error('Error restoring client')
      const removeError = new Error('Error removing client')

      persister.restoreClient = () => Promise.reject(restoreError)
      persister.removeClient = () => Promise.reject(removeError)

      await expect(
        persistQueryClientRestore({
          queryClient,
          persister,
        }),
      ).rejects.toBe(removeError)

      expect(consoleErrorMock).toHaveBeenCalledTimes(1)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)
      expect(consoleErrorMock).toHaveBeenNthCalledWith(1, restoreError)
    })

    it('should rethrow error in `removeClient`', async () => {
      const removeError = new Error('Error removing client')

      persister.removeClient = () => Promise.reject(removeError)
      persister.restoreClient = () => {
        return Promise.resolve({
          buster: 'random-buster',
          clientState: {
            mutations: [],
            queries: [],
          },
          timestamp: new Date().getTime(),
        })
      }

      await expect(
        persistQueryClientRestore({
          queryClient,
          persister,
        }),
      ).rejects.toBe(removeError)
    })

    it('should hydrate the query client when the persisted cache is valid', async () => {
      const sourceClient = new QueryClient()
      setQueryData(sourceClient, ['key'], 'data')

      persister.restoreClient = () =>
        Promise.resolve({
          buster: '',
          clientState: dehydrate(sourceClient),
          timestamp: Date.now(),
        })

      await persistQueryClientRestore({
        queryClient,
        persister,
      })
      expect(persister.removeClient).not.toHaveBeenCalled()
      expect(getQueryData(queryClient, ['key'])).toBe('data')
    })

    it('should remove the client when the persisted cache is expired', async () => {
      persister.restoreClient = () =>
        Promise.resolve({
          buster: '',
          clientState: { mutations: [], queries: [] },
          timestamp: Date.now() - 1000,
        })

      await persistQueryClientRestore({
        queryClient,
        persister,
        maxAge: 100,
      })
      expect(persister.removeClient).toHaveBeenCalledTimes(1)
    })

    it('should remove the client when the buster does not match', async () => {
      persister.restoreClient = () =>
        Promise.resolve({
          buster: 'old-buster',
          clientState: { mutations: [], queries: [] },
          timestamp: Date.now(),
        })

      await persistQueryClientRestore({
        queryClient,
        persister,
        buster: 'new-buster',
      })
      expect(persister.removeClient).toHaveBeenCalledTimes(1)
    })

    it('should remove the client when the persisted cache has no timestamp', async () => {
      persister.restoreClient = () =>
        Promise.resolve({
          buster: '',
          clientState: { mutations: [], queries: [] },
          timestamp: 0,
        })

      await persistQueryClientRestore({
        queryClient,
        persister,
      })
      expect(persister.removeClient).toHaveBeenCalledTimes(1)
    })
  })

  describe('persistQueryClient', () => {
    it('should subscribe to the query cache after a successful restore', async () => {
      const persister = createSpyPersister()
      persister.restoreClient = () => Promise.resolve(undefined)

      const [unsubscribe, restorePromise] = persistQueryClient({
        queryClient,
        persister,
      })
      await restorePromise

      setQueryData(queryClient, ['key'], 'data')
      await sleep(0)
      expect(persister.persistClient).toHaveBeenCalledWith(
        expect.objectContaining({
          clientState: expect.objectContaining({
            queries: [expect.objectContaining({ queryKey: ['key'] })],
          }),
        }),
      )

      unsubscribe()
    })

    it('should subscribe to the query cache after a failed restore', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      vi.spyOn(console, 'warn').mockReturnValue(undefined)

      const restoreError = new Error('Error restoring client')
      const persister = createSpyPersister()
      persister.restoreClient = () => Promise.reject(restoreError)

      const [unsubscribe, restorePromise] = persistQueryClient({
        queryClient,
        persister,
      })
      await expect(restorePromise).rejects.toBe(restoreError)

      setQueryData(queryClient, ['key'], 'data')
      await sleep(0)
      expect(persister.persistClient).toHaveBeenCalledWith(
        expect.objectContaining({
          clientState: expect.objectContaining({
            queries: [expect.objectContaining({ queryKey: ['key'] })],
          }),
        }),
      )

      unsubscribe()
    })

    it('should not subscribe when unsubscribed before the restore completes', async () => {
      const persister = createSpyPersister()
      let resolveRestore: () => void
      persister.restoreClient = () =>
        new Promise((resolve) => {
          resolveRestore = () => resolve(undefined)
        })

      const [unsubscribe, restorePromise] = persistQueryClient({
        queryClient,
        persister,
      })
      // Unsubscribe before the restore resolves
      unsubscribe()
      resolveRestore!()
      await restorePromise

      setQueryData(queryClient, ['key'], 'data')
      await sleep(0)
      expect(persister.persistClient).not.toHaveBeenCalled()
    })
  })
})
