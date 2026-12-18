import {
  QueryObserver,
  experimental_streamedQuery,
  skipToken,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  isReactive,
  isReadonly,
  isRef,
  isVue2,
  isVue3,
  onScopeDispose,
  reactive,
  ref,
} from 'vue-demi'
import { keepPreviousData } from '..'
import { useBaseQuery } from '../useBaseQuery'
import { useQuery } from '../useQuery'
import { useQueryClient } from '../useQueryClient'
import type { Query, QueryObserverResult } from '@tanstack/query-core'

vi.mock(import('../useQueryClient'))
vi.mock(import('../useBaseQuery'))

describe('useQuery', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should properly execute query', () => {
    const key = createKey()
    const queryFn = () => sleep(0).then(() => 'Some data')

    useQuery({
      queryKey: key,
      queryFn,
      staleTime: 1000,
    })

    expect(useBaseQuery).toHaveBeenCalledWith(
      QueryObserver,
      {
        queryKey: key,
        queryFn,
        staleTime: 1000,
      },
      undefined,
    )
  })

  it('should work with options getter', async () => {
    const key = createKey()
    const query = useQuery(() => ({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'result01'),
    }))

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'result01' },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isSuccess: { value: true },
    })
  })

  it('should work with options getter and be reactive', async () => {
    const key = createKey()
    const keyRef = ref('key011')
    const resultRef = ref('result02')
    const query = useQuery(() => ({
      queryKey: [...key, keyRef.value],
      queryFn: () => sleep(0).then(() => resultRef.value),
    }))

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'result02' },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isSuccess: { value: true },
    })

    resultRef.value = 'result021'
    keyRef.value = 'key012'
    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'result021' },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isSuccess: { value: true },
    })
  })

  it('should expose data, status, and isPending on state without ref unwrapping', async () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'Some data'),
    })

    expect(isRef(query.state)).toBe(false)
    expect(isReadonly(query.state)).toBe(true)
    expect(query.state.status).toBe('pending')
    expect(query.state.isPending).toBe(true)
    expect(query.state.data).toBeUndefined()
    expect(query.state.error).toBeNull()

    const status = computed(() => query.state.status)
    const data = computed(() => query.state.data)

    await vi.advanceTimersByTimeAsync(10)

    expect(query.state.status).toBe('success')
    expect(query.state.isPending).toBe(false)
    expect(query.state.isSuccess).toBe(true)
    expect(query.state.data).toBe('Some data')
    expect(query.state.error).toBeNull()
    expect(query.data.value).toBe(query.state.data)
    expect(query.status.value).toBe(query.state.status)
    expect(status.value).toBe('success')
    expect(data.value).toBe('Some data')
    expect(query.state.refetch).toBe(query.refetch)

    const refetchResult = query.refetch()
    await vi.advanceTimersByTimeAsync(10)
    await refetchResult
    expect(query.state.data).toBe('Some data')
    expect(query.state.status).toBe('success')
  })

  it('should keep function-valued data on state when select returns a function', async () => {
    const key = createKey()
    const { state } = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'fetched'),
      initialData: 'initial',
      select: (value: string) => () => value,
    })

    expect(state.status).toBe('success')
    expect(state.data()).toBe('initial')

    await vi.advanceTimersByTimeAsync(10)

    expect(state.status).toBe('success')
    expect(state.data()).toBe('fetched')
  })

  it('should return pending status initially', () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'Some data'),
    })

    expect(query).toMatchObject({
      status: { value: 'pending' },
      isPending: { value: true },
      isFetching: { value: true },
      isStale: { value: true },
    })
  })

  it('should resolve to success and update reactive state: useQuery(key, dataFn)', async () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'result2'),
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'result2' },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isSuccess: { value: true },
    })
  })

  it('should resolve to success and update reactive state: useQuery(optionsObj)', async () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'result31'),
      enabled: true,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'result31' },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isSuccess: { value: true },
    })
  })

  it('should resolve to success and update reactive state: useQuery(key, optionsObj)', async () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'result32'),
      enabled: true,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'result32' },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isSuccess: { value: true },
    })
  })

  it('should reject and update reactive state', async () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () =>
        sleep(0).then(() => Promise.reject(new Error('Some error'))),
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'error' },
      data: { value: undefined },
      error: { value: { message: 'Some error' } },
      isPending: { value: false },
      isFetching: { value: false },
      isFetched: { value: true },
      isError: { value: true },
      failureCount: { value: 1 },
      failureReason: { value: { message: 'Some error' } },
    })
  })

  it('should update query on reactive (Ref) key change', async () => {
    const key = createKey()
    const secondKeyRef = ref('key7')
    const query = useQuery({
      queryKey: [...key, secondKeyRef],
      queryFn: () => sleep(10).then(() => 'Some data'),
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      status: { value: 'success' },
    })

    secondKeyRef.value = 'key8'
    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      status: { value: 'pending' },
      data: { value: undefined },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      status: { value: 'success' },
    })
  })

  it("should update query when an option is passed as Ref and it's changed", async () => {
    const key = createKey()
    const enabled = ref(false)
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'Some data'),
      enabled,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      fetchStatus: { value: 'idle' },
      data: { value: undefined },
    })

    enabled.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      fetchStatus: { value: 'fetching' },
      data: { value: undefined },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      status: { value: 'success' },
    })
  })

  it('should properly execute dependent queries', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const { data } = useQuery({
      queryKey: key1,
      queryFn: () => sleep(0).then(() => 'Some data'),
    })

    const enabled = computed(() => !!data.value)

    const dependentQueryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'Some data'),
    )
    const { fetchStatus, status } = useQuery(
      reactive({
        queryKey: key2,
        queryFn: dependentQueryFn,
        enabled,
      }),
    )

    expect(data.value).toBeUndefined()
    expect(fetchStatus.value).toBe('idle')
    expect(dependentQueryFn).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(0)
    expect(data.value).toBe('Some data')
    expect(fetchStatus.value).toBe('fetching')
    await vi.advanceTimersByTimeAsync(10)
    expect(fetchStatus.value).toBe('idle')
    expect(status.value).toBe('success')
    expect(dependentQueryFn).toHaveBeenCalledTimes(1)
    expect(dependentQueryFn).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: key2 }),
    )
  })

  it('should stop listening to changes on onScopeDispose', async () => {
    const key = createKey()
    const queryClient = useQueryClient()
    const onScopeDisposeMock = vi.mocked(onScopeDispose)
    onScopeDisposeMock.mockImplementationOnce((fn) => fn())

    const { status } = useQuery({
      queryKey: key,
      queryFn: () => sleep(0).then(() => 'Some data'),
    })

    expect(status.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(0)
    expect(queryClient.getQueryData(key)).toBe('Some data')
    expect(status.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(0)
    expect(status.value).toBe('pending')
  })

  it('should use the current value for the queryKey when refetch is called', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const keyRef = ref('key11')
    const query = useQuery({
      queryKey: [...key, keyRef],
      queryFn,
      enabled: false,
    })

    expect(queryFn).not.toHaveBeenCalled()

    await query.refetch()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        queryKey: [...key, 'key11'],
      }),
    )

    keyRef.value = 'key12'
    await query.refetch()
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(queryFn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        queryKey: [...key, 'key12'],
      }),
    )

    keyRef.value = 'key13'
    await query.state.refetch()
    expect(queryFn).toHaveBeenCalledTimes(3)
    expect(queryFn).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        queryKey: [...key, 'key13'],
      }),
    )
  })

  it.runIf(isVue3)(
    'should return deeply reactive and readonly data by default',
    async () => {
      const key = createKey()
      const { data } = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ({ nested: { count: 0 } })),
      })

      await vi.advanceTimersByTimeAsync(10)
      expect(data.value).toStrictEqual({ nested: { count: 0 } })
      expect(isReactive(data.value?.nested)).toBe(true)
      expect(isReadonly(data.value?.nested)).toBe(true)
    },
  )

  it('should return data in a shallow ref when shallow is true', async () => {
    const key = createKey()
    const { data } = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => ({ nested: { count: 0 } })),
      shallow: true,
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(data.value).toStrictEqual({ nested: { count: 0 } })
    expect(isReactive(data.value?.nested)).toBe(false)
    expect(isReadonly(data.value?.nested)).toBe(false)
  })

  it('should be `enabled` to accept getter function', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const checked = ref(false)

    useQuery({
      queryKey: key,
      queryFn,
      enabled: () => checked.value,
    })

    expect(queryFn).not.toHaveBeenCalled()

    checked.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: key }),
    )
  })

  it('should pass the query to an enabled callback instead of calling it as a getter', () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const enabled = vi.fn<
      (query: { queryKey: ReadonlyArray<unknown> }) => boolean
    >((query) => Array.isArray(query.queryKey))

    useQuery({
      queryKey: key,
      queryFn,
      enabled,
    })

    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(enabled.mock.calls.length).toBeGreaterThan(0)
    for (const call of enabled.mock.calls) {
      expect(call).toHaveLength(1)
      expect(call[0]).toStrictEqual(expect.objectContaining({ queryKey: key }))
    }
  })

  it('should allow getters for query keys', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'foo')
    const key1 = ref('key1')
    const key2 = ref('key2')

    useQuery({
      queryKey: [...key, () => key1.value, () => key2.value],
      queryFn,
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

    useQuery({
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

    useQuery({
      queryKey: () => [...key, key1.value],
      queryFn,
    })

    expect(queryFn).toHaveBeenCalledTimes(1)

    key1.value = 'key3'
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should derive data via select without changing what is cached', async () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => ['a', 'b', 'c']),
      select: (posts) => posts.length,
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 3 },
    })

    const queryClient = useQueryClient()

    expect(queryClient.getQueryData(key)).toStrictEqual(['a', 'b', 'c'])
  })

  it('should stay disabled until the dependent value is set', async () => {
    const key = createKey()
    const postId = ref<number>()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'Some data'),
    )

    const query = useQuery({
      queryKey: [...key, postId],
      queryFn,
      enabled: () => postId.value != null,
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).not.toHaveBeenCalled()
    expect(query).toMatchObject({ status: { value: 'pending' } })

    postId.value = 1
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'Some data' },
    })
  })

  it('should skip the query while a computed queryFn resolves to skipToken, and run it once defined', async () => {
    const key = createKey()
    const postId = ref<number>()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'Some data'),
    )

    const query = useQuery({
      queryKey: [...key, postId],
      queryFn: computed(() => (postId.value != null ? queryFn : skipToken)),
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).not.toHaveBeenCalled()
    expect(query).toMatchObject({ status: { value: 'pending' } })

    postId.value = 1
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'Some data' },
    })
  })

  it('should seed from initialData and skip the loading state', () => {
    const key = createKey()
    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      initialData: 'initial',
    })

    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'initial' },
    })
  })

  it('should still fetch in the background and replace initialData with the fetched value', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    const query = useQuery({
      queryKey: key,
      queryFn,
      initialData: 'initial',
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'data' },
    })
  })

  it('should keep initialData visible alongside the error when a refetch fails', async () => {
    const key = createKey()

    const query = useQuery({
      queryKey: key,
      queryFn: () =>
        sleep(10).then(() => Promise.reject(new Error('Some error'))),
      initialData: 'initial',
      retry: false,
    })

    expect(query).toMatchObject({
      status: { value: 'success' },
      data: { value: 'initial' },
      isError: { value: false },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      status: { value: 'error' },
      data: { value: 'initial' },
      isError: { value: true },
    })
  })

  it('should use placeholder data while the query loads', async () => {
    const key = createKey()

    const query = useQuery({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      placeholderData: 'placeholder',
    })

    expect(query).toMatchObject({
      data: { value: 'placeholder' },
      isSuccess: { value: true },
      isPlaceholderData: { value: true },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      data: { value: 'data' },
      isSuccess: { value: true },
      isPlaceholderData: { value: false },
    })
  })

  it('should keep the previous page visible while the next page loads with keepPreviousData', async () => {
    const key = createKey()
    const page = ref(0)
    const queryFn = vi.fn<(pageParam: number) => Promise<string>>(
      (pageParam: number) => sleep(10).then(() => `page-${pageParam}`),
    )

    const query = useQuery({
      queryKey: [...key, page],
      queryFn: () => queryFn(page.value),
      placeholderData: keepPreviousData,
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      data: { value: 'page-0' },
      isPlaceholderData: { value: false },
    })

    page.value = 1
    await vi.advanceTimersByTimeAsync(0)
    expect(query).toMatchObject({
      data: { value: 'page-0' },
      isPlaceholderData: { value: true },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(query).toMatchObject({
      data: { value: 'page-1' },
      isPlaceholderData: { value: false },
    })
  })

  describe('throwOnError', () => {
    it('should evaluate throwOnError when query is expected to throw', async () => {
      const key = createKey()
      const throwOnError =
        vi.fn<
          (
            error: Error,
            query: Query<unknown, Error, unknown, Array<string>>,
          ) => boolean
        >()
      useQuery({
        queryKey: key,
        queryFn: () =>
          sleep(0).then(() => Promise.reject(new Error('Some error'))),
        retry: false,
        throwOnError,
      })

      await vi.advanceTimersByTimeAsync(0)
      expect(throwOnError).toHaveBeenCalledTimes(1)
      expect(throwOnError).toHaveBeenCalledWith(
        Error('Some error'),
        expect.objectContaining({
          state: expect.objectContaining({ status: 'error' }),
        }),
      )
    })

    it.runIf(isVue2)(
      'should throw from error watcher when throwOnError returns true, which Vue 2 logs via console.error',
      async () => {
        const consoleErrorMock = vi
          .spyOn(console, 'error')
          .mockReturnValue(undefined)
        const key = createKey()
        const throwOnError = vi.fn<() => boolean>().mockReturnValue(true)
        useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => Promise.reject(new Error('Some error'))),
          retry: false,
          throwOnError,
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(throwOnError).toHaveBeenCalledTimes(1)
        expect(throwOnError).toHaveBeenCalledWith(
          Error('Some error'),
          expect.objectContaining({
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
        const key = createKey()
        const throwOnError = vi.fn<() => boolean>().mockReturnValue(true)
        useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => Promise.reject(new Error('Some error'))),
          retry: false,
          throwOnError,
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
            state: expect.objectContaining({ status: 'error' }),
          }),
        )
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('Some error'),
          expect.any(Promise),
        )
      },
    )
  })

  describe('outside scope warning', () => {
    it('should warn when used outside of setup function in development mode', () => {
      vi.stubEnv('NODE_ENV', 'development')
      const consoleWarnMock = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => {})

      useQuery({
        queryKey: createKey(),
        queryFn: () => sleep(0).then(() => 'data'),
      })

      expect(consoleWarnMock).toHaveBeenCalledWith(
        'vue-query composable like "useQuery()" should only be used inside a "setup()" function or a running effect scope. They might otherwise lead to memory leaks.',
      )
    })
  })

  describe('suspense', () => {
    it('should return a Promise', () => {
      const key = createKey()
      const query = useQuery({
        queryKey: key,
        queryFn: () => sleep(0).then(() => 'Some data'),
      })
      const result = query.suspense()

      expect(result).toBeInstanceOf(Promise)
    })

    it('should resolve after being enabled', async () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'Some data'),
      )
      const onResolve =
        vi.fn<(result: QueryObserverResult<string, Error>) => void>()
      const isEnabled = ref(false)
      const query = useQuery({
        queryKey: key,
        queryFn,
        enabled: isEnabled,
      })

      query.suspense().then(onResolve)
      await vi.advanceTimersByTimeAsync(10)
      expect(queryFn).not.toHaveBeenCalled()
      expect(onResolve).not.toHaveBeenCalled()

      isEnabled.value = true
      await vi.advanceTimersByTimeAsync(10)
      expect(queryFn).toHaveBeenCalledTimes(1)
      expect(onResolve).toHaveBeenCalledTimes(1)
      expect(onResolve).toHaveBeenCalledWith(
        expect.objectContaining({ data: 'Some data' }),
      )
    })

    it('should keep suspense pending while an enabled callback returns false', async () => {
      const key = createKey()
      const phase = ref('off')
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'Some data'),
      )
      const onResolve =
        vi.fn<(result: QueryObserverResult<string, Error>) => void>()
      const query = useQuery({
        queryKey: [...key, phase],
        queryFn,
        enabled: (currentQuery) => currentQuery.queryKey.at(-1) === 'on',
      })

      query.suspense().then(onResolve)
      await vi.advanceTimersByTimeAsync(10)
      expect(queryFn).not.toHaveBeenCalled()
      expect(onResolve).not.toHaveBeenCalled()

      phase.value = 'on'
      await vi.advanceTimersByTimeAsync(10)
      expect(queryFn).toHaveBeenCalledTimes(1)
      expect(onResolve).toHaveBeenCalledTimes(1)
      expect(onResolve).toHaveBeenCalledWith(
        expect.objectContaining({ data: 'Some data' }),
      )
    })

    it('should resolve immediately without refetching when the data is fresh', () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'Some data'),
      )

      const query = useQuery({
        queryKey: key,
        queryFn,
        staleTime: 10000,
        initialData: 'foo',
      })

      return query.suspense().then(() => {
        expect(queryFn).toHaveBeenCalledTimes(0)
      })
    })

    it('should not throw from suspense by default', async () => {
      const key = createKey()
      const query = useQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => Promise.reject(new Error('Some error'))),
        staleTime: 10000,
      })

      const suspensePromise = query.suspense()
      await vi.advanceTimersByTimeAsync(10)
      await expect(suspensePromise).resolves.toMatchObject({
        status: 'error',
        isError: true,
      })
    })

    it('should throw from suspense without rethrowing from the error watcher when throwOnError is true', async ({
      onTestFinished,
    }) => {
      const key = createKey()
      const throwOnError = vi.fn<() => boolean>().mockReturnValue(true)
      const query = useQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => Promise.reject(new Error('Some error'))),
        staleTime: 10000,
        throwOnError,
      })

      // A rethrow from the error watcher would be logged via console.error on
      // Vue 2 and surface as an unhandled rejection on Vue 3
      const consoleErrorMock = vi
        .spyOn(console, 'error')
        .mockReturnValue(undefined)
      const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
      process.on('unhandledRejection', unhandledRejectionFn)
      onTestFinished(() => {
        consoleErrorMock.mockRestore()
        process.off('unhandledRejection', unhandledRejectionFn)
      })

      await Promise.all([
        expect(query.suspense()).rejects.toThrow('Some error'),
        vi.advanceTimersByTimeAsync(10),
      ])
      expect(throwOnError).toHaveBeenCalledTimes(2)
      expect(throwOnError).toHaveBeenNthCalledWith(
        1,
        Error('Some error'),
        expect.objectContaining({
          state: expect.objectContaining({ status: 'error' }),
        }),
      )
      expect(throwOnError).toHaveBeenNthCalledWith(
        2,
        Error('Some error'),
        expect.objectContaining({
          state: expect.objectContaining({ status: 'error' }),
        }),
      )
      expect(consoleErrorMock).not.toHaveBeenCalled()
      expect(unhandledRejectionFn).not.toHaveBeenCalled()
    })

    it.runIf(isVue2)(
      'should throw from error watcher when a fetch started by an options change during suspense fails after suspense resolved, which Vue 2 logs via console.error',
      async ({ onTestFinished }) => {
        const key = createKey()
        const id = ref('a')
        const query = useQuery({
          queryKey: [...key, id],
          queryFn: () =>
            id.value === 'a'
              ? sleep(10).then(() => 'Some data')
              : sleep(20).then(() => Promise.reject(new Error('Some error'))),
          retry: false,
          throwOnError: true,
        })

        const consoleErrorMock = vi
          .spyOn(console, 'error')
          .mockReturnValue(undefined)
        onTestFinished(() => {
          consoleErrorMock.mockRestore()
        })

        const suspensePromise = query.suspense()
        id.value = 'b'
        await vi.advanceTimersByTimeAsync(10)
        await expect(suspensePromise).resolves.toMatchObject({
          data: 'Some data',
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(query.error.value).toStrictEqual(Error('Some error'))
        expect(consoleErrorMock).toHaveBeenCalledWith(Error('Some error'))
      },
    )

    it.runIf(isVue3)(
      'should throw from error watcher when a fetch started by an options change during suspense fails after suspense resolved, which Vue 3 surfaces as an unhandled rejection',
      async ({ onTestFinished }) => {
        const key = createKey()
        const id = ref('a')
        const query = useQuery({
          queryKey: [...key, id],
          queryFn: () =>
            id.value === 'a'
              ? sleep(10).then(() => 'Some data')
              : sleep(20).then(() => Promise.reject(new Error('Some error'))),
          retry: false,
          throwOnError: true,
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        const suspensePromise = query.suspense()
        id.value = 'b'
        await vi.advanceTimersByTimeAsync(10)
        await expect(suspensePromise).resolves.toMatchObject({
          data: 'Some data',
        })

        await vi.advanceTimersByTimeAsync(10)
        expect(query.error.value).toStrictEqual(Error('Some error'))
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('Some error'),
          expect.any(Promise),
        )
      },
    )

    it.runIf(isVue2)(
      'should throw from error watcher when a fetch started by an options change after suspense resolved fails, which Vue 2 logs via console.error',
      async ({ onTestFinished }) => {
        const key = createKey()
        const id = ref('a')
        const query = useQuery({
          queryKey: [...key, id],
          queryFn: () =>
            id.value === 'a'
              ? sleep(10).then(() => 'Some data')
              : sleep(10).then(() => Promise.reject(new Error('Some error'))),
          retry: false,
          throwOnError: true,
        })

        const consoleErrorMock = vi
          .spyOn(console, 'error')
          .mockReturnValue(undefined)
        onTestFinished(() => {
          consoleErrorMock.mockRestore()
        })

        const suspensePromise = query.suspense()
        await vi.advanceTimersByTimeAsync(10)
        await expect(suspensePromise).resolves.toMatchObject({
          data: 'Some data',
        })

        id.value = 'b'
        await vi.advanceTimersByTimeAsync(10)
        expect(query.error.value).toStrictEqual(Error('Some error'))
        expect(consoleErrorMock).toHaveBeenCalledWith(Error('Some error'))
      },
    )

    it.runIf(isVue3)(
      'should throw from error watcher when a fetch started by an options change after suspense resolved fails, which Vue 3 surfaces as an unhandled rejection',
      async ({ onTestFinished }) => {
        const key = createKey()
        const id = ref('a')
        const query = useQuery({
          queryKey: [...key, id],
          queryFn: () =>
            id.value === 'a'
              ? sleep(10).then(() => 'Some data')
              : sleep(10).then(() => Promise.reject(new Error('Some error'))),
          retry: false,
          throwOnError: true,
        })

        const unhandledRejectionFn = vi.fn<NodeJS.UnhandledRejectionListener>()
        process.on('unhandledRejection', unhandledRejectionFn)
        onTestFinished(() => {
          process.off('unhandledRejection', unhandledRejectionFn)
        })

        const suspensePromise = query.suspense()
        await vi.advanceTimersByTimeAsync(10)
        await expect(suspensePromise).resolves.toMatchObject({
          data: 'Some data',
        })

        id.value = 'b'
        await vi.advanceTimersByTimeAsync(10)
        expect(query.error.value).toStrictEqual(Error('Some error'))
        expect(unhandledRejectionFn).toHaveBeenCalledTimes(1)
        expect(unhandledRejectionFn).toHaveBeenCalledWith(
          Error('Some error'),
          expect.any(Promise),
        )
      },
    )

    it('should release suspense when setQueryData is called while fetch is in-flight', async () => {
      const key = createKey()

      const query = useQuery({
        queryKey: key,
        queryFn: () => sleep(10000).then(() => 'fetched'),
      })

      const suspensePromise = query.suspense()

      const queryClient = useQueryClient()
      queryClient.setQueryData(key, 'manual data')

      await vi.advanceTimersByTimeAsync(0)
      const result = await suspensePromise
      expect(result.data).toBe('manual data')
    })

    it('should release suspense when streamedQuery receives first chunk', async () => {
      const key = createKey()

      async function* numberGenerator() {
        await sleep(10)
        yield 'chunk1'
        await sleep(10)
        yield 'chunk2'
      }

      const query = useQuery({
        queryKey: key,
        queryFn: experimental_streamedQuery({
          streamFn: () => numberGenerator(),
        }),
      })

      const suspensePromise = query.suspense()
      await vi.advanceTimersByTimeAsync(10)
      const result = await suspensePromise
      expect(result.data).toStrictEqual(['chunk1'])
    })
  })
})
