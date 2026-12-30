import { skipToken } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { QueryClient, useQueries, useQueryClient } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  isReadonly,
  isVue2,
  isVue3,
  onScopeDispose,
  ref,
  watch,
} from 'vue-demi'

vi.mock('../useQueryClient')

describe('useQueries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should return result for each query', () => {
    const key1 = createKey()
    const key2 = createKey()
    const queries = [
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
    ]
    const queriesState = useQueries({ queries })

    expect(queriesState.value).toMatchObject([
      {
        status: 'pending',
        isPending: true,
        isFetching: true,
        isStale: true,
      },
      {
        status: 'pending',
        isPending: true,
        isFetching: true,
        isStale: true,
      },
    ])
  })

  it('should resolve to success and update reactive state', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queries = [
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
    ]
    const queriesState = useQueries({ queries })

    await vi.advanceTimersByTimeAsync(0)
    expect(queriesState.value).toMatchObject([
      {
        status: 'success',
        isPending: false,
        isFetching: false,
        isStale: true,
      },
      {
        status: 'success',
        isPending: false,
        isFetching: false,
        isStale: true,
      },
    ])
  })

  it('should reject one of the queries and update reactive state', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queries = [
      {
        queryKey: key1,
        queryFn: () =>
          sleep(0).then(() => Promise.reject(new Error('Some error'))),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
    ]
    const queriesState = useQueries({ queries })

    await vi.advanceTimersByTimeAsync(0)
    expect(queriesState.value).toMatchObject([
      {
        status: 'error',
        isPending: false,
        isFetching: false,
        isStale: true,
      },
      {
        status: 'success',
        isPending: false,
        isFetching: false,
        isStale: true,
      },
    ])
  })

  it('should return state for new queries', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const key3 = createKey()
    const key4 = createKey()
    const queries = ref([
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => 'value31'),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => 'value32'),
      },
      {
        queryKey: key3,
        queryFn: () => sleep(0).then(() => 'value33'),
      },
    ])
    const queriesState = useQueries({ queries })

    await vi.advanceTimersByTimeAsync(0)

    queries.value.splice(
      0,
      queries.value.length,
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => 'value31'),
      },
      {
        queryKey: key4,
        queryFn: () => sleep(0).then(() => 'value34'),
      },
    )
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(queriesState.value).toHaveLength(2)
    expect(queriesState.value).toMatchObject([
      {
        data: 'value31',
        status: 'success',
        isPending: false,
        isFetching: false,
        isStale: true,
      },
      {
        data: 'value34',
        status: 'success',
        isPending: false,
        isFetching: false,
        isStale: true,
      },
    ])
  })

  it('should stop listening to changes on onScopeDispose', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queryClient = useQueryClient()
    const onScopeDisposeMock = vi.mocked(onScopeDispose)
    onScopeDisposeMock.mockImplementationOnce((fn) => fn())

    const queries = [
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
    ]
    const queriesState = useQueries({ queries })

    await vi.advanceTimersByTimeAsync(0)
    expect(queryClient.getQueryData(key1)).toBe('Some data')
    expect(queryClient.getQueryData(key2)).toBe('Some data')
    expect(queriesState.value).toMatchObject([
      {
        status: 'pending',
        isPending: true,
        isFetching: true,
        isStale: true,
      },
      {
        status: 'pending',
        isPending: true,
        isFetching: true,
        isStale: true,
      },
    ])
  })

  it('should use queryClient provided via options', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queryClient = new QueryClient()
    const queries = [
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => 'Some data'),
      },
    ]

    useQueries({ queries }, queryClient)

    await vi.advanceTimersByTimeAsync(0)
    expect(useQueryClient).toHaveBeenCalledTimes(0)
  })

  it('should combine queries', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const firstResult = 'first result'
    const secondResult = 'second result'

    const queryClient = new QueryClient()
    const queries = [
      {
        queryKey: key1,
        queryFn: () => sleep(0).then(() => firstResult),
      },
      {
        queryKey: key2,
        queryFn: () => sleep(0).then(() => secondResult),
      },
    ]

    const queriesResult = useQueries(
      {
        queries,
        combine: (results) => {
          return {
            combined: true,
            res: results.map((res) => res.data),
          }
        },
      },
      queryClient,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(queriesResult.value).toStrictEqual({
      combined: true,
      res: [firstResult, secondResult],
    })
  })

  it('should be `enabled` to accept getter function', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const checked = ref(false)

    useQueries({
      queries: [
        {
          queryKey: key,
          queryFn,
          enabled: () => checked.value,
        },
      ],
    })

    expect(queryFn).not.toHaveBeenCalled()

    checked.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: key }),
    )
  })

  it('should skip a query while a computed queryFn resolves to skipToken, and run it once defined', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'foo'),
    )
    const checked = ref(false)

    useQueries({
      queries: [
        {
          queryKey: key,
          queryFn: computed(() => (checked.value ? queryFn : skipToken)),
        },
      ],
    })

    expect(queryFn).not.toHaveBeenCalled()

    checked.value = true
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: key }),
    )
  })

  it('should allow getters for query keys', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const key1 = ref('key1')
    const key2 = ref('key2')

    useQueries({
      queries: [
        {
          queryKey: [...key, () => key1.value, () => key2.value],
          queryFn,
        },
      ],
    })

    expect(queryFn).toHaveBeenCalledTimes(1)

    key1.value = 'key3'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(2)

    key2.value = 'key4'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(3)
  })

  it('should allow arbitrarily nested getters for query keys', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const key1 = ref('key1')
    const key2 = ref('key2')
    const key3 = ref('key3')
    const key4 = ref('key4')
    const key5 = ref('key5')

    useQueries({
      queries: [
        {
          queryKey: [
            ...key,
            key1,
            () => key2.value,
            { key: () => key3.value },
            [{ foo: { bar: () => key4.value } }],
            () => ({
              foo: {
                bar: {
                  baz: () => key5.value,
                },
              },
            }),
          ],
          queryFn,
        },
      ],
    })

    expect(queryFn).toHaveBeenCalledTimes(1)

    key1.value = 'key1-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(2)

    key2.value = 'key2-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(3)

    key3.value = 'key3-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(4)

    key4.value = 'key4-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(5)

    key5.value = 'key5-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(6)
  })

  it('should allow a getter for the whole query key', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'foo'),
    )
    const key1 = ref('key1')

    useQueries({
      queries: [
        {
          queryKey: () => [...key, key1.value],
          queryFn,
        },
      ],
    })

    expect(queryFn).toHaveBeenCalledTimes(1)

    key1.value = 'key3'
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it.runIf(isVue3)('should return readonly results by default', async () => {
    const key = createKey()
    const queriesState = useQueries({
      queries: [
        {
          queryKey: key,
          queryFn: () => sleep(10).then(() => ({ nested: { count: 0 } })),
        },
      ],
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(queriesState.value[0].data).toStrictEqual({ nested: { count: 0 } })
    expect(isReadonly(queriesState.value[0])).toBe(true)
  })

  it('should return results in a shallow ref when shallow is true', async () => {
    const key = createKey()
    const queriesState = useQueries({
      queries: [
        {
          queryKey: key,
          queryFn: () => sleep(10).then(() => ({ nested: { count: 0 } })),
        },
      ],
      shallow: true,
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(queriesState.value[0].data).toStrictEqual({ nested: { count: 0 } })
    expect(isReadonly(queriesState.value[0])).toBe(false)
  })

  it('should use the current value for the queryKey when refetch is called', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const keyRef = ref('key11')
    const queriesState = useQueries({
      queries: [
        {
          queryKey: [...key, keyRef],
          queryFn,
          enabled: false,
        },
      ],
    })

    expect(queryFn).not.toHaveBeenCalled()

    await queriesState.value[0].refetch()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        queryKey: [...key, 'key11'],
      }),
    )

    keyRef.value = 'key12'
    await queriesState.value[0].refetch()
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(queryFn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        queryKey: [...key, 'key12'],
      }),
    )
  })

  it('should use the current value for the queryKey when refetch is called on a combined result', async () => {
    const key = createKey()
    const queryFn = vi.fn<(id: number) => Promise<string>>((id) =>
      sleep(10).then(() => `data ${id}`),
    )
    const id = ref(1)
    const queriesState = useQueries(
      {
        queries: () => [
          { queryKey: [...key, id.value], queryFn: () => queryFn(id.value) },
        ],
        combine: ([result]) => ({
          data: result.data,
          refetch: result.refetch,
        }),
      },
      new QueryClient(),
    )

    for (const nextId of [2, 3]) {
      await vi.advanceTimersByTimeAsync(10)
      expect(queriesState.value.data).toBe(`data ${nextId - 1}`)
      queryFn.mockClear()

      id.value = nextId
      void queriesState.value.refetch()
      await vi.advanceTimersByTimeAsync(10)
      expect(queriesState.value.data).toBe(`data ${nextId}`)
      expect(queryFn).toHaveBeenCalledTimes(1)
    }
  })

  it('should refetch only the specific query without affecting others', async () => {
    const key1 = createKey()
    const key2 = createKey()
    let userCount = 0
    let postCount = 0

    const queriesState = useQueries({
      queries: [
        {
          queryKey: key1,
          queryFn: () => sleep(10).then(() => `users-${++userCount}`),
        },
        {
          queryKey: key2,
          queryFn: () => sleep(20).then(() => `posts-${++postCount}`),
        },
      ],
    })

    await vi.advanceTimersByTimeAsync(20)
    expect(queriesState.value[0].data).toBe('users-1')
    expect(queriesState.value[1].data).toBe('posts-1')

    queriesState.value[0].refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(queriesState.value[0].data).toBe('users-2')
    expect(queriesState.value[1].data).toBe('posts-1')
    expect(queriesState.value[1].isFetching).toBe(false)
  })

  it('should warn when used outside of setup function in development mode', () => {
    vi.stubEnv('NODE_ENV', 'development')
    const consoleWarnMock = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => {})

    useQueries({
      queries: [
        {
          queryKey: createKey(),
          queryFn: () => sleep(0).then(() => 'data'),
        },
      ],
    })

    expect(consoleWarnMock).toHaveBeenCalledWith(
      'vue-query composable like "useQuery()" should only be used inside a "setup()" function or a running effect scope. They might otherwise lead to memory leaks.',
    )
  })

  it('should work with options getter and be reactive', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const key1 = ref('key1')
    const key2 = ref('key2')
    const key3 = ref('key3')
    const key4 = ref('key4')
    const key5 = ref('key5')

    useQueries({
      queries: () => [
        {
          queryKey: [
            ...key,
            key1,
            key2.value,
            { key: key3.value },
            [{ foo: { bar: key4.value } }],
            () => ({
              foo: {
                bar: {
                  baz: key5.value,
                },
              },
            }),
          ],
          queryFn,
        },
      ],
    })

    expect(queryFn).toHaveBeenCalledTimes(1)

    key1.value = 'key1-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(2)

    key2.value = 'key2-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(3)

    key3.value = 'key3-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(4)

    key4.value = 'key4-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(5)

    key5.value = 'key5-updated'
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(6)
  })

  describe('throwOnError', () => {
    it.runIf(isVue2)(
      'should throw from error watcher when throwOnError returns true, which Vue 2 logs via console.error',
      async () => {
        const consoleErrorMock = vi
          .spyOn(console, 'error')
          .mockReturnValue(undefined)
        const key1 = createKey()
        const key2 = createKey()
        const throwOnError = vi.fn<() => boolean>().mockReturnValue(true)
        useQueries({
          queries: [
            {
              queryKey: key1,
              queryFn: () => sleep(0).then(() => 'Some data'),
            },
            {
              queryKey: key2,
              queryFn: () =>
                sleep(10).then(() => Promise.reject(new Error('Some error'))),
              retry: false,
              throwOnError,
            },
          ],
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(throwOnError).toHaveBeenCalledTimes(1)
        expect(throwOnError).toHaveBeenCalledWith(
          Error('Some error'),
          expect.objectContaining({
            queryKey: key2,
            state: expect.objectContaining({ status: 'error' }),
          }),
        )
        expect(consoleErrorMock).toHaveBeenCalledWith(Error('Some error'))
        consoleErrorMock.mockRestore()
      },
    )

    it.runIf(isVue3)(
      'should throw from error watcher when throwOnError returns true, which Vue 3 surfaces as an unhandled rejection',
      async ({ onTestFinished }) => {
        const key1 = createKey()
        const key2 = createKey()
        const throwOnError = vi.fn<() => boolean>().mockReturnValue(true)
        useQueries({
          queries: [
            {
              queryKey: key1,
              queryFn: () => sleep(20).then(() => 'Some data'),
            },
            {
              queryKey: key2,
              queryFn: () =>
                sleep(10).then(() => Promise.reject(new Error('Some error'))),
              retry: false,
              throwOnError,
            },
          ],
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(throwOnError).toHaveBeenCalledTimes(1)
        expect(throwOnError).toHaveBeenCalledWith(
          Error('Some error'),
          expect.objectContaining({
            queryKey: key2,
            state: expect.objectContaining({ status: 'error' }),
          }),
        )
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('Some error'),
          expect.any(Promise),
        )

        await vi.advanceTimersByTimeAsync(10)
        expect(throwOnError).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
      },
    )

    it.runIf(isVue3)(
      'should throw from error watcher when combine is used',
      async ({ onTestFinished }) => {
        const key = createKey()
        const result = useQueries({
          queries: [
            {
              queryKey: key,
              queryFn: () =>
                sleep(10).then(() => Promise.reject(new Error('Some error'))),
              retry: false,
              throwOnError: true,
            },
          ],
          combine: (results) =>
            results.some((queryResult) => queryResult.isError),
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(result.value).toBe(true)
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('Some error'),
          expect.any(Promise),
        )
      },
    )

    it.runIf(isVue3)(
      'should throw from error watcher when the combined result does not change after the queries change',
      async ({ onTestFinished }) => {
        const key = ref(createKey())
        useQueries({
          queries: () => [
            {
              queryKey: [key.value],
              queryFn: () =>
                sleep(10).then(() => Promise.reject(new Error('Some error'))),
              retry: false,
              throwOnError: true,
            },
          ],
          combine: (results) => results.map((queryResult) => queryResult.data),
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        key.value = createKey()
        await vi.advanceTimersByTimeAsync(10)
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('Some error'),
          expect.any(Promise),
        )
      },
    )

    it.runIf(isVue3)(
      'should check each error with the throwOnError of its own query when the queries reorder before the error watcher runs',
      async ({ onTestFinished }) => {
        const key1 = createKey()
        const key2 = createKey()
        const query1 = {
          queryKey: key1,
          queryFn: () =>
            sleep(10).then(() => Promise.reject(new Error('Error 1'))),
          retry: false,
          throwOnError: false,
        }
        const query2 = {
          queryKey: key2,
          queryFn: () => sleep(20).then(() => 'Some data'),
          throwOnError: true,
        }
        const queries = [query1, query2]
        const reversed = ref(false)
        const result = useQueries({
          queries: () => (reversed.value ? [...queries].reverse() : queries),
        })
        watch(
          result,
          (queryResults) => {
            if (queryResults[0]?.isError) {
              reversed.value = true
            }
          },
          { flush: 'sync' },
        )

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(unhandledRejectionFn).not.toHaveBeenCalled()
        expect(reversed.value).toBe(true)
        expect(result.value[1]).toMatchObject({
          status: 'error',
          error: Error('Error 1'),
        })
      },
    )

    it.runIf(isVue3)(
      'should throw only the errors of the queries whose throwOnError is or returns true',
      async ({ onTestFinished }) => {
        const key1 = createKey()
        const key2 = createKey()
        const key3 = createKey()
        const key4 = createKey()
        useQueries({
          queries: [
            {
              queryKey: key1,
              queryFn: () =>
                Promise.reject(
                  new Error(
                    'this should not throw because throwOnError is not set',
                  ),
                ),
              retry: false,
            },
            {
              queryKey: key2,
              queryFn: () =>
                Promise.reject(
                  new Error(
                    'this should not throw because throwOnError function resolves to false',
                  ),
                ),
              throwOnError: () => false,
              retry: false,
            },
            {
              queryKey: key3,
              queryFn: () => Promise.resolve(2),
            },
            {
              queryKey: key4,
              queryFn: () => Promise.reject(new Error('single query error')),
              throwOnError: () => true,
              retry: false,
            },
          ],
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        await vi.advanceTimersByTimeAsync(0)
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('single query error'),
          expect.any(Promise),
        )
      },
    )

    it.runIf(isVue3)(
      'should throw a falsy error when throwOnError is true',
      async ({ onTestFinished }) => {
        const key = createKey()
        useQueries({
          queries: [
            {
              queryKey: key,
              queryFn: () => Promise.reject(),
              retry: false,
              throwOnError: true,
            },
          ],
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        await vi.advanceTimersByTimeAsync(0)
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          undefined,
          expect.any(Promise),
        )
      },
    )

    it('should not throw from error watcher when throwOnError returns false', async ({
      onTestFinished,
    }) => {
      const key = createKey()
      const throwOnError = vi.fn<() => boolean>().mockReturnValue(false)
      const result = useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () =>
              sleep(10).then(() => Promise.reject(new Error('Some error'))),
            retry: false,
            throwOnError,
          },
        ],
      })

      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)
      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        consoleErrorMock.mockRestore()
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      await vi.advanceTimersByTimeAsync(10)
      expect(throwOnError).toHaveBeenCalledTimes(1)
      expect(result.value[0].status).toBe('error')
      expect(result.value[0].error).toStrictEqual(Error('Some error'))
      expect(consoleErrorMock).not.toHaveBeenCalled()
      expect(unhandledRejectionFn).not.toHaveBeenCalled()
    })
  })
})
