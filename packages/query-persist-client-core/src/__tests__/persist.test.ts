import {
  MutationObserver,
  QueriesObserver,
  QueryClient,
  dehydrate,
} from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  persistQueryClient,
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from '../persist'
import { createMockPersister, createSpyPersister } from './utils'

describe('persist', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
  })

  describe('persistQueryClientSubscribe', () => {
    it('should persist mutations', async () => {
      const persister = createMockPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
        dehydrateOptions: { shouldDehydrateMutation: () => true },
      })

      queryClient.getMutationCache().build(queryClient, {
        mutationFn: (text: string) => Promise.resolve(text),
      })

      const result = await persister.restoreClient()
      expect(result?.clientState.mutations).toHaveLength(1)

      unsubscribe()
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
      queryClient.setQueryData(['key'], 'data')
      await vi.waitFor(() => expect(consoleErrorMock).toHaveBeenCalledTimes(1))

      expect(persister.persistClient).toHaveBeenCalledTimes(1)
      expect(consoleErrorMock).toHaveBeenCalledWith(persistError)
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
      queryClient.setQueryData(['key'], 'data')
      await vi.waitFor(() => expect(consoleErrorMock).toHaveBeenCalledTimes(1))

      expect(persister.persistClient).not.toHaveBeenCalled()
      expect(consoleErrorMock).toHaveBeenCalledWith(dehydrateError)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)

      unsubscribe()
      consoleErrorMock.mockRestore()
      consoleWarnMock.mockRestore()
    })

    it('should save several cache changes in a row once', async () => {
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      queryClient.setQueryData(['a'], 'a')
      queryClient.setQueryData(['b'], 'b')
      queryClient.removeQueries({ queryKey: ['a'] })
      expect(persister.persistClient).not.toHaveBeenCalled()

      await vi.waitFor(() =>
        expect(persister.persistClient).toHaveBeenCalledTimes(1),
      )
      expect(persister.persistClient).toHaveBeenCalledWith(
        expect.objectContaining({
          clientState: expect.objectContaining({
            queries: [expect.objectContaining({ queryKey: ['b'] })],
          }),
        }),
      )

      queryClient.setQueryData(['b'], 'c')
      await vi.waitFor(() =>
        expect(persister.persistClient).toHaveBeenCalledTimes(2),
      )

      unsubscribe()
    })

    it('should save queued changes when unsubscribing, and nothing after that', async () => {
      const persister = createSpyPersister()

      const unsubscribe = persistQueryClientSubscribe({
        queryClient,
        persister,
      })

      queryClient.setQueryData(['key'], 'data')
      unsubscribe()
      expect(persister.persistClient).toHaveBeenCalledTimes(1)
      expect(persister.persistClient).toHaveBeenCalledWith(
        expect.objectContaining({
          clientState: expect.objectContaining({
            queries: [expect.objectContaining({ queryKey: ['key'] })],
          }),
        }),
      )

      await persister.removeClient()
      queryClient.setQueryData(['key'], 'other data')
      await sleep(10)

      expect(persister.persistClient).toHaveBeenCalledTimes(1)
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
      queryClient.setQueryData(queryKey, 1)
      await vi.waitFor(() =>
        expect(persister.persistClient).toHaveBeenCalledTimes(1),
      )

      const queryFn = vi.fn<() => number>().mockReturnValue(1)
      const observer = new QueriesObserver(queryClient, [
        { queryKey, queryFn, staleTime: Infinity },
      ])
      const unsubscribeObserver = observer.subscribe(vi.fn())
      observer.getObservers()[0]?.setOptions({
        queryKey,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
      })
      unsubscribeObserver()
      await sleep(10)

      // All events fired by manipulating observers are ignored
      expect(queryFn).not.toHaveBeenCalled()
      expect(persister.persistClient).toHaveBeenCalledTimes(1)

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
      await sleep(10)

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
      sourceClient.setQueryData(['key'], 'data')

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
      expect(queryClient.getQueryData(['key'])).toBe('data')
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

      queryClient.setQueryData(['key'], 'data')
      await vi.waitFor(() =>
        expect(persister.persistClient).toHaveBeenCalledWith(
          expect.objectContaining({
            clientState: expect.objectContaining({
              queries: [expect.objectContaining({ queryKey: ['key'] })],
            }),
          }),
        ),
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

      queryClient.setQueryData(['key'], 'data')
      await sleep(10)
      expect(persister.persistClient).not.toHaveBeenCalled()
    })
  })
})
