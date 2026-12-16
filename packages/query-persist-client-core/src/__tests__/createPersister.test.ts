import {
  Query,
  QueryClient,
  QueryObserver,
  hashKey,
} from '@tanstack/query-core'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  PERSISTER_KEY_PREFIX,
  experimental_createQueryPersister,
} from '../createPersister'
import type {
  QueryFunction,
  QueryFunctionContext,
  QueryKey,
  QueryState,
} from '@tanstack/query-core'
import type {
  MaybePromise,
  PersistedQuery,
  StoragePersisterOptions,
} from '../createPersister'

function getFreshStorage() {
  const storage = new Map()
  return {
    getItem: (key: string) => Promise.resolve(storage.get(key)),
    setItem: (key: string, value: unknown) => {
      storage.set(key, value)
      return Promise.resolve()
    },
    removeItem: (key: string) => {
      storage.delete(key)
      return Promise.resolve()
    },
    entries: () => {
      return Promise.resolve(Array.from(storage.entries()))
    },
  }
}

function setupPersister(
  queryKey: QueryKey,
  persisterOptions: StoragePersisterOptions,
) {
  const client = new QueryClient()
  const context = {
    meta: { foo: 'bar' },
    client,
    queryKey,
    // @ts-expect-error
    signal: undefined as AbortSignal,
  } satisfies QueryFunctionContext
  const queryHash = hashKey(queryKey)
  const storageKey = `${PERSISTER_KEY_PREFIX}-${queryHash}`

  const queryFn = vi.fn<QueryFunction>()

  const persister = experimental_createQueryPersister(persisterOptions)

  const query = new Query({
    client,
    queryHash,
    queryKey,
  })

  return {
    client,
    context,
    persister,
    query,
    queryFn,
    queryHash,
    queryKey,
    storageKey,
  }
}

function createPersistedQuery(state: Partial<QueryState> = {}): PersistedQuery {
  const { query, queryKey, queryHash } = setupPersister(['foo'], {
    storage: undefined,
  })

  return {
    buster: '',
    queryKey,
    queryHash,
    state: {
      ...query.state,
      data: 'cached',
      dataUpdatedAt: Date.now(),
      ...state,
    },
  }
}

function getMalformedEntries() {
  const persistedQuery = createPersistedQuery()
  const values: Array<unknown> = [
    null,
    {},
    42,
    { ...persistedQuery, state: null },
    { ...persistedQuery, state: 42 },
    { ...persistedQuery, queryHash: undefined },
    { ...persistedQuery, queryKey: 'foo' },
    {
      ...persistedQuery,
      state: { ...persistedQuery.state, dataUpdatedAt: {} },
    },
  ]

  return values.map((value) => JSON.stringify(value))
}

