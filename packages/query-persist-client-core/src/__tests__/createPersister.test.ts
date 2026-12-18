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

    function createBarrier(count = 1) {
      let [remaining, enter, release] = [count, () => {}, () => {}]
      const entered = new Promise<void>((res) => (enter = res))
      const gate = new Promise<void>((res) => (release = res))
      return {
        entered,
        release,
        wait: async () => {
          if (remaining && --remaining === 0) enter()
          if (remaining === 0) await gate
        },
      }
    }
    const gates = (n: number) =>
      Array.from({ length: n }, () => createBarrier())

    it('should cancel pending saves matching filters and allow fresh fetches', async () => {
      const { storage, client, persister } = setupCase()
      const persist = (k: QueryKey, v: unknown) =>
        client.query({
          queryKey: k,
          queryFn: () => v,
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
      const gate = createBarrier()
      const { storage, save, rm } = setupCase({
        beforeSerialize: () => gate.wait(),
      })
      const pending = save('stale')
      await gate.entered
      await rm()
      gate.release()
      await pending
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should clean up cancelled setItem and keep newer saves', async () => {
      const gate = createBarrier(2)
      const { storage, persister, save, rm } = setupCase({
        beforeSet: () => gate.wait(),
      })
      const [p1, p2] = [save('stale', ['p', 1]), save('old', ['p', 2])]
      await gate.entered
      await rm(['p'], false)
      const fresh = save('fresh', ['p', 2])
      gate.release()
      await Promise.all([p1, p2, fresh])
      await expect(storage.entries()).resolves.toHaveLength(1)
      await expect(persister.retrieveQuery('["p",2]')).resolves.toBe('fresh')
    })

    type Hook = () => MaybePromise<unknown>
    const nth = (n: number, fn: Hook): Hook => {
      let c = 0
      return () => (++c === n ? fn() : undefined)
    }
    type CaseOpts = {
      beforeSet?: Hook
      afterSet?: Hook
      beforeRemove?: Hook
      afterRemove?: Hook
      beforeEntries?: Hook
      beforeDeserialize?: Hook
      beforeSerialize?: (pq: PersistedQuery) => MaybePromise<unknown>
    }
    function setupCase(opts: CaseOpts = {}) {
      const storage = getFreshStorage()
      const res = setupPersister(['p'], {
        storage: {
          ...storage,
          setItem: async (key, val) => {
            await opts.beforeSet?.()
            await storage.setItem(key, val)
            await opts.afterSet?.()
          },
          removeItem: async (key) => {
            await opts.beforeRemove?.()
            await storage.removeItem(key)
            await opts.afterRemove?.()
          },
          entries: async () => {
            await opts.beforeEntries?.()
            return storage.entries()
          },
        },
        serialize: async (pq) => {
          await opts.beforeSerialize?.(pq)
          return JSON.stringify(pq)
        },
        deserialize: async (val) => {
          await opts.beforeDeserialize?.()
          return JSON.parse(val)
        },
      })
      const save = (v: unknown, key = res.queryKey) => {
        res.client.setQueryData(key, v)
        return res.persister.persistQueryByKey(key, res.client)
      }
      const rm = (key = res.queryKey, exact = true) =>
        res.persister.removeQueries({ queryKey: key, exact })
      const restore = async () => {
        const c = new QueryClient()
        await res.persister.restoreQueries(c)
        return c.getQueryData(res.queryKey)
      }
      return { ...res, storage, save, rm, restore }
    }

    it('should still clean up cancelled save when a replacement save fails to serialize', async () => {
      const gate = createBarrier()
      let failSer = false
      const { storage, save, rm } = setupCase({
        beforeSet: () => gate.wait(),
        beforeSerialize: () => {
          if (failSer) throw new Error('serialize failed')
        },
      })
      const cancelled = save('stale')
      await gate.entered
      await rm()
      failSer = true
      await save('bad-replacement').catch(() => undefined)
      gate.release()
      await cancelled
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should preserve earlier save when a non-cancelled replacement save fails to serialize', async () => {
      const gate = createBarrier()
      let calls = 0
      const { persister, queryHash, save } = setupCase({
        beforeSerialize: () => {
          if (++calls > 1) throw new Error('replacement serialize failed')
          return gate.wait()
        },
      })
      const first = save('first')
      await gate.entered
      await save('second-invalid').catch(() => undefined)
      gate.release()
      await first
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('first')
    })

    it('should serialize cancelled cleanup before a subsequent write to the same key', async () => {
      const [setGate, removeGate] = gates(2)
      let armed = false
      const { persister, queryHash, save, rm } = setupCase({
        afterSet: () => setGate.wait(),
        beforeRemove: () => {
          if (armed) return removeGate.wait()
        },
      })
      const cancelled = save('stale')
      await setGate.entered
      await rm()
      armed = true
      setGate.release()
      await removeGate.entered
      const fresh = save('fresh')
      removeGate.release()
      await Promise.all([cancelled, fresh])
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should not restore stale data while cleanup is in-flight even if a replacement save is waiting', async () => {
      const [writeDone, cleanupGate, replaceSerGate] = gates(3)
      const { storage, persister, queryHash, save, rm } = setupCase({
        beforeSet: nth(1, () => writeDone.wait()),
        beforeRemove: () => cleanupGate.wait(),
        beforeSerialize: nth(2, () => replaceSerGate.wait()),
      })
      const cancelled = save('stale')
      await writeDone.entered
      await rm()
      writeDone.release()
      await cleanupGate.entered
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      const fresh = save('fresh')
      await replaceSerGate.entered
      replaceSerGate.release()
      await Promise.resolve()
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      cleanupGate.release()
      await Promise.all([cancelled, fresh])
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
      await expect(storage.entries()).resolves.toHaveLength(1)
    })

    it('should still clean up cancelled save if a replacement save fails in setItem', async () => {
      const setGate = createBarrier()
      let setCall = 0
      const { storage, save, rm } = setupCase({
        beforeSet: () =>
          ++setCall === 1
            ? setGate.wait()
            : Promise.reject(new Error('storage write failed')),
      })
      const cancelled = save('stale')
      await setGate.entered
      await rm()
      const replacement = save('failed-replacement').catch(() => undefined)
      setGate.release()
      await Promise.all([cancelled, replacement])
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should supersede by invocation order rather than serialize completion order', async () => {
      const [g1, g2] = [createBarrier(), createBarrier()]
      let serCall = 0
      const { persister, queryHash, save } = setupCase({
        beforeSerialize: () => (++serCall === 1 ? g1 : g2).wait(),
      })
      const first = save('old')
      await g1.entered
      const second = save('fresh')
      await g2.entered
      g1.release()
      await first
      g2.release()
      await second
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should not let a slow cancelled save overwrite a newer replacement save', async () => {
      const slowGate = createBarrier()
      const { persister, queryHash, save, rm } = setupCase({
        beforeSet: nth(1, () => slowGate.wait()),
      })
      const slowCancelled = save('stale')
      await slowGate.entered
      await rm()
      const fresh = save('fresh')
      await Promise.resolve()
      slowGate.release()
      await Promise.all([slowCancelled, fresh])
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should not restore stale data while a replacement save is in-flight before committing', async () => {
      const [serGateA, entriesGate, setGateB, decodeGate] = gates(4)
      let gateDecode = false
      const { persister, queryKey, queryHash, save, rm, restore } = setupCase({
        beforeSet: nth(2, () => setGateB.wait()),
        beforeEntries: nth(1, () => entriesGate.wait()),
        beforeSerialize: nth(2, () => serGateA.wait()),
        beforeDeserialize: () => {
          if (!gateDecode) return
          gateDecode = false
          return decodeGate.wait()
        },
      })
      await save('stale')
      const cancelled = save('stale')
      await serGateA.entered
      const removal = rm()
      await entriesGate.entered
      const replacement = save('fresh')
      await setGateB.entered
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      await expect(restore()).resolves.toBeUndefined()
      gateDecode = true
      const gatedClient = new QueryClient()
      const gatedRestore = persister.restoreQueries(gatedClient)
      await decodeGate.entered
      setGateB.release()
      await replacement
      decodeGate.release()
      await gatedRestore
      expect(gatedClient.getQueryData(queryKey)).toBeUndefined()
      await expect(restore()).resolves.toBe('fresh')
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
      entriesGate.release()
      serGateA.release()
      await Promise.all([removal, cancelled])
    })

    it('should leave storage empty when a second removal cancels a failing replacement after a cancelled write', async () => {
      const [setGateA, setGateB] = gates(2)
      let setCall = 0
      const { storage, save, rm } = setupCase({
        beforeSet: async () => {
          if (++setCall === 1) return setGateA.wait()
          await setGateB.wait()
          throw new Error('replacement write failed')
        },
      })
      const saveA = save('stale')
      await setGateA.entered
      await rm()
      const saveB = save('replacement').catch(() => undefined)
      setGateA.release()
      await setGateB.entered
      await rm()
      setGateB.release()
      await Promise.all([saveA, saveB])
      expect(setCall).toBe(2)
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should clean up storage when a cancelled save stores data and then rejects in setItem', async () => {
      const setGate = createBarrier(1)
      const { storage, save, rm } = setupCase({
        afterSet: () => {
          throw new Error('write failed after storing')
        },
        beforeSet: () => setGate.wait(),
      })
      const cancelled = save('stale')
      await setGate.entered
      await rm()
      setGate.release()
      await expect(cancelled).rejects.toThrow('write failed after storing')
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should handle exact: true removal for custom queryKeyHashFn without affecting unrelated keys', async () => {
      const [g1, g2] = gates(2)
      const { storage, client, persister, save, rm } = setupCase({
        beforeSerialize: (pq) => {
          const id = (pq.queryKey[1] as { id?: number } | undefined)?.id
          if (id === 1 || id === 2) return (id === 1 ? g1 : g2).wait()
        },
      })
      const saveProfile = (id: number, val: string) => {
        const q = client.getQueryCache().build(client, {
          queryKey: ['profile', { id }],
          queryKeyHashFn: (k) => `custom-${(k[1] as { id: number }).id}`,
        })
        q.setData(val)
        return persister.persistQuery(q)
      }
      await save('dark', ['settings'])
      const keep = saveProfile(1, 'p1')
      await g1.entered
      await rm(['settings'])
      g1.release()
      await keep
      await expect(persister.retrieveQuery('custom-1')).resolves.toBe('p1')
      const drop = saveProfile(2, 'p2')
      await g2.entered
      await rm(['profile', { id: 2 }])
      g2.release()
      await drop
      await rm(['profile', { id: 1 }])
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should discard pre-removal read snapshot even after a later replacement commits', async () => {
      const gate = createBarrier()
      const { persister, queryHash, save, rm } = setupCase({
        beforeDeserialize: nth(1, () => gate.wait()),
      })
      await save('stale')
      const staleRead = persister.retrieveQuery(queryHash)
      await gate.entered
      await rm()
      await save('fresh')
      gate.release()
      await expect(staleRead).resolves.toBeUndefined()
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('fresh')
    })

    it('should keep key blocked from restoration when deferred cleanup removeItem fails', async () => {
      const setGate = createBarrier()
      let failRemove = false
      const { storage, persister, queryHash, save, rm } = setupCase({
        beforeSet: () => setGate.wait(),
        beforeRemove: () => {
          if (failRemove) throw new Error('remove failed')
        },
      })
      const cancelled = save('stale')
      await setGate.entered
      await rm()
      failRemove = true
      setGate.release()
      await expect(cancelled).rejects.toThrow('remove failed')
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
      failRemove = false
      await rm()
      await expect(storage.entries()).resolves.toHaveLength(0)
    })

    it('should allow older non-cancelled save to write when a newer save fails in setItem', async () => {
      const gate = createBarrier()
      const { persister, queryHash, save } = setupCase({
        beforeSet: nth(1, () => {
          throw new Error('newer write failed')
        }),
        beforeSerialize: nth(1, () => gate.wait()),
      })
      const older = save('first')
      await gate.entered
      await expect(save('second-fails')).rejects.toThrow('newer write failed')
      gate.release()
      await older
      await expect(persister.retrieveQuery(queryHash)).resolves.toBe('first')
    })

    it('should handle deferred cleanup rejection in the automatic timer save path', async () => {
      const setGate = createBarrier()
      let failRemove = false
      const { client, persister, queryKey, queryHash, rm } = setupCase({
        beforeSet: () => setGate.wait(),
        beforeRemove: () => {
          if (failRemove) throw new Error('timer rm')
        },
      })
      const fetched = await client.query({
        queryKey,
        queryFn: () => 'stale',
        persister: persister.persisterFn,
      })
      expect(fetched).toBe('stale')
      await vi.advanceTimersByTimeAsync(0)
      await setGate.entered
      await rm()
      failRemove = true
      setGate.release()
      await vi.runAllTicks()
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
    })

    it('should discard cancelled entry read by restoreQueries before deferred cleanup completes', async () => {
      const [setGate, cleanupGate, decodeGate] = gates(3)
      const { persister, queryKey, save, rm } = setupCase({
        beforeSet: () => setGate.wait(),
        beforeRemove: () => cleanupGate.wait(),
        beforeDeserialize: () => decodeGate.wait(),
      })
      const cancelled = save('stale')
      await setGate.entered
      await rm()
      setGate.release()
      await cleanupGate.entered
      const restoreClient = new QueryClient()
      const restore = persister.restoreQueries(restoreClient)
      await decodeGate.entered
      cleanupGate.release()
      await cancelled
      decodeGate.release()
      await restore
      expect(restoreClient.getQueryData(queryKey)).toBeUndefined()
    })

    it('should discard snapshot from a read overlapping removeQueries before removeItem executes', async () => {
      const [remGate, decodeGate] = gates(2)
      const { persister, queryHash, save, rm } = setupCase({
        beforeRemove: () => remGate.wait(),
        beforeDeserialize: nth(2, () => decodeGate.wait()),
      })
      await save('stale')
      const rem = rm()
      await remGate.entered
      const read = persister.retrieveQuery(queryHash)
      await decodeGate.entered
      remGate.release()
      await rem
      decodeGate.release()
      await expect(read).resolves.toBeUndefined()
    })

    it('should keep newer failed cleanup blocked when an older deletion settles', async () => {
      const [remGateA, setGateB] = gates(2)
      let remCalls = 0
      const { storage, persister, queryHash, save, rm } = setupCase({
        beforeSet: nth(2, () => setGateB.wait()),
        beforeRemove: () => {
          if (remCalls === 1) throw new Error('cleanup B failed')
        },
        afterRemove: () => {
          if (++remCalls === 1) return remGateA.wait()
        },
      })
      await save('v1')
      const remA = rm()
      await remGateA.entered
      const saveB = save('v2')
      await setGateB.entered
      await rm()
      setGateB.release()
      await expect(saveB).rejects.toThrow('cleanup B failed')
      remGateA.release()
      await remA
      await expect(storage.entries()).resolves.toStrictEqual([
        [expect.any(String), expect.stringContaining('"v2"')],
      ])
      await expect(persister.retrieveQuery(queryHash)).resolves.toBeUndefined()
    })
  })
})
