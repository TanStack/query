import {
  InfiniteQueryObserver,
  MutationCache,
  MutationObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  dehydrate,
  dehydrateQuery,
  hydrate,
  hydrateQueries,
  noop,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeMutation, mockOnlineManagerIsOnline } from './utils'
import type {
  MutationFunction,
  MutationFunctionContext,
  QueryFunction,
  QueryKey,
} from '@tanstack/query-core'

describe('dehydration and rehydration', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('hydrateQueries', () => {
    it('should leave existing queries alone and return them if skipExisting is true', () => {
      const existingKey = createKey()
      const newKey = createKey()
      const serverClient = new QueryClient()
      serverClient.setQueryData(existingKey, 'server', { updatedAt: 2 })
      serverClient.setQueryData(newKey, 'server', { updatedAt: 2 })
      const { queries } = dehydrate(serverClient)
      const client = new QueryClient()
      client.setQueryData(existingKey, 'client', { updatedAt: 1 })

      const skippedQueries = hydrateQueries(client, queries, undefined, true)

      expect(skippedQueries).toStrictEqual([queries[0]])
      expect(client.getQueryData(existingKey)).toBe('client')
      expect(client.getQueryData(newKey)).toBe('server')

      hydrateQueries(client, skippedQueries)

      expect(client.getQueryData(existingKey)).toBe('server')
    })

    it('should add a new query with its data, so that cache listeners can read it', () => {
      const key = createKey()
      const serverClient = new QueryClient()
      serverClient.setQueryData(key, 'server')

      const client = new QueryClient()
      const events: Array<[string, unknown]> = []
      client.getQueryCache().subscribe(({ type, query }) => {
        events.push([type, query.state.data])
      })

      hydrateQueries(client, dehydrate(serverClient).queries)

      expect(events).toStrictEqual([['added', 'server']])
    })
  })

  describe('dehydrateQuery', () => {
    it('should dehydrate a query directly without optional callbacks', () => {
      const key = createKey()
      const queryClient = new QueryClient()
      queryClient.setQueryData(key, 'data')
      const query = queryClient.getQueryCache().find({ queryKey: key })!
      const dehydratedAt = new Date('2024-01-01T00:00:00.000Z')
      vi.setSystemTime(dehydratedAt)

      const dehydrated = dehydrateQuery(query)

      expect(dehydrated).toMatchObject({
        queryHash: query.queryHash,
        queryKey: key,
        state: query.state,
      })
      expect(dehydrated.dehydratedAt).toBe(dehydratedAt.getTime())
      expect(dehydrated.state).not.toBe(query.state)
      expect(dehydrated.promise).toBeUndefined()

      queryClient.clear()
    })

    it('should serialize data when dehydrating a query directly', () => {
      const key = createKey()
      const data = new Date('2024-01-01T00:00:00.000Z')
      const serializeData = vi.fn<(value: Date) => string>((value: Date) =>
        value.toISOString(),
      )
      const queryClient = new QueryClient()
      queryClient.setQueryData(key, data)
      const query = queryClient.getQueryCache().find({ queryKey: key })!

      const dehydrated = dehydrateQuery(query, serializeData)

      expect(dehydrated.state.data).toBe('2024-01-01T00:00:00.000Z')
      expect(serializeData).toHaveBeenCalledExactlyOnceWith(data)
      expect(query.state.data).toBe(data)

      queryClient.clear()
    })

    it('should use shouldRedactErrors when dehydrating a query directly', async () => {
      const key = createKey()
      const testError = new Error('original error')
      const shouldRedactErrors = vi.fn<() => boolean>(() => false)
      const queryClient = new QueryClient()
      const promise = queryClient
        .query({
          queryKey: key,
          queryFn: () => Promise.reject(testError),
          retry: false,
        })
        .catch(noop)
      const query = queryClient.getQueryCache().find({ queryKey: key })!

      const dehydrated = dehydrateQuery(query, undefined, shouldRedactErrors)

      await expect(dehydrated.promise).rejects.toBe(testError)
      expect(shouldRedactErrors).toHaveBeenCalledExactlyOnceWith(testError)
      await promise

      queryClient.clear()
    })
  })

  it('should work with serializable values', async () => {
    const stringKey = createKey()
    const numberKey = createKey()
    const booleanKey = createKey()
    const nullKey = createKey()
    const arrayKey = createKey()
    const nestedKey = createKey()

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: stringKey,
        queryFn: () => sleep(0).then(() => 'string'),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: numberKey,
        queryFn: () => sleep(0).then(() => 1),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: booleanKey,
        queryFn: () => sleep(0).then(() => true),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: nullKey,
        queryFn: () => sleep(0).then(() => null),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: arrayKey,
        queryFn: () => sleep(0).then(() => ['string', 0]),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: nestedKey,
        queryFn: () => sleep(0).then(() => ({ key: [{ nestedKey: 1 }] })),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({
      queryCache: hydrationCache,
    })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: stringKey })?.state.data).toBe(
      'string',
    )
    expect(hydrationCache.find({ queryKey: numberKey })?.state.data).toBe(1)
    expect(hydrationCache.find({ queryKey: booleanKey })?.state.data).toBe(true)
    expect(hydrationCache.find({ queryKey: nullKey })?.state.data).toBeNull()
    expect(
      hydrationCache.find({ queryKey: arrayKey })?.state.data,
    ).toStrictEqual(['string', 0])
    expect(
      hydrationCache.find({ queryKey: nestedKey })?.state.data,
    ).toStrictEqual({
      key: [{ nestedKey: 1 }],
    })

    const fetchDataAfterHydration =
      vi.fn<(...args: Array<unknown>) => unknown>()
    await hydrationClient
      .query({
        queryKey: stringKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 1000,
      })
      .catch(noop)
    await hydrationClient
      .query({
        queryKey: numberKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 1000,
      })
      .catch(noop)
    await hydrationClient
      .query({
        queryKey: booleanKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 1000,
      })
      .catch(noop)
    await hydrationClient
      .query({
        queryKey: nullKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 1000,
      })
      .catch(noop)
    await hydrationClient
      .query({
        queryKey: arrayKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 1000,
      })
      .catch(noop)
    await hydrationClient
      .query({
        queryKey: nestedKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 1000,
      })
      .catch(noop)
    expect(fetchDataAfterHydration).toHaveBeenCalledTimes(0)

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should not dehydrate queries if dehydrateQueries is set to false', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'string'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)

    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateQuery: () => false,
    })

    expect(dehydrated.queries).toHaveLength(0)

    queryClient.clear()
  })

  it('should use the garbage collection time from the client', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'string'),
        gcTime: 50,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)

    await vi.advanceTimersByTimeAsync(20)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: key })?.state.data).toBe('string')
    await vi.advanceTimersByTimeAsync(100)
    expect(hydrationCache.find({ queryKey: key })?.state.data).toBe('string')

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should be able to provide default options for the hydrated queries', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'string'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)
    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, parsed, {
      defaultOptions: { queries: { retry: 10 } },
    })
    expect(hydrationCache.find({ queryKey: key })?.options.retry).toBe(10)
    queryClient.clear()
    hydrationClient.clear()
  })

  it('should respect query defaultOptions specified on the QueryClient', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })
    void queryClient
      .query({
        queryKey: key,
        retry: 0,
        queryFn: () => Promise.reject(new Error('error')),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient)
    expect(dehydrated.queries).toHaveLength(1)
    expect(dehydrated.queries[0]?.state.error).toStrictEqual(new Error('error'))
    const stringified = JSON.stringify(dehydrated)
    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({
      queryCache: hydrationCache,
      defaultOptions: { hydrate: { queries: { retry: 10 } } },
    })
    hydrate(hydrationClient, parsed, {
      defaultOptions: { queries: { gcTime: 10 } },
    })
    expect(hydrationCache.find({ queryKey: key })?.options.retry).toBe(10)
    expect(hydrationCache.find({ queryKey: key })?.options.gcTime).toBe(10)
    queryClient.clear()
    hydrationClient.clear()
  })

  it('should respect mutation defaultOptions specified on the QueryClient', async () => {
    const key = createKey()
    const mutationCache = new MutationCache()
    const queryClient = new QueryClient({
      mutationCache,
      defaultOptions: {
        dehydrate: {
          shouldDehydrateMutation: (mutation) => mutation.state.data === 'done',
        },
      },
    })
    await executeMutation(
      queryClient,
      {
        mutationKey: key,
        mutationFn: () => Promise.resolve('done'),
      },
      undefined,
    )

    const dehydrated = dehydrate(queryClient)
    expect(dehydrated.mutations).toHaveLength(1)
    expect(dehydrated.mutations[0]?.state.data).toBe('done')
    const stringified = JSON.stringify(dehydrated)
    const parsed = JSON.parse(stringified)
    const hydrationCache = new MutationCache()
    const hydrationClient = new QueryClient({
      mutationCache: hydrationCache,
      defaultOptions: { hydrate: { mutations: { retry: 10 } } },
    })
    hydrate(hydrationClient, parsed, {
      defaultOptions: { mutations: { gcTime: 10 } },
    })
    expect(hydrationCache.find({ mutationKey: key })?.options.retry).toBe(10)
    expect(hydrationCache.find({ mutationKey: key })?.options.gcTime).toBe(10)
    queryClient.clear()
    hydrationClient.clear()
  })

  it('should work with complex keys', async () => {
    const key = createKey()
    const complexKey = [...key, { key: ['string'], key2: 0 }]
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: complexKey,
        queryFn: () => sleep(0).then(() => 'string'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, parsed)
    expect(
      hydrationCache.find({
        queryKey: complexKey,
      })?.state.data,
    ).toBe('string')

    const fetchDataAfterHydration =
      vi.fn<(...args: Array<unknown>) => unknown>()
    await hydrationClient
      .query({
        queryKey: complexKey,
        queryFn: fetchDataAfterHydration,
        staleTime: 100,
      })
      .catch(noop)
    expect(fetchDataAfterHydration).toHaveBeenCalledTimes(0)

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should only hydrate successful queries by default', async () => {
    const successKey = createKey()
    const loadingKey = createKey()
    const errorKey = createKey()

    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: successKey,
        queryFn: () => sleep(0).then(() => 'success'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    void queryClient
      .query({
        queryKey: loadingKey,
        queryFn: () => sleep(10000).then(() => 'loading'),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: errorKey,
        queryFn: () => {
          throw new Error()
        },
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: successKey })?.state.data).toBe(
      'success',
    )
    expect(hydrationCache.find({ queryKey: loadingKey })).toBeUndefined()
    expect(hydrationCache.find({ queryKey: errorKey })).toBeUndefined()

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should filter queries via dehydrateQuery', async () => {
    const stringKey = createKey()
    const numberKey = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: stringKey,
        queryFn: () => sleep(0).then(() => 'string'),
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: numberKey,
        queryFn: () => sleep(0).then(() => 1),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateQuery: (query) => query.queryKey !== stringKey,
    })

    // This is testing implementation details that can change and are not
    // part of the public API, but is important for keeping the payload small
    const dehydratedQuery = dehydrated.queries.find(
      (query) => query.queryKey === stringKey,
    )
    expect(dehydratedQuery).toBeUndefined()

    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: stringKey })).toBeUndefined()
    expect(hydrationCache.find({ queryKey: numberKey })?.state.data).toBe(1)

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should not overwrite query in cache if hydrated query is older', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    const promise1 = queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(5).then(() => 'string-older'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(5)
    await promise1
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    const promise2 = hydrationClient
      .query({
        queryKey: key,
        queryFn: () => sleep(5).then(() => 'string-newer'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(5)
    await promise2

    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: key })?.state.data).toBe(
      'string-newer',
    )

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should overwrite query in cache if hydrated query is newer', async () => {
    const key = createKey()
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    const promise1 = hydrationClient
      .query({
        queryKey: key,
        queryFn: () => sleep(5).then(() => 'string-older'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(5)
    await promise1

    // ---

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    const promise2 = queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(5).then(() => 'string-newer'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(5)
    await promise2
    const dehydrated = dehydrate(queryClient)
    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: key })?.state.data).toBe(
      'string-newer',
    )

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should not cause an unhandled rejection if a query fails after it was dehydrated', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const onUnhandledRejection = vi.fn<NodeJS.UnhandledRejectionListener>()
    process.on('unhandledRejection', onUnhandledRejection)
    try {
      const queryClient = new QueryClient()
      queryClient
        .query({
          queryKey: createKey(),
          queryFn: () => sleep(10).then(() => Promise.reject(new Error())),
        })
        .catch(noop)
      const { queries } = dehydrate(queryClient, {
        shouldDehydrateQuery: () => true,
      })
      expect(queries[0]?.promise).toBeInstanceOf(Promise)

      await vi.advanceTimersByTimeAsync(10)
      vi.useRealTimers()
      await sleep(0)
      expect(onUnhandledRejection).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', onUnhandledRejection)
      consoleErrorMock.mockRestore()
    }
  })

  it('should keep data that was hydrated during a fetch when the fetch is cancelled', async () => {
    const key = createKey()
    const serverClient = new QueryClient()
    serverClient.setQueryData(key, 'hydrated', { updatedAt: 2 })
    const client = new QueryClient()
    client.setQueryData(key, 'old', { updatedAt: 1 })

    client
      .query({ queryKey: key, queryFn: () => sleep(10).then(() => 'fetched') })
      .catch(noop)
    hydrate(client, dehydrate(serverClient))
    await client.cancelQueries({ queryKey: key })

    expect(client.getQueryState(key)).toMatchObject({
      data: 'hydrated',
      dataUpdatedAt: 2,
      fetchStatus: 'idle',
    })
  })

  it('should keep newer initialData hydrated during a cancelled refetch', async () => {
    const key = createKey()
    const serverClient = new QueryClient()
    await serverClient.query({
      queryKey: key,
      queryFn: () => 'fetched',
      initialData: 'hydrated',
      initialDataUpdatedAt: 2,
      staleTime: Infinity,
    })

    const client = new QueryClient()
    client.setQueryData(key, 'old', { updatedAt: 1 })
    const refetch = client.query({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'fetched'),
    })
    hydrate(client, dehydrate(serverClient))
    expect(client.getQueryState(key)).toMatchObject({
      data: 'hydrated',
      fetchStatus: 'fetching',
    })

    await client.cancelQueries({ queryKey: key })

    await expect(refetch).resolves.toBe('hydrated')
    expect(client.getQueryState(key)).toMatchObject({
      data: 'hydrated',
      dataUpdatedAt: 2,
      dataUpdateCount: 0,
      fetchStatus: 'idle',
    })
  })

  it('should be able to dehydrate mutations and continue on hydration', async () => {
    const key = createKey()
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)
    const onlineMock = mockOnlineManagerIsOnline(false)

    const serverAddTodo = vi
      .fn<MutationFunction<{ id: number; text: string }, { text: string }>>()
      .mockRejectedValue(new Error('offline'))
    const serverOnMutate = vi
      .fn<
        (variables: { text: string }) => {
          optimisticTodo: { id: number; text: string }
        }
      >()
      .mockImplementation((variables: { text: string }) => {
        const optimisticTodo = { id: 1, text: variables.text }
        return { optimisticTodo }
      })
    const serverOnSuccess =
      vi.fn<
        (
          data: { id: number; text: string },
          variables: { text: string },
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    const serverClient = new QueryClient()

    serverClient.setMutationDefaults(key, {
      mutationFn: serverAddTodo,
      onMutate: serverOnMutate,
      onSuccess: serverOnSuccess,
      retry: 3,
      retryDelay: 10,
    })

    executeMutation(
      serverClient,
      {
        mutationKey: key,
      },
      { text: 'text' },
    ).catch(() => undefined)
    await vi.advanceTimersByTimeAsync(50)

    const dehydrated = dehydrate(serverClient)
    const stringified = JSON.stringify(dehydrated)

    serverClient.clear()

    // ---

    onlineMock.mockReturnValue(true)

    const parsed = JSON.parse(stringified)
    const client = new QueryClient()

    const clientAddTodo = vi
      .fn<MutationFunction<{ id: number; text: string }, { text: string }>>()
      .mockImplementation((variables) => {
        return Promise.resolve({ id: 2, text: variables.text })
      })
    const clientOnMutate = vi
      .fn<
        (variables: { text: string }) => {
          optimisticTodo: { id: number; text: string }
        }
      >()
      .mockImplementation((variables: { text: string }) => {
        const optimisticTodo = { id: 1, text: variables.text }
        return { optimisticTodo }
      })
    const clientOnSuccess =
      vi.fn<
        (
          data: { id: number; text: string },
          variables: { text: string },
          onMutateResult: unknown,
          context: MutationFunctionContext,
        ) => void
      >()

    client.setMutationDefaults(key, {
      mutationFn: clientAddTodo,
      onMutate: clientOnMutate,
      onSuccess: clientOnSuccess,
      retry: 3,
      retryDelay: 10,
    })

    hydrate(client, parsed)

    await client.resumePausedMutations()
    expect(clientAddTodo).toHaveBeenCalledTimes(1)
    expect(clientOnMutate).not.toHaveBeenCalled()
    expect(clientOnSuccess).toHaveBeenCalledTimes(1)
    expect(clientOnSuccess).toHaveBeenCalledWith(
      { id: 2, text: 'text' },
      { text: 'text' },
      { optimisticTodo: { id: 1, text: 'text' } },
      {
        client: expect.toSatisfy((value) => value === client),
        meta: undefined,
        mutationKey: key,
      },
    )

    client.clear()
  })

  it('should not dehydrate mutations if dehydrateMutations is set to false', async () => {
    const key = createKey()
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const serverAddTodo = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error('offline'))

    const queryClient = new QueryClient()

    queryClient.setMutationDefaults(key, {
      mutationFn: serverAddTodo,
      retry: false,
    })

    executeMutation(
      queryClient,
      {
        mutationKey: key,
      },
      { text: 'text' },
    ).catch(() => undefined)
    await vi.advanceTimersByTimeAsync(1)
    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateMutation: () => false,
    })

    expect(dehydrated.mutations).toHaveLength(0)

    queryClient.clear()
  })

  it('should not dehydrate mutation if mutation state is set to pause', async () => {
    const key = createKey()
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const serverAddTodo = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error('offline'))

    const queryClient = new QueryClient()

    queryClient.setMutationDefaults(key, {
      mutationFn: serverAddTodo,
      retry: 1,
      retryDelay: 20,
    })

    executeMutation(
      queryClient,
      {
        mutationKey: key,
      },
      { text: 'text' },
    ).catch(() => undefined)

    // Dehydrate mutation between retries
    await vi.advanceTimersByTimeAsync(1)
    const dehydrated = dehydrate(queryClient)

    expect(dehydrated.mutations).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(30)
    queryClient.clear()
  })

  it('should support hydratedState with undefined queries and mutations', () => {
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })

    expect(() => hydrate(queryClient, { mutations: [] })).not.toThrow()
    expect(() => hydrate(queryClient, {})).not.toThrow()
    expect(() => hydrate(queryClient, { queries: [] })).not.toThrow()

    queryClient.clear()
  })

  it('should set the fetchStatus to idle when creating a query with dehydrate', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })

    let isInitialFetch = true
    let resolvePromise: (value: unknown) => void = () => undefined

    const customFetchData = () => {
      const promise = new Promise((resolve) => {
        resolvePromise = resolve
      })
      // Resolve the promise in initial fetch
      // because we are awaiting the query first time
      if (isInitialFetch) {
        resolvePromise('string')
      }
      isInitialFetch = false
      return promise
    }

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => customFetchData(),
      })
      .catch(noop)

    queryClient.refetchQueries({ queryKey: key })

    const dehydrated = dehydrate(queryClient)
    resolvePromise('string')
    expect(
      dehydrated.queries.find((q) => q.queryHash === JSON.stringify(key))?.state
        .fetchStatus,
    ).toBe('fetching')
    const stringified = JSON.stringify(dehydrated)

    // ---
    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: key })?.state.fetchStatus).toBe(
      'idle',
    )
  })

  it('should dehydrate and hydrate meta for queries', async () => {
    const metaKey = createKey()
    const noMetaKey = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })
    void queryClient
      .query({
        queryKey: metaKey,
        queryFn: () => Promise.resolve('meta'),
        meta: {
          some: 'meta',
        },
      })
      .catch(noop)
    void queryClient
      .query({
        queryKey: noMetaKey,
        queryFn: () => Promise.resolve('no-meta'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)

    const dehydrated = dehydrate(queryClient)

    expect(
      dehydrated.queries.find((q) => q.queryHash === JSON.stringify(metaKey))
        ?.meta,
    ).toStrictEqual({
      some: 'meta',
    })

    expect(
      dehydrated.queries.find((q) => q.queryHash === JSON.stringify(noMetaKey))
        ?.meta,
    ).toBeUndefined()

    expect(
      Object.keys(
        dehydrated.queries.find(
          (q) => q.queryHash === JSON.stringify(noMetaKey),
        )!,
      ),
    ).not.toStrictEqual(expect.arrayContaining(['meta']))

    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({
      queryCache: hydrationCache,
    })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: metaKey })?.meta).toStrictEqual({
      some: 'meta',
    })
    expect(hydrationCache.find({ queryKey: noMetaKey })?.meta).toBeUndefined()
  })

  it('should dehydrate and hydrate meta for mutations', async () => {
    const metaKey = createKey()
    const noMetaKey = createKey()
    const mutationCache = new MutationCache()
    const queryClient = new QueryClient({ mutationCache })

    await executeMutation(
      queryClient,
      {
        mutationKey: metaKey,
        mutationFn: () => Promise.resolve('meta'),
        meta: {
          some: 'meta',
        },
      },
      undefined,
    )

    await executeMutation(
      queryClient,
      {
        mutationKey: noMetaKey,
        mutationFn: () => Promise.resolve('no-meta'),
      },
      undefined,
    )

    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateMutation: () => true,
    })

    expect(Object.keys(dehydrated.mutations[0]!)).toStrictEqual(
      expect.arrayContaining(['meta']),
    )
    expect(dehydrated.mutations[0]?.meta).toStrictEqual({
      some: 'meta',
    })

    expect(Object.keys(dehydrated.mutations[1]!)).not.toStrictEqual(
      expect.arrayContaining(['meta']),
    )
    expect(dehydrated.mutations[1]?.meta).toBeUndefined()

    const stringified = JSON.stringify(dehydrated)

    // ---

    const parsed = JSON.parse(stringified)
    const hydrationCache = new MutationCache()
    const hydrationClient = new QueryClient({
      mutationCache: hydrationCache,
    })
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ mutationKey: metaKey })?.meta).toStrictEqual({
      some: 'meta',
    })
    expect(
      hydrationCache.find({ mutationKey: noMetaKey })?.meta,
    ).toBeUndefined()
  })

  it('should not change fetchStatus when updating a query with dehydrate', async () => {
    const key = createKey()
    const queryClient = new QueryClient()

    const options = {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'string'),
    } as const

    const prefetchPromise = queryClient.query(options).catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await prefetchPromise

    const dehydrated = dehydrate(queryClient)
    expect(
      dehydrated.queries.find((q) => q.queryHash === JSON.stringify(key))?.state
        .fetchStatus,
    ).toBe('idle')
    const stringified = JSON.stringify(dehydrated)

    // ---
    const parsed = JSON.parse(stringified)
    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })

    const promise = hydrationClient.query(options).catch(noop)
    hydrate(hydrationClient, parsed)
    expect(hydrationCache.find({ queryKey: key })?.state.fetchStatus).toBe(
      'fetching',
    )
    await vi.advanceTimersByTimeAsync(10)
    await promise
    expect(hydrationCache.find({ queryKey: key })?.state.fetchStatus).toBe(
      'idle',
    )
  })

  it('should dehydrate and hydrate mutation scopes', () => {
    const key = createKey()
    const queryClient = new QueryClient()
    mockOnlineManagerIsOnline(false)

    void executeMutation(
      queryClient,
      {
        mutationKey: key,
        mutationFn: () => {
          return Promise.resolve('mutation')
        },
        scope: {
          id: 'scope',
        },
      },
      'vars',
    )

    const dehydrated = dehydrate(queryClient)
    expect(dehydrated.mutations[0]?.scope?.id).toBe('scope')
    const stringified = JSON.stringify(dehydrated)

    // ---
    const parsed = JSON.parse(stringified)
    const hydrationCache = new MutationCache()
    const hydrationClient = new QueryClient({ mutationCache: hydrationCache })

    hydrate(hydrationClient, parsed)
    expect(dehydrated.mutations[0]?.scope?.id).toBe('scope')
  })

  it('should resume mutations in their original scopes after the observer changes scope', async () => {
    const online = mockOnlineManagerIsOnline(false)
    const client = new QueryClient()
    const mutationKey = createKey()
    const started: Array<string> = []
    const mutationFn = (edit: string) => {
      started.push(edit)
      return sleep(10)
    }
    const observer = new MutationObserver(client, {
      mutationKey,
      mutationFn,
      scope: { id: 'a' },
    })

    void observer.mutate('a1')
    void observer.mutate('a2')
    observer.setOptions({ mutationKey, mutationFn, scope: { id: 'b' } })
    void observer.mutate('b1')
    await vi.advanceTimersByTimeAsync(0)
    const saved = JSON.stringify(dehydrate(client))
    client.clear()

    online.mockRestore()
    const restored = new QueryClient()
    restored.setMutationDefaults(mutationKey, { mutationFn })
    hydrate(restored, JSON.parse(saved))
    const resumed = restored.resumePausedMutations()
    await vi.advanceTimersByTimeAsync(0)
    expect(started).toStrictEqual(['a1', 'b1'])

    await vi.advanceTimersByTimeAsync(20)
    await resumed
    expect(started).toStrictEqual(['a1', 'b1', 'a2'])
    restored.clear()
  })

  it('should dehydrate promises for pending queries', async () => {
    const successKey = createKey()
    const pendingKey = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: { dehydrate: { shouldDehydrateQuery: () => true } },
    })
    void queryClient
      .query({
        queryKey: successKey,
        queryFn: () => sleep(0).then(() => 'success'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)

    const promise = queryClient
      .query({
        queryKey: pendingKey,
        queryFn: () => sleep(10).then(() => 'pending'),
      })
      .catch(noop)
    const dehydrated = dehydrate(queryClient)

    expect(dehydrated.queries[0]?.promise).toBeUndefined()
    expect(dehydrated.queries[1]?.promise).toBeInstanceOf(Promise)
    await vi.advanceTimersByTimeAsync(10)
    await promise
    queryClient.clear()
  })

  it('should hydrate promises even without observers', async () => {
    const successKey = createKey()
    const pendingKey = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: { dehydrate: { shouldDehydrateQuery: () => true } },
    })
    void queryClient
      .query({
        queryKey: successKey,
        queryFn: () => sleep(0).then(() => 'success'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)

    void queryClient
      .query({
        queryKey: pendingKey,
        queryFn: () => sleep(20).then(() => 'pending'),
      })
      .catch(noop)
    const dehydrated = dehydrate(queryClient)
    // no stringify/parse here because promises can't be serialized to json
    // but nextJs still can do it

    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({
      queryCache: hydrationCache,
    })

    hydrate(hydrationClient, dehydrated)
    expect(hydrationCache.find({ queryKey: successKey })?.state.data).toBe(
      'success',
    )

    expect(hydrationCache.find({ queryKey: pendingKey })?.state).toMatchObject({
      data: undefined,
      dataUpdateCount: 0,
      dataUpdatedAt: 0,
      error: null,
      errorUpdateCount: 0,
      errorUpdatedAt: 0,
      fetchFailureCount: 0,
      fetchFailureReason: null,
      fetchMeta: null,
      fetchStatus: 'fetching',
      isInvalidated: false,
      status: 'pending',
    })
    await vi.advanceTimersByTimeAsync(20)
    expect(hydrationCache.find({ queryKey: pendingKey })?.state).toMatchObject({
      data: 'pending',
      dataUpdateCount: 1,
      dataUpdatedAt: expect.any(Number),
      error: null,
      errorUpdateCount: 0,
      errorUpdatedAt: 0,
      fetchFailureCount: 0,
      fetchFailureReason: null,
      fetchMeta: null,
      fetchStatus: 'idle',
      isInvalidated: false,
      status: 'success',
    })
  })

  it('should transform promise result', async () => {
    const key = createKey()
    const queryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
          serializeData: (data) => data.toISOString(),
        },
      },
    })

    const promise = queryClient
      .query({
        queryKey: key,
        queryFn: () =>
          sleep(20).then(() => new Date('2024-01-01T00:00:00.000Z')),
      })
      .catch(noop)
    const dehydrated = dehydrate(queryClient)
    expect(dehydrated.queries[0]?.promise).toBeInstanceOf(Promise)

    const hydrationClient = new QueryClient({
      defaultOptions: {
        hydrate: {
          deserializeData: (data) => new Date(data),
        },
      },
    })

    hydrate(hydrationClient, dehydrated)
    await vi.advanceTimersByTimeAsync(20)
    await promise
    expect(hydrationClient.getQueryData(key)).toBeInstanceOf(Date)

    queryClient.clear()
  })

  it('should transform query data if promise is already resolved', async () => {
    const key = createKey()
    const queryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
          serializeData: (data) => data.toISOString(),
        },
      },
    })

    const promise = queryClient
      .query({
        queryKey: key,
        queryFn: () =>
          sleep(0).then(() => new Date('2024-01-01T00:00:00.000Z')),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(20)
    const dehydrated = dehydrate(queryClient)

    const hydrationClient = new QueryClient({
      defaultOptions: {
        hydrate: {
          deserializeData: (data) => new Date(data),
        },
      },
    })

    hydrate(hydrationClient, dehydrated)
    await promise
    expect(hydrationClient.getQueryData(key)).toBeInstanceOf(Date)

    queryClient.clear()
  })

  it('should overwrite query in cache if hydrated query is newer (with transformation)', async () => {
    const key = createKey()
    const hydrationClient = new QueryClient({
      defaultOptions: {
        hydrate: {
          deserializeData: (data) => new Date(data),
        },
      },
    })
    const hydrationPromise = hydrationClient
      .query({
        queryKey: key,
        queryFn: () =>
          sleep(5).then(() => new Date('2024-01-01T00:00:00.000Z')),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(5)
    await hydrationPromise

    // ---

    const queryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
          serializeData: (data) => data.toISOString(),
        },
      },
    })
    const queryPromise = queryClient
      .query({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => new Date('2024-01-02T00:00:00.000Z')),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await queryPromise
    const dehydrated = dehydrate(queryClient)

    // ---

    hydrate(hydrationClient, dehydrated)
    expect(hydrationClient.getQueryData(key)).toStrictEqual(
      new Date('2024-01-02T00:00:00.000Z'),
    )

    queryClient.clear()
    hydrationClient.clear()
  })

  it('should overwrite query in cache if hydrated query is newer (with promise)', async () => {
    const key = createKey()
    // --- server ---

    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
        },
      },
    })

    const promise = serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'server data'),
      })
      .catch(noop)

    const dehydrated = dehydrate(serverQueryClient)

    // --- client ---

    const clientQueryClient = new QueryClient()

    clientQueryClient.setQueryData(key, 'old data', { updatedAt: 10 })

    hydrate(clientQueryClient, dehydrated)
    await vi.advanceTimersByTimeAsync(10)
    await promise
    expect(clientQueryClient.getQueryData(key)).toBe('server data')

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should not overwrite query in cache if existing query is newer (with promise)', async () => {
    const key = createKey()
    // --- server ---

    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
        },
      },
    })

    const promise = serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'server data'),
      })
      .catch(noop)

    const dehydrated = dehydrate(serverQueryClient)

    await vi.advanceTimersByTimeAsync(10)
    await promise

    // Pretend the output of this server part is cached for a long time

    // --- client ---

    await vi.advanceTimersByTimeAsync(10000) // Arbitrary time in the future

    const clientQueryClient = new QueryClient()

    clientQueryClient.setQueryData(key, 'newer data', {
      updatedAt: Date.now(),
    })

    hydrate(clientQueryClient, dehydrated)

    // If the query was hydrated in error, it would still take some time for it
    // to end up in the cache, so for the test to fail properly on regressions,
    // wait for the fetchStatus to be idle
    await vi.advanceTimersByTimeAsync(0)
    expect(clientQueryClient.getQueryState(key)?.fetchStatus).toBe('idle')
    expect(clientQueryClient.getQueryData(key)).toBe('newer data')

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should overwrite data when a new promise is streamed in', async () => {
    const key = createKey()
    const serializeDataMock = vi.fn<(data: unknown) => unknown>((data) => data)
    const deserializeDataMock = vi.fn<(data: unknown) => unknown>(
      (data) => data,
    )

    const countRef = { current: 0 }
    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
          serializeData: serializeDataMock,
        },
      },
    })

    const query = {
      queryKey: key,
      queryFn: () => sleep(10).then(() => countRef.current),
    }

    const promise = serverQueryClient.query(query).catch(noop)

    let dehydrated = dehydrate(serverQueryClient)

    // --- client ---

    const clientQueryClient = new QueryClient({
      defaultOptions: {
        hydrate: {
          deserializeData: deserializeDataMock,
        },
      },
    })

    hydrate(clientQueryClient, dehydrated)
    await vi.advanceTimersByTimeAsync(10)
    await promise
    expect(clientQueryClient.getQueryData(query.queryKey)).toBe(0)

    expect(serializeDataMock).toHaveBeenCalledTimes(1)
    expect(serializeDataMock).toHaveBeenCalledWith(0)

    expect(deserializeDataMock).toHaveBeenCalledTimes(1)
    expect(deserializeDataMock).toHaveBeenCalledWith(0)

    // --- server ---
    countRef.current++
    await vi.advanceTimersByTimeAsync(1)
    serverQueryClient.clear()
    const promise2 = serverQueryClient.query(query).catch(noop)

    dehydrated = dehydrate(serverQueryClient)

    // --- client ---

    hydrate(clientQueryClient, dehydrated)
    await vi.advanceTimersByTimeAsync(10)
    await promise2
    expect(clientQueryClient.getQueryData(query.queryKey)).toBe(1)

    expect(serializeDataMock).toHaveBeenCalledTimes(2)
    expect(serializeDataMock).toHaveBeenCalledWith(1)

    expect(deserializeDataMock).toHaveBeenCalledTimes(2)
    expect(deserializeDataMock).toHaveBeenCalledWith(1)

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should use a streamed promise for an existing pending query that is not fetching', async () => {
    const key = createKey()
    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'server data'),
      })
      .catch(noop)
    const dehydrated = dehydrate(serverQueryClient)

    // --- client ---
    const clientQueryClient = new QueryClient()
    // e.g. created by a disabled observer
    const query = clientQueryClient
      .getQueryCache()
      .build(clientQueryClient, { queryKey: key })
    expect(query.state).toMatchObject({
      status: 'pending',
      fetchStatus: 'idle',
    })

    hydrate(clientQueryClient, dehydrated)
    expect(query.state.fetchStatus).toBe('fetching')

    await vi.advanceTimersByTimeAsync(10)
    expect(query.state).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'server data',
    })

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should keep an existing query paused when hydrating an already resolved promise', () => {
    const key = createKey()
    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'server data'),
      })
      .catch(noop)
    const dehydrated = dehydrate(serverQueryClient)
    // Simulate a synchronous thenable
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('server data')
      return Promise.resolve('server data')
    }

    // --- client ---
    const onlineMock = mockOnlineManagerIsOnline(false)
    const clientQueryClient = new QueryClient()
    void clientQueryClient
      .query({ queryKey: key, queryFn: () => 'client data' })
      .catch(noop)
    expect(clientQueryClient.getQueryState(key)?.fetchStatus).toBe('paused')

    hydrate(clientQueryClient, dehydrated)
    expect(clientQueryClient.getQueryState(key)).toMatchObject({
      status: 'success',
      fetchStatus: 'paused',
      data: 'server data',
    })

    onlineMock.mockRestore()
    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should not redact errors when shouldRedactErrors returns false', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
          shouldRedactErrors: () => false,
        },
      },
    })

    const testError = new Error('original error')

    const promise = queryClient
      .query({
        queryKey: key,
        queryFn: () => Promise.reject(testError),
        retry: false,
      })
      .catch(noop)

    const dehydrated = dehydrate(queryClient)

    expect(dehydrated.queries[0]?.promise).toBeInstanceOf(Promise)
    await expect(dehydrated.queries[0]?.promise).rejects.toBe(testError)
    await promise
  })

  it('should redact errors by default when shouldRedactErrors is not set', async () => {
    const key = createKey()
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
        },
      },
    })

    const promise = queryClient
      .query({
        queryKey: key,
        queryFn: () => Promise.reject(new Error('test error')),
        retry: false,
      })
      .catch(noop)

    const dehydrated = dehydrate(queryClient)

    expect(dehydrated.queries[0]?.promise).toBeInstanceOf(Promise)

    await expect(dehydrated.queries[0]?.promise).rejects.toThrow('redacted')
    await promise
  })

  it('should redact fetchFailureReason of a successful query when a refetch is retrying', async () => {
    const key = createKey()
    const testError = new Error('original error')
    const queryClient = new QueryClient()
    queryClient.setQueryData(key, 'data', { updatedAt: 1 })
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(testError)
      .mockResolvedValue('new data')

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 1,
      retryDelay: 10,
    })
    await vi.advanceTimersByTimeAsync(0)

    const state = dehydrate(queryClient).queries[0]?.state

    expect(state).toMatchObject({
      status: 'success',
      data: 'data',
      fetchFailureCount: 1,
    })
    expect(state?.fetchFailureReason).toStrictEqual(new Error('redacted'))
    // The live query keeps the original error
    expect(queryClient.getQueryState(key)?.fetchFailureReason).toBe(testError)

    await vi.advanceTimersByTimeAsync(10)
    await promise
    queryClient.clear()
  })

  it('should redact fetchFailureReason of a pending query that is retrying', async () => {
    const key = createKey()
    const queryClient = new QueryClient()
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('original error'))
      .mockResolvedValue('data')

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 1,
      retryDelay: 10,
    })
    await vi.advanceTimersByTimeAsync(0)

    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateQuery: () => true,
    }).queries[0]

    expect(dehydrated?.state).toMatchObject({
      status: 'pending',
      fetchFailureCount: 1,
    })
    expect(dehydrated?.state.fetchFailureReason).toStrictEqual(
      new Error('redacted'),
    )

    await vi.advanceTimersByTimeAsync(10)
    await expect(dehydrated?.promise).resolves.toBe('data')
    await promise
    queryClient.clear()
  })

  it('should keep the original fetchFailureReason when shouldRedactErrors returns false', async () => {
    const key = createKey()
    const testError = new Error('original error')
    const shouldRedactErrors = vi.fn<() => boolean>(() => false)
    const queryClient = new QueryClient()
    queryClient.setQueryData(key, 'data', { updatedAt: 1 })
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(testError)
      .mockResolvedValue('new data')

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 1,
      retryDelay: 10,
    })
    await vi.advanceTimersByTimeAsync(0)

    const dehydrated = dehydrate(queryClient, { shouldRedactErrors })

    expect(dehydrated.queries[0]?.state.fetchFailureReason).toBe(testError)
    expect(shouldRedactErrors).toHaveBeenCalledExactlyOnceWith(testError)

    await vi.advanceTimersByTimeAsync(10)
    await promise
    queryClient.clear()
  })

  it('should keep the original errors of an included query in error status', async () => {
    const key = createKey()
    const testError = new Error('original error')
    const queryClient = new QueryClient()
    await queryClient
      .query({
        queryKey: key,
        queryFn: () => Promise.reject(testError),
        retry: false,
      })
      .catch(noop)

    const dehydrated = dehydrate(queryClient, {
      shouldDehydrateQuery: () => true,
      shouldRedactErrors: () => true,
    })

    expect(dehydrated.queries[0]?.state).toMatchObject({ status: 'error' })
    expect(dehydrated.queries[0]?.state.error).toBe(testError)
    expect(dehydrated.queries[0]?.state.fetchFailureReason).toBe(testError)

    queryClient.clear()
  })

  it('should log error in development environment when redacting errors', async () => {
    const key = createKey()
    const originalNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'development'

    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
          shouldRedactErrors: () => true,
        },
      },
    })

    const testError = new Error('test error')

    const promise = queryClient
      .query({
        queryKey: key,
        queryFn: () => Promise.reject(testError),
        retry: false,
      })
      .catch(noop)

    const dehydrated = dehydrate(queryClient)

    await expect(dehydrated.queries[0]?.promise).rejects.toThrow('redacted')
    expect(consoleErrorMock).toHaveBeenCalledWith(
      expect.stringContaining('test error'),
    )
    await promise

    process.env.NODE_ENV = originalNodeEnv
  })

  // When React hydrates promises across RSC/client boundaries, it passes
  // them as special ReactPromise types. There are situations where the
  // promise might have time to resolve before we end up hydrating it, in
  // which case React will have made it a special synchronous thenable where
  // .then() resolves immediately.
  // In these cases it's important we hydrate the data synchronously, or else
  // the data in the cache wont match the content that was rendered on the server.
  // What can end up happening otherwise is that the content is visible from the
  // server, but the client renders a Suspense fallback, only to immediately show
  // the data again.
  it('should rehydrate synchronous thenable immediately', async () => {
    const key = createKey()
    // --- server ---

    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
        },
      },
    })
    const originalPromise = serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => null,
      })
      .catch(noop)

    const dehydrated = dehydrate(serverQueryClient)

    // --- server end ---

    // Simulate a synchronous thenable
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('server data')
    }

    // --- client ---

    const clientQueryClient = new QueryClient()
    hydrate(clientQueryClient, dehydrated)

    // If data is already resolved, it should end up in the cache immediately
    expect(clientQueryClient.getQueryData(key)).toBe('server data')

    // Need to await the original promise or else it will get a cancellation
    // error and test will fail
    await originalPromise
  })

  it('should preserve queryType for infinite queries during hydration', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })

    const prefetchPromise = queryClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            items: [`page-${pageParam}`],
            nextCursor: pageParam + 1,
          })),
        initialPageParam: 0,
        getNextPageParam: (lastPage: {
          items: Array<string>
          nextCursor: number
        }) => lastPage.nextCursor,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await prefetchPromise

    const dehydrated = dehydrate(queryClient)

    const infiniteQueryState = dehydrated.queries.find(
      (q) => q.queryKey[0] === key[0],
    )
    expect(infiniteQueryState?.queryType).toBe('infinite')

    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, dehydrated)

    const hydratedQuery = hydrationCache.find({ queryKey: key })
    expect(hydratedQuery?.state.data).toStrictEqual({
      pages: [{ items: ['page-0'], nextCursor: 1 }],
      pageParams: [0],
    })
  })

  it('should fetch pages after hydrating an infinite query', async () => {
    const key = createKey()
    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })

    const prefetchPromise = queryClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            data: `page-${pageParam}`,
            next: pageParam + 1,
          })),
        initialPageParam: 0,
        getNextPageParam: (lastPage: { data: string; next: number }) =>
          lastPage.next,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await prefetchPromise

    const dehydrated = dehydrate(queryClient)

    const hydrationCache = new QueryCache()
    const hydrationClient = new QueryClient({ queryCache: hydrationCache })
    hydrate(hydrationClient, dehydrated)

    const resultPromise = hydrationClient.infiniteQuery({
      queryKey: key,
      queryFn: ({ pageParam }) =>
        sleep(10).then(() => ({
          data: `page-${pageParam}`,
          next: pageParam + 1,
        })),
      initialPageParam: 0,
      getNextPageParam: (lastPage: { data: string; next: number }) =>
        lastPage.next,
    })
    await vi.advanceTimersByTimeAsync(10)
    const result = await resultPromise

    expect(result.pages).toHaveLength(1)
    expect(result.pageParams).toHaveLength(1)
  })

  it('should restore infinite query type through dehydrate and hydrate cycle', async () => {
    const key = createKey()
    const serverClient = new QueryClient({ queryCache: new QueryCache() })

    const prefetchPromise = serverClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            items: [`item-${pageParam}`],
            next: pageParam + 1,
          })),
        initialPageParam: 0,
        getNextPageParam: (lastPage: { items: Array<string>; next: number }) =>
          lastPage.next,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await prefetchPromise

    const dehydrated = dehydrate(serverClient)

    const dehydratedQuery = dehydrated.queries.find(
      (q) => q.queryKey[0] === key[0],
    )
    expect(dehydratedQuery?.queryType).toBe('infinite')

    const clientCache = new QueryCache()
    const clientClient = new QueryClient({ queryCache: clientCache })
    hydrate(clientClient, dehydrated)

    const hydratedQuery = clientCache.find({
      queryKey: key,
    })
    expect(hydratedQuery?.queryType).toBe('infinite')
  })

  it('should preserve pages structure when refetching infinite query after hydration', async () => {
    const key = createKey()
    const serverClient = new QueryClient({ queryCache: new QueryCache() })

    const prefetchPromise = serverClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            items: [`page-${pageParam}`],
            next: pageParam + 1,
          })),
        initialPageParam: 0,
        getNextPageParam: (lastPage: { items: Array<string>; next: number }) =>
          lastPage.next,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await prefetchPromise

    const dehydrated = dehydrate(serverClient)

    const clientCache = new QueryCache()
    const clientClient = new QueryClient({ queryCache: clientCache })
    hydrate(clientClient, dehydrated)

    const beforeRefetch = clientClient.getQueryData<{
      pages: Array<{ items: Array<string>; next: number }>
      pageParams: Array<unknown>
    }>(key)
    expect(beforeRefetch?.pages).toHaveLength(1)
    expect(beforeRefetch?.pageParams).toHaveLength(1)

    const resultPromise = clientClient.infiniteQuery({
      queryKey: key,
      queryFn: ({ pageParam }) =>
        sleep(10).then(() => ({
          items: [`page-${pageParam}`],
          next: pageParam + 1,
        })),
      initialPageParam: 0,
      getNextPageParam: (lastPage: { items: Array<string>; next: number }) =>
        lastPage.next,
    })
    await vi.advanceTimersByTimeAsync(10)
    const result = await resultPromise

    expect(result).toStrictEqual({
      pages: [{ items: ['page-0'], next: 1 }],
      pageParams: [0],
    })
  })

  it('should retain infinite query type after subsequent setOptions calls', async () => {
    const key = createKey()
    const serverClient = new QueryClient({ queryCache: new QueryCache() })

    const prefetchPromise = serverClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            data: `p${pageParam}`,
            next: pageParam + 1,
          })),
        initialPageParam: 0,
        getNextPageParam: (lastPage: { data: string; next: number }) =>
          lastPage.next,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    await prefetchPromise

    const dehydrated = dehydrate(serverClient)

    const clientCache = new QueryCache()
    const clientClient = new QueryClient({ queryCache: clientCache })
    hydrate(clientClient, dehydrated)

    const query = clientCache.find({ queryKey: key })!
    expect(query.queryType).toBe('infinite')

    query.setOptions({ queryKey: key })
    expect(query.queryType).toBe('infinite')
  })

  it('should restore all pages when refetching multi-page infinite query after hydration', async () => {
    const key = createKey()
    const serverClient = new QueryClient({ queryCache: new QueryCache() })

    const prefetchPromise = serverClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            items: [`item-${pageParam}`],
            next: pageParam + 1,
          })),
        initialPageParam: 0,
        pages: 2,
        getNextPageParam: (lastPage: { items: Array<string>; next: number }) =>
          lastPage.next,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(20)
    await prefetchPromise

    const dehydrated = dehydrate(serverClient)

    const clientCache = new QueryCache()
    const clientClient = new QueryClient({ queryCache: clientCache })
    hydrate(clientClient, dehydrated)

    const beforeRefetch = clientClient.getQueryData<{
      pages: Array<unknown>
      pageParams: Array<unknown>
    }>(key)
    expect(beforeRefetch?.pages).toHaveLength(2)

    const resultPromise = clientClient
      .infiniteQuery({
        queryKey: key,
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => ({
            items: [`item-${pageParam}`],
            next: pageParam + 1,
          })),
        initialPageParam: 0,
        pages: 2,
        getNextPageParam: (lastPage: { items: Array<string>; next: number }) =>
          lastPage.next,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(20)
    const result = await resultPromise

    expect(result).toStrictEqual({
      pages: [
        { items: ['item-0'], next: 1 },
        { items: ['item-1'], next: 2 },
      ],
      pageParams: [0, 1],
    })
  })

  // Companion to the test above: when the query already exists in the cache
  // (e.g. after an initial render or a first hydration pass), the same
  // synchronous thenable resolution must also produce status: 'success'.
  // Previously the if (query) branch would spread status: 'pending' from the
  // server state without correcting it for the resolved data.
  it('should set status to success when rehydrating an existing pending query with a synchronously resolved promise', () => {
    const key = createKey()
    // --- server ---

    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })

    let resolvePrefetch: undefined | ((value?: unknown) => void)
    const prefetchPromise = new Promise((res) => {
      resolvePrefetch = res
    })
    // Keep the query pending so it dehydrates with status: 'pending' and a promise
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => prefetchPromise,
      })
      .catch(noop)

    const dehydrated = dehydrate(serverQueryClient)
    expect(dehydrated.queries[0]?.state.status).toBe('pending')

    // Simulate a synchronous thenable – models a React streaming promise that
    // resolved before the second hydrate() call.
    resolvePrefetch?.('server data')
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('server data')
      // @ts-expect-error
      return dehydrated.queries[0].promise
    }

    // --- client ---
    // Query already exists in the cache in a pending state, as it would after
    // a first hydration pass or an initial render.
    const clientQueryClient = new QueryClient()
    void clientQueryClient
      .query({
        queryKey: key,
        queryFn: () => {
          throw new Error('QueryFn on client should not be called')
        },
      })
      .catch(noop)

    const query = clientQueryClient.getQueryCache().find({ queryKey: key })!
    expect(query.state.status).toBe('pending')

    hydrate(clientQueryClient, dehydrated)
    expect(clientQueryClient.getQueryData(key)).toBe('server data')
    expect(query.state.status).toBe('success')

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should not set status to success when a synchronously resolved promise has no data', () => {
    const key = createKey()
    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'server data'),
      })
      .catch(noop)
    const dehydrated = dehydrate(serverQueryClient)

    // Simulate a synchronous thenable that resolved to undefined
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.(undefined)
      return Promise.resolve()
    }

    // --- client ---
    const clientQueryClient = new QueryClient()
    hydrate(clientQueryClient, dehydrated)

    expect(clientQueryClient.getQueryState(key)?.status).toBe('pending')

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should fail with the error of a streamed promise when there is no query function to retry with', async () => {
    const key = createKey()
    const error = new Error('server error')
    const serverClient = new QueryClient()
    void serverClient
      .query({
        queryKey: key,
        queryFn: () => sleep(5).then(() => Promise.reject(error)),
      })
      .catch(noop)
    const dehydrated = dehydrate(serverClient, {
      shouldDehydrateQuery: () => true,
      shouldRedactErrors: () => false,
    })
    const hydrationClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 20 } },
    })

    hydrate(hydrationClient, dehydrated)
    await vi.advanceTimersByTimeAsync(30)

    expect(hydrationClient.getQueryState(key)).toMatchObject({
      error,
      fetchFailureCount: 2,
      fetchStatus: 'idle',
      status: 'error',
    })
    hydrationClient.clear()
    serverClient.clear()
  })

  it('should not return the data of a streamed promise again when the query is fetched later', async () => {
    const key = createKey()
    const serverClient = new QueryClient()
    void serverClient.query({
      queryKey: key,
      queryFn: () => sleep(5).then(() => 'server data'),
    })
    const dehydrated = dehydrate(serverClient, {
      shouldDehydrateQuery: () => true,
    })
    const hydrationClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    hydrate(hydrationClient, dehydrated)
    await vi.advanceTimersByTimeAsync(5)
    expect(hydrationClient.getQueryData(key)).toBe('server data')

    await expect(
      hydrationClient.getQueryCache().find({ queryKey: key })?.fetch(),
    ).rejects.toThrow('Missing queryFn')
    hydrationClient.clear()
    serverClient.clear()
  })

  it('should retry a hydrated infinite query with the options of an observer that mounts later', async () => {
    const key = createKey()
    const serverClient = new QueryClient({
      defaultOptions: { dehydrate: { shouldDehydrateQuery: () => true } },
    })
    void serverClient
      .infiniteQuery({
        queryKey: key,
        queryFn: () =>
          sleep(5).then(() => Promise.reject(new Error('server error'))),
        initialPageParam: 0,
        getNextPageParam: () => undefined,
      })
      .catch(noop)
    const dehydrated = dehydrate(serverClient, {
      shouldRedactErrors: () => false,
    })

    const hydrationClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 20 } },
    })
    hydrationClient.mount()
    hydrate(hydrationClient, dehydrated)
    await vi.advanceTimersByTimeAsync(10)

    // Mounts while the hydrated query, which has no options yet, waits for its retry
    const queryFn = vi
      .fn<QueryFunction<string, QueryKey, number>>()
      .mockImplementation(({ pageParam }) =>
        Promise.resolve(`page-${pageParam}`),
      )
    const observer = new InfiniteQueryObserver(hydrationClient, {
      queryKey: key,
      queryFn,
      initialPageParam: 0,
      getNextPageParam: () => undefined,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(20)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(observer.getCurrentResult().data).toStrictEqual({
      pages: ['page-0'],
      pageParams: [0],
    })

    unsubscribe()
    hydrationClient.clear()
    serverClient.clear()
  })

  it('should not transition to a fetching/pending state when hydrating an already resolved promise into a new query', async () => {
    const key = createKey()
    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })

    let resolvePrefetch: undefined | ((value?: unknown) => void)
    const prefetchPromise = new Promise((res) => {
      resolvePrefetch = res
    })
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => prefetchPromise,
      })
      .catch(noop)
    const dehydrated = dehydrate(serverQueryClient)

    // Simulate a synchronous thenable – the promise was already resolved
    // before we hydrate on the client
    resolvePrefetch?.('server data')
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('server data')
      // @ts-expect-error
      return dehydrated.queries[0].promise
    }

    // --- client ---
    const clientQueryClient = new QueryClient()

    const states: Array<{ status: string; fetchStatus: string }> = []
    const unsubscribe = clientQueryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated') {
        const { status, fetchStatus } = event.query.state
        states.push({ status, fetchStatus })
      }
    })

    hydrate(clientQueryClient, dehydrated)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()

    expect(states).not.toContainEqual(
      expect.objectContaining({ fetchStatus: 'fetching' }),
    )
    expect(states).not.toContainEqual(
      expect.objectContaining({ status: 'pending' }),
    )

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should not transition to a fetching/pending state when hydrating an already resolved promise into an existing query', async () => {
    const key = createKey()
    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })

    let resolvePrefetch: undefined | ((value?: unknown) => void)
    const prefetchPromise = new Promise((res) => {
      resolvePrefetch = res
    })
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () => prefetchPromise,
      })
      .catch(noop)
    const dehydrated = dehydrate(serverQueryClient)

    // Simulate a synchronous thenable – the promise was already resolved
    // before we hydrate on the client
    resolvePrefetch?.('server data')
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('server data')
      // @ts-expect-error
      return dehydrated.queries[0].promise
    }

    // --- client ---
    // Pre-populate with old data (updatedAt: 0 ensures dehydratedAt is newer)
    const clientQueryClient = new QueryClient()
    clientQueryClient.setQueryData(key, 'old data', { updatedAt: 0 })

    const states: Array<{ status: string; fetchStatus: string }> = []
    const unsubscribe = clientQueryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated') {
        const { status, fetchStatus } = event.query.state
        states.push({ status, fetchStatus })
      }
    })

    hydrate(clientQueryClient, dehydrated)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()

    expect(states).not.toContainEqual(
      expect.objectContaining({ fetchStatus: 'fetching' }),
    )
    expect(states).not.toContainEqual(
      expect.objectContaining({ status: 'pending' }),
    )

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should set dataUpdatedAt when hydrating a resolved streamed query into a new cache entry', () => {
    const key = createKey()

    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })

    let resolvePrefetch: undefined | ((value?: unknown) => void)
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () =>
          new Promise((res) => {
            resolvePrefetch = res
          }),
      })
      .catch(noop)

    const dehydrated = dehydrate(serverQueryClient)
    expect(dehydrated.queries[0]?.state.status).toBe('pending')

    // Resolve before hydration — models a React streaming promise that
    // resolved between the dehydrate and hydrate calls
    resolvePrefetch?.('streamed data')
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('streamed data')
      // @ts-expect-error
      return dehydrated.queries[0].promise
    }

    // --- client ---
    const clientQueryClient = new QueryClient()
    hydrate(clientQueryClient, dehydrated)

    const query = clientQueryClient.getQueryCache().find({ queryKey: key })!
    expect(query.state.status).toBe('success')
    expect(query.state.data).toBe('streamed data')
    expect(query.state.dataUpdatedAt).toBeGreaterThan(0)

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should set dataUpdatedAt when hydrating a resolved streamed query into an existing cache entry', () => {
    const key = createKey()

    // --- server ---
    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })

    let resolvePrefetch: undefined | ((value?: unknown) => void)
    void serverQueryClient
      .query({
        queryKey: key,
        queryFn: () =>
          new Promise((res) => {
            resolvePrefetch = res
          }),
      })
      .catch(noop)

    const dehydrated = dehydrate(serverQueryClient)

    resolvePrefetch?.('streamed data')
    // @ts-expect-error
    dehydrated.queries[0].promise.then = (cb) => {
      cb?.('streamed data')
      // @ts-expect-error
      return dehydrated.queries[0].promise
    }

    // --- client ---
    // Pre-existing stale entry — updatedAt: 0 ensures dehydratedAt wins
    const clientQueryClient = new QueryClient()
    clientQueryClient.setQueryData(key, 'old data', { updatedAt: 0 })

    const query = clientQueryClient.getQueryCache().find({ queryKey: key })!
    expect(query.state.dataUpdatedAt).toBe(0)

    hydrate(clientQueryClient, dehydrated)
    expect(query.state.status).toBe('success')
    expect(query.state.data).toBe('streamed data')
    expect(query.state.dataUpdatedAt).toBeGreaterThan(0)

    clientQueryClient.clear()
    serverQueryClient.clear()
  })

  it('should call the filters of dehydrate with nothing but the query or mutation', () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(createKey(), 'data')
    executeMutation(
      queryClient,
      { mutationFn: () => Promise.resolve('data') },
      undefined,
    )
    const filter = vi.fn<(...args: Array<unknown>) => boolean>(() => false)

    dehydrate(queryClient, {
      shouldDehydrateQuery: filter,
      shouldDehydrateMutation: filter,
    })

    expect(filter.mock.calls).toStrictEqual([
      [queryClient.getMutationCache().getAll()[0]],
      [queryClient.getQueryCache().getAll()[0]],
    ])
    queryClient.clear()
  })

  it('should keep the configured retries of an unused query when a promise is hydrated', async () => {
    const key = createKey()
    const serverClient = new QueryClient()
    serverClient
      .query({ queryKey: key, queryFn: () => sleep(10).then(() => 'server') })
      .catch(noop)
    const dehydrated = dehydrate(serverClient, {
      shouldDehydrateQuery: () => true,
    })
    const queryClient = new QueryClient()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => Promise.reject(new Error('client'))),
    )
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      retry: 2,
      retryDelay: 10,
    })
    observer.subscribe(noop)()

    hydrate(queryClient, dehydrated)
    await vi.advanceTimersByTimeAsync(1000)

    expect(queryFn).toHaveBeenCalledTimes(3)
    queryClient.clear()
    serverClient.clear()
  })
})