describe('createPersister', () => {
  beforeAll(() => {
    vi.useFakeTimers()
  })

  afterAll(() => {
    vi.useRealTimers()
  })

  it('should fetch if storage is not provided', async () => {
    const { context, persister, query, queryFn } = setupPersister(['foo'], {
      storage: undefined,
    })

    await persister.persisterFn(queryFn, context, query)
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should fetch if there is no stored data', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn } = setupPersister(['foo'], {
      storage,
    })

    await persister.persisterFn(queryFn, context, query)
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should restore a stored zero value', async () => {
    const queryClient = new QueryClient()
    const queryKey = ['foo']
    queryClient.setQueryData(queryKey, 'cached')
    const query = queryClient.getQueryCache().find({ queryKey })!
    const deserialize = vi.fn<
      () => {
        buster: string
        queryHash: string
        queryKey: ReadonlyArray<unknown>
        state: QueryState<unknown, Error>
      }
    >(() => ({
      buster: '',
      queryHash: query.queryHash,
      queryKey: query.queryKey,
      state: query.state,
    }))
    const persister = experimental_createQueryPersister<number>({
      storage: {
        getItem: () => 0,
        setItem: vi.fn<(key: string, value: number) => MaybePromise<unknown>>(),
        removeItem: vi.fn<(key: string) => MaybePromise<void>>(),
      },
      deserialize,
    })

    await expect(persister.retrieveQuery(query.queryHash)).resolves.toBe(
      'cached',
    )
    expect(deserialize).toHaveBeenCalledExactlyOnceWith(0)
  })

  it('should fetch if query already has data', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn } = setupPersister(['foo'], {
      storage,
    })
    query.state.data = 'baz'

    await persister.persisterFn(queryFn, context, query)
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should fetch if deserialization fails', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
      },
    )

    await storage.setItem(storageKey, '{invalid[item')

    await persister.persisterFn(queryFn, context, query)
    await expect(storage.getItem(storageKey)).resolves.toBeUndefined()

    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should remove stored item if `dataUpdatedAt` is empty', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ dataUpdatedAt: undefined })),
    )

    await persister.persisterFn(queryFn, context, query)
    await expect(storage.getItem(storageKey)).resolves.toBeUndefined()

    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should remove stored item if its expired', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
        maxAge: 100,
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ dataUpdatedAt: Date.now() - 200 })),
    )

    await persister.persisterFn(queryFn, context, query)
    await expect(storage.getItem(storageKey)).resolves.toBeUndefined()

    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should remove stored item if its busted', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify({
        ...createPersistedQuery(),
        buster: 'bust',
      }),
    )

    await persister.persisterFn(queryFn, context, query)
    await expect(storage.getItem(storageKey)).resolves.toBeUndefined()

    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should restore item from the storage and set proper `updatedAt` values', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
      },
    )

    const dataUpdatedAt = Date.now()

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ dataUpdatedAt, data: '' })),
    )

    await persister.persisterFn(queryFn, context, query)
    query.state.data = 'data0'
    vi.spyOn(query, 'fetch').mockResolvedValue(undefined)

    expect(query.state.dataUpdatedAt).toBe(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(query.fetch).toHaveBeenCalledTimes(0)
    expect(query.state.dataUpdatedAt).toStrictEqual(dataUpdatedAt)
  })

  it('should restore item from the storage and refetch when `stale`', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ data: '' })),
    )

    await persister.persisterFn(queryFn, context, query)
    query.state.isInvalidated = true
    vi.spyOn(query, 'fetch').mockResolvedValue(undefined)

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(query.fetch).toHaveBeenCalledTimes(1)
  })

  it('should restore item from the storage and refetch when `refetchOnRestore` is set to `always`', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
        refetchOnRestore: 'always',
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify(
        createPersistedQuery({ dataUpdatedAt: Date.now() + 1000, data: '' }),
      ),
    )

    await persister.persisterFn(queryFn, context, query)
    query.state.isInvalidated = true
    vi.spyOn(query, 'fetch').mockResolvedValue(undefined)

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(query.fetch).toHaveBeenCalledTimes(1)
  })

  it('should restore item from the storage and NOT refetch when `refetchOnRestore` is set to false', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
        refetchOnRestore: false,
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ data: '' })),
    )

    await persister.persisterFn(queryFn, context, query)
    query.state.isInvalidated = true
    vi.spyOn(query, 'fetch').mockResolvedValue(undefined)

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(query.fetch).toHaveBeenCalledTimes(0)
  })

  it('should not cause an unhandled rejection when restore refetch fails', async () => {
    const storage = getFreshStorage()
    const { persister, storageKey } = setupPersister(['foo'], {
      storage,
    })

    await storage.setItem(
      storageKey,
      JSON.stringify(
        createPersistedQuery({
          data: 'old',
          dataUpdatedAt: Date.now() - 1000,
        }),
      ),
    )

    const unhandled: Array<unknown> = []
    const onUnhandled = (err: unknown) => {
      unhandled.push(err)
    }
    process.on('unhandledRejection', onUnhandled)

    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, persister: persister.persisterFn },
      },
    })
    const observer = new QueryObserver(client, {
      queryKey: ['foo'],
      queryFn: () => Promise.reject(new Error('fetch failed')),
    })
    const unsubscribe = observer.subscribe(() => {})

    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(observer.getCurrentResult().status).toBe('error')
      expect(unhandled).toStrictEqual([])
    } finally {
      unsubscribe()
      client.clear()
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('should not cause an unhandled rejection when persisting after fetch fails', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const consoleWarnMock = vi.spyOn(console, 'warn').mockReturnValue(undefined)
    const persistError = new Error('QuotaExceededError')
    const storage = {
      ...getFreshStorage(),
      setItem: () => Promise.reject(persistError),
    }
    const { context, persister, query, queryFn } = setupPersister(['foo'], {
      storage,
    })
    queryFn.mockResolvedValue('baz')

    const unhandled: Array<unknown> = []
    const onUnhandled = (err: unknown) => {
      unhandled.push(err)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      const result = await persister.persisterFn(queryFn, context, query)
      await vi.advanceTimersByTimeAsync(0)
      expect(result).toBe('baz')
      expect(unhandled).toStrictEqual([])
      expect(consoleErrorMock).toHaveBeenCalledExactlyOnceWith(persistError)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)
    } finally {
      process.off('unhandledRejection', onUnhandled)
      consoleErrorMock.mockRestore()
      consoleWarnMock.mockRestore()
    }
  })

  it('should not cause an unhandled rejection when serialize throws after fetch', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const consoleWarnMock = vi.spyOn(console, 'warn').mockReturnValue(undefined)
    const serializeError = new Error('DataCloneError')
    const storage = getFreshStorage()
    const { context, persister, query, queryFn } = setupPersister(['foo'], {
      storage,
      serialize: () => {
        throw serializeError
      },
    })
    queryFn.mockResolvedValue('baz')

    const unhandled: Array<unknown> = []
    const onUnhandled = (err: unknown) => {
      unhandled.push(err)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      const result = await persister.persisterFn(queryFn, context, query)
      await vi.advanceTimersByTimeAsync(0)
      expect(result).toBe('baz')
      expect(unhandled).toStrictEqual([])
      expect(consoleErrorMock).toHaveBeenCalledExactlyOnceWith(serializeError)
      expect(consoleWarnMock).toHaveBeenCalledTimes(1)
    } finally {
      process.off('unhandledRejection', onUnhandled)
      consoleErrorMock.mockRestore()
      consoleWarnMock.mockRestore()
    }
  })

  it('should fall back to queryFn when storage read and removeItem both reject', async () => {
    const storage = {
      ...getFreshStorage(),
      getItem: () => Promise.reject(new Error('read failed')),
      removeItem: () => Promise.reject(new Error('remove failed')),
    }
    const { context, persister, query, queryFn } = setupPersister(['foo'], {
      storage,
    })
    queryFn.mockResolvedValue('baz')

    const result = await persister.persisterFn(queryFn, context, query)
    expect(result).toBe('baz')
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should fall back to queryFn when stored item is invalid and removeItem rejects', async () => {
    const baseStorage = getFreshStorage()
    const storage = {
      ...baseStorage,
      removeItem: () => Promise.reject(new Error('remove failed')),
    }
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
      },
    )
    await baseStorage.setItem(storageKey, '{invalid')
    queryFn.mockResolvedValue('baz')

    const result = await persister.persisterFn(queryFn, context, query)
    expect(result).toBe('baz')
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)
  })

  it('should store item after successful fetch', async () => {
    const storage = getFreshStorage()
    const {
      context,
      persister,
      query,
      queryFn,
      queryHash,
      queryKey,
      storageKey,
    } = setupPersister(['foo'], {
      storage,
    })

    await persister.persisterFn(queryFn, context, query)
    query.setData('baz')
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)

    expect(JSON.parse(await storage.getItem(storageKey))).toMatchObject({
      buster: '',
      queryHash,
      queryKey,
      state: {
        data: 'baz',
      },
    })
  })

  it('should skip stored item if not matched by filters', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
        filters: {
          predicate: () => {
            return false
          },
        },
      },
    )

    const dataUpdatedAt = Date.now()

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ dataUpdatedAt })),
    )

    await persister.persisterFn(queryFn, context, query)
    vi.spyOn(query, 'fetch').mockResolvedValue(undefined)

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(query.fetch).toHaveBeenCalledTimes(0)
  })

  it('should restore item from the storage with async deserializer', async () => {
    const storage = getFreshStorage()
    const { context, persister, query, queryFn, storageKey } = setupPersister(
      ['foo'],
      {
        storage,
        deserialize: (cachedString: string) =>
          new Promise((resolve) => resolve(JSON.parse(cachedString))),
      },
    )

    await storage.setItem(
      storageKey,
      JSON.stringify(createPersistedQuery({ data: '' })),
    )

    await persister.persisterFn(queryFn, context, query)
    query.state.isInvalidated = true
    vi.spyOn(query, 'fetch').mockResolvedValue(undefined)

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(query.fetch).toHaveBeenCalledTimes(1)
  })

  it('should store item after successful fetch with async serializer', async () => {
    const storage = getFreshStorage()
    const {
      context,
      persister,
      query,
      queryFn,
      queryHash,
      queryKey,
      storageKey,
    } = setupPersister(['foo'], {
      storage,
      serialize: (persistedQuery) =>
        new Promise((resolve) => resolve(JSON.stringify(persistedQuery))),
    })

    await persister.persisterFn(queryFn, context, query)
    query.setData('baz')
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledExactlyOnceWith(context)

    expect(JSON.parse(await storage.getItem(storageKey))).toMatchObject({
      buster: '',
      queryHash,
      queryKey,
      state: {
        data: 'baz',
      },
    })
  })

  describe('persistQuery', () => {
    it('should properly persist basic query', async () => {
      const storage = getFreshStorage()
      const { persister, query, queryHash, queryKey, storageKey } =
        setupPersister(['foo'], {
          storage,
        })

      query.setData('baz')
      await persister.persistQuery(query)
      expect(JSON.parse(await storage.getItem(storageKey))).toMatchObject({
        buster: '',
        queryHash,
        queryKey,
        state: {
          dataUpdateCount: 1,
          data: 'baz',
          status: 'success',
        },
      })
    })

    it('should skip persistence if storage is not provided', async () => {
      const serializeMock =
        vi.fn<(persistedQuery: PersistedQuery) => MaybePromise<string>>()
      const { persister, query } = setupPersister(['foo'], {
        storage: null,
        serialize: serializeMock,
      })

      query.setData('baz')
      await persister.persistQuery(query)
      expect(serializeMock).toHaveBeenCalledTimes(0)
    })
  })

  describe('persistQueryByKey', () => {
    it('should skip persistence if storage is not provided', async () => {
      const serializeMock =
        vi.fn<(persistedQuery: PersistedQuery) => MaybePromise<string>>()
      const { persister, client, queryKey } = setupPersister(['foo'], {
        storage: null,
        serialize: serializeMock,
      })

      client.setQueryData(queryKey, 'baz')
      await persister.persistQueryByKey(queryKey, client)
      expect(serializeMock).toHaveBeenCalledTimes(0)
    })

    it('should skip persistence if query was not found', async () => {
      const serializeMock =
        vi.fn<(persistedQuery: PersistedQuery) => MaybePromise<string>>()
      const storage = getFreshStorage()
      const { client, persister, queryKey } = setupPersister(['foo'], {
        storage,
        serialize: serializeMock,
      })

      client.setQueryData(queryKey, 'baz')
      await persister.persistQueryByKey(['foo2'], client)
      expect(serializeMock).toHaveBeenCalledTimes(0)
    })

    it('should properly persist basic query', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryHash, queryKey, storageKey } =
        setupPersister(['foo'], {
          storage,
        })

      client.setQueryData(queryKey, 'baz')
      await persister.persistQueryByKey(queryKey, client)
      expect(JSON.parse(await storage.getItem(storageKey))).toMatchObject({
        buster: '',
        queryHash,
        queryKey,
        state: {
          dataUpdateCount: 1,
          data: 'baz',
          status: 'success',
        },
      })
    })

    it('should not resolve until an asynchronous write has finished', async () => {
      const storage = getFreshStorage()
      let releaseWrite!: () => void
      const writeGate = new Promise<void>((resolve) => {
        releaseWrite = resolve
      })
      const { persister, client, queryKey, storageKey } = setupPersister(
        ['foo'],
        {
          storage: {
            ...storage,
            setItem: async (key, value) => {
              await writeGate
              await storage.setItem(key, value)
            },
          },
        },
      )

      client.setQueryData(queryKey, 'baz')

      let settled = false
      const persisted = persister
        .persistQueryByKey(queryKey, client)
        .then(() => {
          settled = true
        })

      await vi.advanceTimersByTimeAsync(0)

      expect(settled).toBe(false)
      await expect(storage.getItem(storageKey)).resolves.toBeUndefined()

      releaseWrite()
      await persisted

      expect(settled).toBe(true)
      expect(JSON.parse(await storage.getItem(storageKey))).toMatchObject({
        state: { data: 'baz' },
      })
    })

    it('should reject when the write fails', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo'], {
        storage: {
          ...storage,
          setItem: () => Promise.reject(new Error('storage is full')),
        },
      })

      client.setQueryData(queryKey, 'baz')

      await expect(
        persister.persistQueryByKey(queryKey, client),
      ).rejects.toThrow('storage is full')
    })
  })

  describe('retrieveQuery', () => {
    it.each(getMalformedEntries())(
      'should remove malformed entry %s without restoring it',
      async (value) => {
        const storage = getFreshStorage()
        const { persister, queryHash, storageKey } = setupPersister(['foo'], {
          storage,
        })

        await storage.setItem(storageKey, value)

        const restoredData = await persister.retrieveQuery(queryHash)
        expect(restoredData).toBeUndefined()
        await expect(storage.getItem(storageKey)).resolves.toBeUndefined()
      },
    )

    it.each([NaN, Infinity, -Infinity])(
      'should remove an entry with dataUpdatedAt %s from a custom deserializer without scheduling restoration',
      async (value) => {
        const storage = getFreshStorage()
        const { persister, queryHash, storageKey } = setupPersister(['foo'], {
          storage,
          deserialize: () => createPersistedQuery({ dataUpdatedAt: value }),
        })
        const afterRestore = vi.fn<(persistedQuery: PersistedQuery) => void>()
        await storage.setItem(storageKey, 'stored')

        await expect(
          persister.retrieveQuery(queryHash, afterRestore),
        ).resolves.toBeUndefined()
        await expect(storage.getItem(storageKey)).resolves.toBeUndefined()
        await vi.advanceTimersByTimeAsync(0)
        expect(afterRestore).not.toHaveBeenCalled()
      },
    )

    it('should return the persisted data when called without a restore callback', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryHash, queryKey } = setupPersister(
        ['foo'],
        { storage },
      )

      client.setQueryData(queryKey, 'baz')
      await persister.persistQueryByKey(queryKey, client)

      const restoredData = await persister.retrieveQuery(queryHash)

      expect(restoredData).toBe('baz')
    })
  })

  describe('persisterGc', () => {
    it('should properly clean storage from busted entries', async () => {
      const storage = getFreshStorage()
      const { persister, client, query, queryKey } = setupPersister(['foo'], {
        storage,
      })
      query.setState({
        dataUpdatedAt: 1,
        data: 'f',
      })
      client.getQueryCache().add(query)

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.persisterGc()
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should remove entries that cannot be deserialized', async () => {
      const storage = getFreshStorage()
      const { persister } = setupPersister(['foo'], { storage })

      await storage.setItem(`${PERSISTER_KEY_PREFIX}-["foo"]`, 'not-json{')
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.persisterGc()
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should keep entries that are neither expired nor busted', async () => {
      const storage = getFreshStorage()
      const { persister, client, query, queryKey } = setupPersister(['foo'], {
        storage,
      })
      query.setState({
        dataUpdatedAt: Date.now(),
        data: 'foo',
      })
      client.getQueryCache().add(query)

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.persisterGc()
      await expect(storage.entries()).resolves.toHaveLength(1)
    })

    it.each(getMalformedEntries())(
      'should remove malformed entry %s and continue garbage collection',
      async (value) => {
        const storage = getFreshStorage()
        const { persister, client, queryKey, storageKey } = setupPersister(
          ['foo'],
          { storage },
        )
        const malformedKey = `${PERSISTER_KEY_PREFIX}-["malformed"]`
        const expiredKey = `${PERSISTER_KEY_PREFIX}-["expired"]`

        await storage.setItem(malformedKey, value)
        client.setQueryData(['expired'], 'expired', { updatedAt: 1 })
        await persister.persistQueryByKey(['expired'], client)
        client.setQueryData(queryKey, null)
        await persister.persistQueryByKey(queryKey, client)
        const persistedData = await storage.getItem(storageKey)

        await persister.persisterGc()
        await expect(storage.getItem(malformedKey)).resolves.toBeUndefined()
        await expect(storage.getItem(expiredKey)).resolves.toBeUndefined()
        await expect(storage.entries()).resolves.toStrictEqual([
          [storageKey, persistedData],
        ])
      },
    )
  })

  describe('restoreQueries', () => {
    it('should properly clean storage from busted entries', async () => {
      const storage = getFreshStorage()
      const { persister, client, query, queryKey } = setupPersister(['foo'], {
        storage,
      })
      query.setState({
        dataUpdatedAt: 1,
        data: 'f',
      })
      client.getQueryCache().add(query)

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.restoreQueries(client)
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should properly restore queries from cache without filters', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)
      client.clear()
      expect(client.getQueryCache().getAll()).toHaveLength(0)

      await persister.restoreQueries(client)
      expect(client.getQueryCache().getAll()).toHaveLength(1)

      expect(client.getQueryData(queryKey)).toBe('foo')
    })

    it('should properly restore queries from cache', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)
      client.clear()
      expect(client.getQueryCache().getAll()).toHaveLength(0)

      await persister.restoreQueries(client, { queryKey })
      expect(client.getQueryCache().getAll()).toHaveLength(1)

      expect(client.getQueryData(queryKey)).toBe('foo')
    })

    it('should not restore queries from cache if there is no match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)
      client.clear()
      expect(client.getQueryCache().getAll()).toHaveLength(0)

      await persister.restoreQueries(client, { queryKey: ['bar'] })
      expect(client.getQueryCache().getAll()).toHaveLength(0)
    })

    it('should properly restore queries from cache with partial match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)
      client.clear()
      expect(client.getQueryCache().getAll()).toHaveLength(0)

      await persister.restoreQueries(client, { queryKey: ['foo'] })
      expect(client.getQueryCache().getAll()).toHaveLength(1)

      expect(client.getQueryData(queryKey)).toBe('foo')
    })

    it('should not restore queries from cache with exact match if there is no match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)
      client.clear()
      expect(client.getQueryCache().getAll()).toHaveLength(0)

      await persister.restoreQueries(client, { queryKey: ['foo'], exact: true })
      expect(client.getQueryCache().getAll()).toHaveLength(0)
    })

    it('should restore queries from cache with exact match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)
      client.clear()
      expect(client.getQueryCache().getAll()).toHaveLength(0)

      await persister.restoreQueries(client, {
        queryKey: queryKey,
        exact: true,
      })
      expect(client.getQueryCache().getAll()).toHaveLength(1)
    })

    it('should remove entries that cannot be deserialized', async () => {
      const storage = getFreshStorage()
      const { persister, client } = setupPersister(['foo'], { storage })

      await storage.setItem(`${PERSISTER_KEY_PREFIX}-["foo"]`, 'not-json{')
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.restoreQueries(client)
      await expect(storage.entries()).resolves.toHaveLength(0)
      expect(client.getQueryCache().getAll()).toHaveLength(0)
    })

    it('should continue restoring valid entries when removeItem rejects on an invalid entry', async () => {
      const baseStorage = getFreshStorage()
      const storage = {
        ...baseStorage,
        removeItem: () => Promise.reject(new Error('remove failed')),
      }
      const { persister, client, queryKey } = setupPersister(['foo'], {
        storage,
      })

      await baseStorage.setItem(`${PERSISTER_KEY_PREFIX}-["bad"]`, 'not-json{')
      client.setQueryData(queryKey, 'ok')
      await persister.persistQueryByKey(queryKey, client)
      client.clear()

      await persister.restoreQueries(client)
      expect(client.getQueryData(queryKey)).toBe('ok')
    })

    it.each(getMalformedEntries())(
      'should remove malformed entry %s and restore the next query',
      async (value) => {
        const storage = getFreshStorage()
        const { persister, client, queryKey, storageKey } = setupPersister(
          ['foo'],
          { storage },
        )
        const malformedKey = `${PERSISTER_KEY_PREFIX}-["malformed"]`

        await storage.setItem(malformedKey, value)
        client.setQueryData(queryKey, null)
        await persister.persistQueryByKey(queryKey, client)
        const persistedData = await storage.getItem(storageKey)
        client.clear()

        await persister.restoreQueries(client)
        await expect(storage.getItem(malformedKey)).resolves.toBeUndefined()
        await expect(storage.entries()).resolves.toStrictEqual([
          [storageKey, persistedData],
        ])
        expect(client.getQueryCache().getAll()).toHaveLength(1)
        expect(client.getQueryData(queryKey)).toBeNull()
      },
    )
  })

  describe('removeQueries', () => {
    describe.each([false, true])('with exact: %s', (exact) => {
      it.each(getMalformedEntries())(
        'should remove malformed entry %s and continue removing matching queries',
        async (value) => {
          const storage = getFreshStorage()
          const { persister, client, queryKey, storageKey } = setupPersister(
            ['foo'],
            { storage },
          )
          const malformedKey = `${PERSISTER_KEY_PREFIX}-["malformed"]`
          const unrelatedKey = `${PERSISTER_KEY_PREFIX}-["bar"]`

          await storage.setItem(malformedKey, value)
          client.setQueryData(queryKey, null)
          await persister.persistQueryByKey(queryKey, client)
          client.setQueryData(['bar'], null)
          await persister.persistQueryByKey(['bar'], client)
          const unrelatedData = await storage.getItem(unrelatedKey)

          await persister.removeQueries({ queryKey, exact })

          await expect(storage.getItem(malformedKey)).resolves.toBeUndefined()
          await expect(storage.getItem(storageKey)).resolves.toBeUndefined()
          await expect(storage.entries()).resolves.toStrictEqual([
            [unrelatedKey, unrelatedData],
          ])
        },
      )
    })

    it('should remove restore queries from storage without filters', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries()
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should remove queries from storage', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries({ queryKey })
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should not remove queries from storage if there is no match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries({ queryKey: ['bar'] })
      await expect(storage.entries()).resolves.toHaveLength(1)
    })

    it('should properly remove queries from storage with partial match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries({ queryKey: ['foo'] })
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should not remove queries from storage with exact match if there is no match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries({ queryKey: ['foo'], exact: true })
      await expect(storage.entries()).resolves.toHaveLength(1)
    })

    it('should remove queries from storage with exact match', async () => {
      const storage = getFreshStorage()
      const { persister, client, queryKey } = setupPersister(['foo', 'bar'], {
        storage,
      })
      client.setQueryData(queryKey, 'foo')

      await persister.persistQueryByKey(queryKey, client)
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries({
        queryKey: queryKey,
        exact: true,
      })
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should remove entries that cannot be deserialized', async () => {
      const storage = getFreshStorage()
      const { persister } = setupPersister(['foo'], { storage })

      await storage.setItem(`${PERSISTER_KEY_PREFIX}-["foo"]`, 'not-json{')
      await expect(storage.entries()).resolves.toHaveLength(1)

      await persister.removeQueries({ queryKey: ['foo'] })
      await expect(storage.entries()).resolves.toHaveLength(0)
    })
  })
})
