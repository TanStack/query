import { Query, QueryClient, hashKey } from '@tanstack/query-core'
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

    function createBarrier(count: number) {
      let remaining = count
      let enter!: () => void
      let release!: () => void
      const entered = new Promise<void>((res) => (enter = res))
      const gate = new Promise<void>((res) => (release = res))
      const wait = async () => {
        if (remaining === 0) return
        if (--remaining === 0) enter()
        await gate
      }
      return { entered, release, wait }
    }

    it('should cancel pending saves matching filters and allow fresh fetches', async () => {
      const storage = getFreshStorage()
      const { client, persister } = setupPersister(['p'], { storage })
      const persist = (key: QueryKey, val: unknown) =>
        client.query({
          queryKey: key,
          queryFn: () => val,
          persister: persister.persisterFn,
        })
      await persist(['p', 1], 'stale-1')
      await persist(['u'], 'keep')
      await persister.removeQueries({ queryKey: ['p'] })
      await persist(['p', 2], 'fresh-2')
      await vi.advanceTimersByTimeAsync(0)
      await expect(storage.entries()).resolves.toHaveLength(2)
      await expect(persister.retrieveQuery('["p",2]')).resolves.toBe('fresh-2')
      await expect(persister.retrieveQuery('["u"]')).resolves.toBe('keep')
    })

    it('should discard in-flight serialize when removeQueries runs', async () => {
      const storage = getFreshStorage()
      const gate = createBarrier(1)
      const { client, persister, queryKey } = setupPersister(['p'], {
        storage,
        serialize: async (pq) => {
          await gate.wait()
          return JSON.stringify(pq)
        },
      })
      client.setQueryData(queryKey, 'stale')
      const save = persister.persistQueryByKey(queryKey, client)
      await gate.entered
      await persister.removeQueries({ queryKey, exact: true })
      gate.release()
      await save
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should clean up cancelled setItem and keep newer saves', async () => {
      const storage = getFreshStorage()
      const gate = createBarrier(2)
      const { client, persister } = setupPersister(['p'], {
        storage: {
          ...storage,
          setItem: async (key, val) => {
            await storage.setItem(key, val)
            await gate.wait()
          },
        },
      })
      client.setQueryData(['p', 1], 'stale')
      client.setQueryData(['p', 2], 'old')
      const p1 = persister.persistQueryByKey(['p', 1], client)
      const p2 = persister.persistQueryByKey(['p', 2], client)
      await gate.entered
      await persister.removeQueries({ queryKey: ['p'] })
      client.setQueryData(['p', 2], 'fresh')
      const fresh = persister.persistQueryByKey(['p', 2], client)
      gate.release()
      await Promise.all([p1, p2, fresh])
      await expect(storage.entries()).resolves.toHaveLength(1)
      await expect(persister.retrieveQuery('["p",2]')).resolves.toBe('fresh')
    })

    function createGatedStorage(
      storage: ReturnType<typeof getFreshStorage>,
      opts: {
        beforeSet?: () => Promise<void>
        afterSet?: () => Promise<void>
        beforeRemove?: () => Promise<void>
      },
    ) {
      return {
        ...storage,
        setItem: async (key: string, val: unknown) => {
          if (opts.beforeSet) await opts.beforeSet()
          await storage.setItem(key, val)
          if (opts.afterSet) await opts.afterSet()
        },
        removeItem: async (key: string) => {
          if (opts.beforeRemove) await opts.beforeRemove()
          await storage.removeItem(key)
        },
      }
    }

    it('should still clean up cancelled save when a replacement save fails to serialize', async () => {
      const storage = getFreshStorage()
      const gate = createBarrier(1)
      let failSer = false
      const { client, persister, queryKey } = setupPersister(['p'], {
        storage: createGatedStorage(storage, { beforeSet: () => gate.wait() }),
        serialize: (pq) =>
          failSer
            ? Promise.reject(new Error('serialize failed'))
            : JSON.stringify(pq),
      })
      client.setQueryData(queryKey, 'stale')
      const save = persister.persistQueryByKey(queryKey, client)
      await gate.entered
      await persister.removeQueries({ queryKey, exact: true })
      failSer = true
      client.setQueryData(queryKey, 'bad-replacement')
      await persister.persistQueryByKey(queryKey, client).catch(() => undefined)
      gate.release()
      await save
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should preserve earlier save when a non-cancelled replacement save fails to serialize', async () => {
      const storage = getFreshStorage()
      const gate = createBarrier(1)
      let calls = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage,
        serialize: async (pq) => {
          if (++calls === 1) {
            await gate.wait()
            return JSON.stringify(pq)
          }
          throw new Error('replacement serialize failed')
        },
      })
      client.setQueryData(queryKey, 'first')
      const first = persister.persistQueryByKey(queryKey, client)
      await gate.entered
      client.setQueryData(queryKey, 'second-invalid')
      await persister.persistQueryByKey(queryKey, client).catch(() => undefined)
      gate.release()
      await first
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('first')
    })

    it('should serialize cancelled cleanup before a subsequent write to the same key', async () => {
      const storage = getFreshStorage()
      const setGate = createBarrier(1)
      const removeGate = createBarrier(1)
      let armed = false
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          afterSet: () => setGate.wait(),
          beforeRemove: async () => {
            if (armed) await removeGate.wait()
          },
        }),
      })
      client.setQueryData(queryKey, 'stale')
      const cancelled = persister.persistQueryByKey(queryKey, client)
      await setGate.entered
      await persister.removeQueries({ queryKey, exact: true })
      armed = true
      setGate.release()
      await removeGate.entered
      client.setQueryData(queryKey, 'fresh')
      const fresh = persister.persistQueryByKey(queryKey, client)
      removeGate.release()
      await Promise.all([cancelled, fresh])
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should not restore stale data from a cancelled in-flight save before cleanup finishes', async () => {
      const storage = getFreshStorage()
      const writeDone = createBarrier(1)
      const cleanupGate = createBarrier(1)
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          beforeSet: () => writeDone.wait(),
          beforeRemove: () => cleanupGate.wait(),
        }),
      })
      client.setQueryData(queryKey, 'stale')
      const cancelled = persister.persistQueryByKey(queryKey, client)
      await writeDone.entered
      await persister.removeQueries({ queryKey, exact: true })
      writeDone.release()
      await cleanupGate.entered
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      cleanupGate.release()
      await cancelled
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should not restore stale data while cleanup is in-flight even if a replacement save is waiting', async () => {
      const storage = getFreshStorage()
      const writeDone = createBarrier(1)
      const cleanupGate = createBarrier(1)
      const replaceSerializeGate = createBarrier(1)
      let serializeCount = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          beforeSet: async () => {
            if (serializeCount === 1) await writeDone.wait()
          },
          beforeRemove: () => cleanupGate.wait(),
        }),
        serialize: async (pq) => {
          if (++serializeCount === 2) await replaceSerializeGate.wait()
          return JSON.stringify(pq)
        },
      })
      client.setQueryData(queryKey, 'stale')
      const cancelledSave = persister.persistQueryByKey(queryKey, client)
      await writeDone.entered
      await persister.removeQueries({ queryKey, exact: true })
      writeDone.release()
      await cleanupGate.entered
      client.setQueryData(queryKey, 'fresh')
      const freshSave = persister.persistQueryByKey(queryKey, client)
      await replaceSerializeGate.entered
      replaceSerializeGate.release()
      await Promise.resolve()
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      cleanupGate.release()
      await Promise.all([cancelledSave, freshSave])
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should still clean up cancelled save if a replacement save fails in setItem', async () => {
      const storage = getFreshStorage()
      const setGate = createBarrier(1)
      let setCall = 0
      const { client, persister, queryKey } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          beforeSet: async () => {
            if (++setCall === 1) await setGate.wait()
            else throw new Error('storage write failed')
          },
        }),
      })
      client.setQueryData(queryKey, 'stale')
      const cancelledSave = persister.persistQueryByKey(queryKey, client)
      await setGate.entered
      await persister.removeQueries({ queryKey, exact: true })
      client.setQueryData(queryKey, 'failed-replacement')
      const replacementSave = persister
        .persistQueryByKey(queryKey, client)
        .catch(() => undefined)
      setGate.release()
      await Promise.all([cancelledSave, replacementSave])
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should supersede by invocation order rather than serialize completion order', async () => {
      const storage = getFreshStorage()
      const firstSerializeGate = createBarrier(1)
      const secondSerializeGate = createBarrier(1)
      let serializeCall = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage,
        serialize: async (pq) => {
          serializeCall++
          if (serializeCall === 1) {
            await firstSerializeGate.wait()
          } else {
            await secondSerializeGate.wait()
          }
          return JSON.stringify(pq)
        },
      })
      client.setQueryData(queryKey, 'old')
      const firstSave = persister.persistQueryByKey(queryKey, client)
      await firstSerializeGate.entered

      client.setQueryData(queryKey, 'fresh')
      const secondSave = persister.persistQueryByKey(queryKey, client)
      await secondSerializeGate.entered

      // Finish the earlier-invoked save's serialize() first while the newer save is still serializing
      firstSerializeGate.release()
      await firstSave

      secondSerializeGate.release()
      await secondSave

      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should not let a slow cancelled save overwrite a newer replacement save', async () => {
      const storage = getFreshStorage()
      const slowSetGate = createBarrier(1)
      let setCall = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: {
          ...storage,
          setItem: async (key, val) => {
            setCall++
            if (setCall === 1) {
              await slowSetGate.wait()
            }
            await storage.setItem(key, val)
          },
        },
      })
      client.setQueryData(queryKey, 'stale')
      const slowCancelledSave = persister.persistQueryByKey(queryKey, client)
      await slowSetGate.entered

      await persister.removeQueries({ queryKey, exact: true })

      client.setQueryData(queryKey, 'fresh')
      const freshSave = persister.persistQueryByKey(queryKey, client)
      await Promise.resolve()

      slowSetGate.release()
      await Promise.all([slowCancelledSave, freshSave])

      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should not restore stale data while a replacement save is in-flight before committing', async () => {
      const storage = getFreshStorage()
      const serializeGateA = createBarrier(1)
      const entriesGate = createBarrier(1)
      const setGateB = createBarrier(1)
      let serializeCall = 0
      let setCall = 0
      let entriesCall = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: {
          ...storage,
          setItem: async (key, val) => {
            setCall++
            if (setCall === 2) {
              await setGateB.wait()
            }
            await storage.setItem(key, val)
          },
          entries: async () => {
            entriesCall++
            if (entriesCall === 1) {
              await entriesGate.wait()
            }
            return storage.entries()
          },
        },
        serialize: async (pq) => {
          serializeCall++
          if (serializeCall === 2) {
            await serializeGateA.wait()
          }
          return JSON.stringify(pq)
        },
      })
      client.setQueryData(queryKey, 'stale')
      await persister.persistQueryByKey(queryKey, client)

      const cancelledSave = persister.persistQueryByKey(queryKey, client)
      await serializeGateA.entered

      const removal = persister.removeQueries({ queryKey, exact: true })
      await entriesGate.entered

      client.setQueryData(queryKey, 'fresh')
      const replacementSave = persister.persistQueryByKey(queryKey, client)
      await setGateB.entered

      // Replacement has superseded cancelledSave in activeForHash, but has not committed yet
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      const restoreClient = new QueryClient()
      await persister.restoreQueries(restoreClient)
      expect(restoreClient.getQueryData(queryKey)).toBeUndefined()

      setGateB.release()
      await replacementSave
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')

      entriesGate.release()
      serializeGateA.release()
      await Promise.all([removal, cancelledSave])
    })

    it('should leave storage empty when a second removal cancels a failing replacement after a cancelled write', async () => {
      const storage = getFreshStorage()
      const setGateA = createBarrier(1)
      const setGateB = createBarrier(1)
      let setCall = 0
      const { client, persister, queryKey } = setupPersister(['p'], {
        storage: {
          ...storage,
          setItem: async (key, val) => {
            setCall++
            if (setCall === 1) {
              await setGateA.wait()
              await storage.setItem(key, val)
              return
            }
            await setGateB.wait()
            throw new Error('replacement write failed')
          },
        },
      })
      client.setQueryData(queryKey, 'stale')
      const saveA = persister.persistQueryByKey(queryKey, client)
      await setGateA.entered

      await persister.removeQueries({ queryKey, exact: true })

      client.setQueryData(queryKey, 'replacement')
      const saveB = persister
        .persistQueryByKey(queryKey, client)
        .catch(() => undefined)

      setGateA.release()
      await setGateB.entered

      await persister.removeQueries({ queryKey, exact: true })
      setGateB.release()

      await Promise.all([saveA, saveB])
      expect(setCall).toBe(2)
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should clean up storage when a cancelled save stores data and then rejects in setItem', async () => {
      const storage = getFreshStorage()
      const setGate = createBarrier(1)
      const { client, persister, queryKey } = setupPersister(['p'], {
        storage: {
          ...storage,
          setItem: async (key, val) => {
            await setGate.wait()
            await storage.setItem(key, val)
            throw new Error('write failed after storing')
          },
        },
      })
      client.setQueryData(queryKey, 'stale')
      const cancelledSave = persister.persistQueryByKey(queryKey, client)
      await setGate.entered

      await persister.removeQueries({ queryKey, exact: true })
      setGate.release()

      await expect(cancelledSave).rejects.toThrow('write failed after storing')
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should cancel pending save with exact: true for queries using queryKeyHashFn', async () => {
      const storage = getFreshStorage()
      const serializeGate = createBarrier(1)
      const { client, persister, queryKey } = setupPersister(['p'], {
        storage,
        serialize: async (pq) => {
          await serializeGate.wait()
          return JSON.stringify(pq)
        },
      })
      const query = client.getQueryCache().build(client, {
        queryKey,
        queryKeyHashFn: (key) => `custom-${JSON.stringify(key)}`,
      })
      query.setData('stale')
      const save = persister.persistQuery(query)
      await serializeGate.entered

      await persister.removeQueries({ queryKey, exact: true })
      serializeGate.release()
      await save

      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should discard pre-removal read snapshot even after a later replacement commits', async () => {
      const storage = getFreshStorage()
      const gate = createBarrier(1)
      let calls = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage,
        deserialize: async (val) => {
          if (++calls === 1) await gate.wait()
          return JSON.parse(val)
        },
      })
      client.setQueryData(queryKey, 'stale')
      await persister.persistQueryByKey(queryKey, client)
      const staleRead = persister.retrieveQuery(queryHash)
      await gate.entered
      await persister.removeQueries({ queryKey, exact: true })
      client.setQueryData(queryKey, 'fresh')
      await persister.persistQueryByKey(queryKey, client)
      gate.release()
      await expect(staleRead).resolves.toBeUndefined()
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should keep key blocked from restoration when deferred cleanup removeItem fails', async () => {
      const storage = getFreshStorage()
      const setGate = createBarrier(1)
      let failRemove = false
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          beforeSet: () => setGate.wait(),
          beforeRemove: () =>
            failRemove
              ? Promise.reject(new Error('remove failed'))
              : Promise.resolve(),
        }),
      })
      client.setQueryData(queryKey, 'stale')
      const save = persister.persistQueryByKey(queryKey, client)
      await setGate.entered
      await persister.removeQueries({ queryKey, exact: true })
      failRemove = true
      setGate.release()
      await expect(save).rejects.toThrow('remove failed')
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      failRemove = false
      await persister.removeQueries({ queryKey, exact: true })
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should allow older non-cancelled save to write when a newer save fails in setItem', async () => {
      const storage = getFreshStorage()
      const gate = createBarrier(1)
      let serCalls = 0
      let setCalls = 0
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          beforeSet: () =>
            ++setCalls === 1
              ? Promise.reject(new Error('newer write failed'))
              : Promise.resolve(),
        }),
        serialize: async (pq) => {
          if (++serCalls === 1) await gate.wait()
          return JSON.stringify(pq)
        },
      })
      client.setQueryData(queryKey, 'first')
      const older = persister.persistQueryByKey(queryKey, client)
      await gate.entered
      client.setQueryData(queryKey, 'second-fails')
      await expect(
        persister.persistQueryByKey(queryKey, client),
      ).rejects.toThrow('newer write failed')
      gate.release()
      await older
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('first')
    })

    it('should handle deferred cleanup rejection in the automatic timer save path', async () => {
      const storage = getFreshStorage()
      const setGate = createBarrier(1)
      let failRemove = false
      const { client, persister, queryKey, queryHash } = setupPersister(['p'], {
        storage: createGatedStorage(storage, {
          beforeSet: () => setGate.wait(),
          beforeRemove: () =>
            failRemove
              ? Promise.reject(new Error('deferred timer remove failed'))
              : Promise.resolve(),
        }),
      })
      await expect(
        client.query({
          queryKey,
          queryFn: () => 'stale',
          persister: persister.persisterFn,
        }),
      ).resolves.toBe('stale')
      await vi.advanceTimersByTimeAsync(0)
      await setGate.entered
      await persister.removeQueries({ queryKey, exact: true })
      failRemove = true
      setGate.release()
      await vi.runAllTicks()
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
    })
  })
})
