import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import {
  CancelledError,
  InfiniteQueryObserver,
  Query,
  QueryCache,
  QueryClient,
  QueryObserver,
  defaultQueryFn,
  dehydrate,
  focusManager,
  hashKey,
  hydrate,
  noop,
  onlineManager,
} from '@tanstack/query-core'
import {
  createKey,
  mockVisibilityState,
  sleep,
} from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockOnlineManagerIsOnline, setIsServer } from './utils'
import type {
  PersistedFetch,
  QueryCacheNotifyEvent,
  QueryFunction,
  QueryFunctionContext,
  QueryKey,
  QueryObserverOptions,
  QueryObserverResult,
} from '@tanstack/query-core'

describe('query', () => {
  let queryClient: QueryClient
  let queryCache: QueryCache

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    queryCache = queryClient.getQueryCache()
    queryClient.mount()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it('should not let a cancelled retry pause its replacement fetch', async () => {
    const key = createKey()
    const initial = queryClient.query({
      queryKey: key,
      queryFn: () => Promise.reject(new Error('synthetic failure')),
      retry: 1,
      retryDelay: 100,
    })
    initial.catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    await queryClient.cancelQueries({ queryKey: key })
    focusManager.setFocused(false)
    try {
      const replacement = queryClient.query({
        queryKey: key,
        queryFn: () => sleep(200).then(() => 'fresh'),
      })
      await vi.advanceTimersByTimeAsync(100)
      const fetchStatus = queryClient.getQueryState(key)?.fetchStatus
      await vi.advanceTimersByTimeAsync(100)
      await expect(replacement).resolves.toBe('fresh')
      expect(fetchStatus).toBe('fetching')
    } finally {
      focusManager.setFocused(undefined)
    }
  })

  it.each([undefined, 'manual'])(
    'should revert a replacement refetch after the first fetch writes to the cache (manual update: %s)',
    async (manualUpdate) => {
      const queryKey = createKey()
      const firstResult = Promise.resolve('first')
      const secondResult = Promise.withResolvers<string>()
      const observer = new QueryObserver(queryClient, {
        queryKey,
        initialData: 'initial',
        queryFn: vi
          .fn<() => Promise<string>>()
          .mockReturnValueOnce(firstResult)
          .mockReturnValueOnce(secondResult.promise),
        retry: 1,
        retryDelay: 100,
      })

      const first = observer.refetch()
      // Start the replacement after the first request resolves but before it writes to the cache.
      await firstResult
      const replacement = observer.refetch()
      await first

      // An undefined update leaves the cache untouched.
      queryClient.setQueryData(queryKey, manualUpdate)
      secondResult.reject(new Error('transient'))
      await vi.advanceTimersByTimeAsync(0)
      expect(queryClient.getQueryState(queryKey)?.fetchFailureCount).toBe(1)

      await queryClient.cancelQueries({ queryKey })
      await expect(replacement).resolves.toMatchObject({
        data: manualUpdate ?? 'initial',
        failureCount: 0,
        failureReason: null,
        fetchStatus: 'idle',
      })
    },
  )

  it('should collect a cancelled query after its retry delay expires', async () => {
    const key = createKey()
    const initial = queryClient.query({
      queryKey: key,
      queryFn: () => Promise.reject(new Error('synthetic failure')),
      retry: 1,
      retryDelay: 100,
      gcTime: 200,
    })
    initial.catch(noop)
    await vi.advanceTimersByTimeAsync(0)
    await queryClient.cancelQueries({ queryKey: key })
    focusManager.setFocused(false)
    try {
      await vi.advanceTimersByTimeAsync(250)
      expect(queryClient.getQueryState(key)).toBeUndefined()
    } finally {
      focusManager.setFocused(undefined)
    }
  })

  it('should use the garbage collection time of the options that were applied last', async () => {
    const key = createKey()

    await queryClient.query({
      queryKey: key,
      queryFn: () => 'data',
      gcTime: 100,
    })
    await queryClient.query({
      queryKey: key,
      queryFn: () => 'data',
      gcTime: 200,
    })
    await queryClient.query({
      queryKey: key,
      queryFn: () => 'data',
      gcTime: 10,
    })

    await vi.advanceTimersByTimeAsync(9)
    expect(queryCache.find({ queryKey: key })).toBeDefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()
  })

  it('should wait for the whole garbage collection time after the last observer has left', async () => {
    const key = createKey()
    queryClient.setQueryDefaults(key, { gcTime: 10 })
    queryClient.setQueryData(key, 'data')
    await vi.advanceTimersByTimeAsync(5)

    const unsubscribe = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      staleTime: Infinity,
    }).subscribe(noop)
    await vi.advanceTimersByTimeAsync(20)
    expect(queryClient.getQueryData(key)).toBe('data')

    unsubscribe()
    await vi.advanceTimersByTimeAsync(9)
    expect(queryClient.getQueryData(key)).toBe('data')
    await vi.advanceTimersByTimeAsync(1)
    expect(queryClient.getQueryData(key)).toBeUndefined()
  })

  // Zone.js counts pending timers, so an Angular app would not become stable
  it('should have no garbage collection timer while the query is observed', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')
    expect(vi.getTimerCount()).toBe(1)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      staleTime: Infinity,
    })
    const unsubscribe = observer.subscribe(noop)
    expect(vi.getTimerCount()).toBe(0)

    await observer.refetch()
    expect(vi.getTimerCount()).toBe(0)

    unsubscribe()
    expect(vi.getTimerCount()).toBe(1)
  })

  it('should not keep an infinite garbage collection time when later options set a finite one', async () => {
    const key = createKey()
    const firstObserver = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      gcTime: Infinity,
    })
    const unsubscribeFirst = firstObserver.subscribe(noop)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribeFirst()

    const secondObserver = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      gcTime: 10,
    })
    const unsubscribeSecond = secondObserver.subscribe(noop)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribeSecond()

    await vi.advanceTimersByTimeAsync(9)
    expect(queryCache.find({ queryKey: key })).toBeDefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()
  })

  it('should continue retry after focus regain and resolve all promises', async () => {
    const key = createKey()

    // make page unfocused
    const visibilityMock = mockVisibilityState('hidden')

    let count = 0
    let result

    const promise = queryClient.query({
      queryKey: key,
      queryFn: () => {
        count++

        if (count === 3) {
          return `data${count}`
        }

        throw new Error(`error${count}`)
      },
      retry: 3,
      retryDelay: 1,
    })

    promise.then((data) => {
      result = data
    })

    // Check if we do not have a result
    expect(result).toBeUndefined()

    // Check if the query is really paused
    await vi.advanceTimersByTimeAsync(50)
    expect(result).toBeUndefined()

    // Reset visibilityState to original value
    visibilityMock.mockRestore()
    window.dispatchEvent(new Event('visibilitychange'))

    // There should not be a result yet
    expect(result).toBeUndefined()

    // By now we should have a value
    await vi.advanceTimersByTimeAsync(50)
    expect(result).toBe('data3')
  })

  it('should continue retry after reconnect and resolve all promises', async () => {
    const key = createKey()

    const onlineMock = mockOnlineManagerIsOnline(false)

    let count = 0
    let result

    const promise = queryClient.query({
      queryKey: key,
      queryFn: () => {
        count++

        if (count === 3) {
          return `data${count}`
        }

        throw new Error(`error${count}`)
      },
      retry: 3,
      retryDelay: 1,
    })

    promise.then((data) => {
      result = data
    })

    // Check if we do not have a result
    expect(result).toBeUndefined()

    // Check if the query is really paused
    await vi.advanceTimersByTimeAsync(1)
    expect(result).toBeUndefined()

    // Reset navigator to original value
    onlineMock.mockReturnValue(true)
    // trigger online event
    queryClient.getQueryCache().onOnline()

    // There should not be a result yet
    expect(result).toBeUndefined()

    // Promise should eventually be resolved
    await vi.advanceTimersByTimeAsync(2)
    expect(result).toBe('data3')
  })

  it('should throw a CancelledError when a paused query is cancelled', async () => {
    const key = createKey()

    // make page unfocused
    mockVisibilityState('hidden')
    let count = 0

    const promise = queryClient.query({
      queryKey: key,
      queryFn: (): Promise<unknown> => {
        count++
        throw new Error(`error${count}`)
      },
      retry: 3,
      retryDelay: 1,
    })

    const query = queryCache.find({ queryKey: key })!

    // Check if the query is really paused
    await vi.advanceTimersByTimeAsync(50)
    expect(query.state.fetchStatus).toBe('paused')

    // Cancel query
    query.cancel()

    // Check if the error is set to the cancelled error
    await expect(promise).rejects.toBeInstanceOf(CancelledError)
  })

  it('should not continue a paused fetch that is cancelled right after the app is back online', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'data')
    onlineManager.setOnline(false)
    queryClient.query({ queryKey: key, queryFn }).catch(noop)
    const query = queryCache.find({ queryKey: key })!
    expect(query.state.fetchStatus).toBe('paused')

    onlineManager.setOnline(true)
    query.continue()
    query.cancel()
    await vi.advanceTimersByTimeAsync(0)

    expect(query.state.fetchStatus).toBe('idle')
    expect(queryFn).not.toHaveBeenCalled()
  })

  it('should continue a fetch that was paused while the online state was unknown', async () => {
    const key = createKey()
    // Like `isConnected` of NetInfo in React Native
    onlineManager.setOnline(null as unknown as boolean)
    const promise = queryClient.query({ queryKey: key, queryFn: () => 'data' })
    expect(queryCache.find({ queryKey: key })!.state.fetchStatus).toBe('paused')

    onlineManager.setOnline(true)

    await expect(promise).resolves.toBe('data')
  })

  it.each([
    ['online', 'paused'],
    ['always', 'fetching'],
    ['offlineFirst', 'fetching'],
  ] as const)(
    'should start with networkMode %s as %s if the app is offline',
    async (networkMode, fetchStatus) => {
      onlineManager.setOnline(false)
      const promise = queryClient.query({
        queryKey: createKey(),
        queryFn: () => 'data',
        networkMode,
      })
      const states = queryCache.getAll().map((query) => query.state.fetchStatus)
      onlineManager.setOnline(true)

      expect(states).toStrictEqual([fetchStatus])
      await expect(promise).resolves.toBe('data')
    },
  )

  it('should cancel a paused initial fetch when the last observer unsubscribes', async () => {
    const key = createKey()
    const onlineMock = mockOnlineManagerIsOnline(false)
    let count = 0

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: async ({ signal: _signal }) => {
        count++
        await sleep(10)
        return `data${count}`
      },
    })

    const unsubscribe = observer.subscribe(() => undefined)
    const query = queryCache.find({ queryKey: key })!

    expect(query.state).toMatchObject({
      fetchStatus: 'paused',
      status: 'pending',
    })

    unsubscribe()
    expect(query.state).toMatchObject({
      fetchStatus: 'idle',
      status: 'pending',
    })

    onlineMock.mockReturnValue(true)
    queryClient.getQueryCache().onOnline()

    await vi.advanceTimersByTimeAsync(11)
    expect(query.state).toMatchObject({
      fetchStatus: 'idle',
      status: 'pending',
    })
    expect(count).toBe(0)
  })

  it('should not throw a CancelledError when query is in progress and the last observer unsubscribes when AbortSignal is consumed', async () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(100)
    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')

    const promise = queryClient.query({
      queryKey: key,
      queryFn: ({ signal }) => sleep(100).then(() => 'data2' + String(signal)),
    })

    // Ensure the fetch is in progress
    await vi.advanceTimersByTimeAsync(10)

    // Unsubscribe while fetch is in progress
    unsubscribe()
    // await queryClient.cancelQueries()

    await vi.advanceTimersByTimeAsync(90)

    // Fetch should complete successfully without throwing a CancelledError
    await expect(promise).resolves.toBe('data')

    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')
  })

  it('should provide context to queryFn', () => {
    const key = createKey()

    const queryFn = vi
      .fn<
        (
          context: QueryFunctionContext<ReturnType<typeof createKey>>,
        ) => Promise<'data'>
      >()
      .mockResolvedValue('data')

    void queryClient.query({ queryKey: key, queryFn }).catch(noop)
    expect(queryFn).toHaveBeenCalledTimes(1)
    const args = queryFn.mock.calls[0]![0]
    expect(args.pageParam).toBeUndefined()
    expect(args.queryKey).toStrictEqual(key)
    expect(args.signal).toBeInstanceOf(AbortSignal)
    expect(args.client).toBe(queryClient)
  })

  it('should keep a replacement fetch when the replaced fetch reads its signal late', async () => {
    const queryKey = createKey()
    const result = Promise.withResolvers<string>()
    const queryFn = vi
      .fn<QueryFunction<string>>()
      .mockResolvedValueOnce('first')
      .mockReturnValueOnce(result.promise)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      queryFn,
      initialData: 'initial',
    })
    const unsubscribe = observer.subscribe(noop)
    const replacement = observer.refetch()

    expect(queryFn.mock.calls[0]![0].signal.aborted).toBe(true)
    unsubscribe()

    result.resolve('replacement')
    await replacement
    expect(queryClient.getQueryData(queryKey)).toBe('replacement')
  })

  it('should keep an infinite refetch when only the previous fetch read its signal', async () => {
    const queryKey = createKey()
    const observer = new InfiniteQueryObserver(queryClient, {
      queryKey,
      queryFn: vi
        .fn<(context: { signal: AbortSignal }) => string>()
        .mockImplementationOnce(({ signal: _signal }) => 'first')
        .mockReturnValue('updated'),
      initialPageParam: 1,
      getNextPageParam: () => undefined,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(0)

    const refetch = observer.refetch()
    unsubscribe()
    await refetch

    expect(queryClient.getQueryData(queryKey)).toStrictEqual({
      pages: ['updated'],
      pageParams: [1],
    })
  })

  it('should resume a paused refetch when only the previous fetch read its signal', async () => {
    const queryKey = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey,
      queryFn: vi
        .fn<QueryFunction<string>>()
        .mockImplementationOnce(({ signal: _signal }) => 'first')
        .mockReturnValue('updated'),
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(0)

    onlineManager.setOnline(false)
    try {
      void observer.refetch()
      unsubscribe()
      expect(queryClient.getQueryState(queryKey)?.fetchStatus).toBe('paused')
    } finally {
      onlineManager.setOnline(true)
    }

    await vi.advanceTimersByTimeAsync(0)
    expect(queryClient.getQueryData(queryKey)).toBe('updated')
  })

  it('should abort a signal that is read for the first time after a cancellation', async () => {
    const key = createKey()
    const queryFn = vi.fn<(context: QueryFunctionContext) => Promise<string>>(
      () => sleep(10).then(() => 'data'),
    )

    const promise = queryClient.query({ queryKey: key, queryFn })
    promise.catch(noop)
    await queryClient.cancelQueries({ queryKey: key })

    expect(queryFn.mock.calls[0]![0].signal.aborted).toBe(true)
    await expect(promise).rejects.toBeInstanceOf(CancelledError)
  })

  it.each(['pause', 'continue'] as const)(
    'should not run a fetch that a cache listener cancels on "%s"',
    async (type) => {
      const key = createKey()
      const onlineMock = mockOnlineManagerIsOnline(false)
      const queryFn = vi.fn<() => string>(() => 'data')
      const unsubscribe = queryCache.subscribe((event) => {
        if (event.type === 'updated' && event.action.type === type) {
          event.query.cancel().catch(noop)
        }
      })

      const promise = queryClient.query({ queryKey: key, queryFn })
      promise.catch(noop)
      await vi.advanceTimersByTimeAsync(0)
      onlineMock.mockReturnValue(true)
      queryCache.onOnline()
      await vi.advanceTimersByTimeAsync(0)

      expect(queryFn).not.toHaveBeenCalled()
      await expect(promise).rejects.toBeInstanceOf(CancelledError)

      unsubscribe()
      onlineMock.mockRestore()
    },
  )

  it('should not retry a fetch that a cache listener cancels when the retry pauses', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      Promise.reject(new Error('failed')),
    )
    const unsubscribe = queryCache.subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'pause') {
        event.query.cancel().catch(noop)
      }
    })

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 3,
      retryDelay: 10,
    })
    promise.catch(noop)
    await vi.advanceTimersByTimeAsync(5)
    const onlineMock = mockOnlineManagerIsOnline(false)
    await vi.advanceTimersByTimeAsync(100)

    expect(queryFn).toHaveBeenCalledTimes(1)
    await expect(promise).rejects.toBeInstanceOf(CancelledError)

    unsubscribe()
    onlineMock.mockRestore()
  })

  it('should reject its promise with the CancelledError after a cancellation', async () => {
    const key = createKey()
    void queryClient
      .query({ queryKey: key, queryFn: () => sleep(10).then(() => 'data') })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!

    void query.cancel()

    await expect(query.promise).rejects.toBeInstanceOf(CancelledError)
  })

  it('should fail when the query function rejects with the CancelledError of another query', async () => {
    const key = createKey()
    const innerKey = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () =>
        queryClient.query({
          queryKey: innerKey,
          queryFn: () => sleep(100).then(() => 'data'),
        }),
      retry: false,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(10)

    await queryClient.cancelQueries({ queryKey: innerKey })
    await vi.advanceTimersByTimeAsync(0)

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
      error: expect.any(CancelledError),
    })

    unsubscribe()
  })

  it('should fail when the query function rejects without a reason', async () => {
    const key = createKey()
    const promise = queryClient.query({
      queryKey: key,
      // oxlint-disable-next-line typescript/prefer-promise-reject-errors
      queryFn: () => Promise.reject(),
    })

    await expect(promise).rejects.toBeUndefined()
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
    })
  })

  it('should continue if cancellation is not supported and signal is not consumed', async () => {
    const key = createKey()

    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    // Subscribe and unsubscribe to simulate cancellation because the last observer unsubscribed
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    unsubscribe()
    await vi.advanceTimersByTimeAsync(90)

    const query = queryCache.find({ queryKey: key })!

    expect(query.state).toMatchObject({
      data: 'data',
      status: 'success',
      dataUpdateCount: 1,
    })
  })

  it('should not continue when last observer unsubscribed if the signal was consumed', async () => {
    const key = createKey()

    void queryClient
      .query({
        queryKey: key,
        queryFn: ({ signal }) =>
          sleep(100).then(() => (signal.aborted ? 'aborted' : 'data')),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    // Subscribe and unsubscribe to simulate cancellation because the last observer unsubscribed
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    unsubscribe()
    await vi.advanceTimersByTimeAsync(90)

    const query = queryCache.find({ queryKey: key })!

    expect(query.state).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'idle',
    })
  })

  it('should continue when one of two observers unsubscribed even if the signal was consumed', async () => {
    const key = createKey()
    const options = {
      queryKey: key,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        sleep(100).then(() => (signal.aborted ? 'aborted' : 'data')),
    }
    const unsubscribe = new QueryObserver(queryClient, options).subscribe(noop)
    new QueryObserver(queryClient, options).subscribe(noop)
    await vi.advanceTimersByTimeAsync(10)

    unsubscribe()
    await vi.advanceTimersByTimeAsync(90)

    expect(queryClient.getQueryData(key)).toBe('data')
  })

  it('should provide an AbortSignal to the queryFn that provides info about the cancellation state', async () => {
    const key = createKey()

    const queryFn =
      vi.fn<
        (
          context: QueryFunctionContext<ReturnType<typeof createKey>>,
        ) => Promise<unknown>
      >()
    const onAbort = vi.fn<(event: Event) => void>()
    const abortListener = vi.fn<(event: Event) => void>()
    let error

    queryFn.mockImplementation(async ({ signal }) => {
      signal.onabort = onAbort
      signal.addEventListener('abort', abortListener)
      await sleep(10)
      signal.onabort = null
      signal.removeEventListener('abort', abortListener)
      throw new Error()
    })

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 3,
      retryDelay: 10,
    })

    promise.catch((e) => {
      error = e
    })

    const query = queryCache.find({ queryKey: key })!

    expect(queryFn).toHaveBeenCalledTimes(1)

    const signal = queryFn.mock.calls[0]![0].signal
    expect(signal.aborted).toBe(false)
    expect(onAbort).not.toHaveBeenCalled()
    expect(abortListener).not.toHaveBeenCalled()

    query.cancel()
    await vi.advanceTimersByTimeAsync(100)
    expect(signal.aborted).toBe(true)
    expect(onAbort).toHaveBeenCalledTimes(1)
    expect(abortListener).toHaveBeenCalledTimes(1)
    expect(error).toBeInstanceOf(CancelledError)
  })

  it('should not continue if explicitly cancelled', async () => {
    const key = createKey()

    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>()

    queryFn.mockImplementation(async () => {
      await sleep(10)
      throw new Error()
    })

    let error

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 3,
      retryDelay: 10,
    })

    promise.catch((e) => {
      error = e
    })

    const query = queryCache.find({ queryKey: key })!
    query.cancel()
    await vi.advanceTimersByTimeAsync(100)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(error).toBeInstanceOf(CancelledError)
  })

  it('should not error if reset while pending', async () => {
    const key = createKey()

    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>()

    queryFn.mockImplementation(async () => {
      await sleep(10)
      throw new Error()
    })

    let error

    queryClient
      .query({
        queryKey: key,
        queryFn,
        retry: 3,
        retryDelay: 10,
      })
      .catch((e) => {
        error = e
      })

    // Ensure the query is pending
    const query = queryCache.find({ queryKey: key })!
    expect(query.state.status).toBe('pending')

    // Reset the query while it is pending
    query.reset()
    await vi.advanceTimersByTimeAsync(100)

    // The query should
    expect(queryFn).toHaveBeenCalledTimes(1) // have been called,
    expect(query.state.error).toBeNull() // not have an error, and
    expect(query.state.fetchStatus).toBe('idle') // not be loading any longer
    expect(query.state.data).toBeUndefined() // have no data

    // the call to query must reject
    // because it was reset and not reverted
    // so it would resolve with undefined otherwise
    expect(error).toBeInstanceOf(CancelledError)
  })

  it('should reset to default state when created from hydration', async () => {
    const key = createKey()
    const client = new QueryClient()
    await client
      .query({
        queryKey: key,
        queryFn: () => Promise.resolve('string'),
      })
      .catch(noop)

    const dehydrated = dehydrate(client)

    const hydrationClient = new QueryClient()
    hydrate(hydrationClient, dehydrated)
    expect(hydrationClient.getQueryData(key)).toBe('string')

    const query = hydrationClient.getQueryCache().find({ queryKey: key })
    query?.reset()

    expect(hydrationClient.getQueryData(key)).toBeUndefined()
  })

  it('should be able to refetch a cancelled query', async () => {
    const key = createKey()

    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>(() =>
      sleep(50).then(() => 'data'),
    )

    void queryClient.query({ queryKey: key, queryFn }).catch(noop)
    const query = queryCache.find({ queryKey: key })!
    await vi.advanceTimersByTimeAsync(10)
    query.cancel()
    await vi.advanceTimersByTimeAsync(100)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(query.state.error).toBeInstanceOf(CancelledError)

    const result = query.fetch()
    await vi.advanceTimersByTimeAsync(50)
    await expect(result).resolves.toBe('data')
    expect(query.state.error).toBeNull()
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should restore the error when the refetch of a failed query is cancelled', async () => {
    const key = createKey()
    await expect(
      queryClient.query({
        queryKey: key,
        queryFn: () => Promise.reject(new Error('first')),
      }),
    ).rejects.toThrow('first')
    const query = queryCache.find({ queryKey: key })!
    const failedState = query.state
    expect(failedState).toMatchObject({ status: 'error', fetchFailureCount: 1 })

    query.fetch({ queryKey: key, queryFn: () => sleep(10) }).catch(noop)
    expect(query.state).toMatchObject({
      status: 'pending',
      error: null,
      fetchFailureCount: 0,
      fetchFailureReason: null,
    })

    await queryClient.cancelQueries({ queryKey: key })
    expect(query.state).toStrictEqual(failedState)
  })

  it('should still restore the state when a listener removes the last observer during the cancellation', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'new data'),
      enabled: false,
    })
    const unsubscribe = observer.subscribe(noop)
    const refetch = observer.refetch({ throwOnError: true })
    queryCache.subscribe(unsubscribe)

    await queryClient.cancelQueries({ queryKey: key })

    await expect(refetch).resolves.toMatchObject({ data: 'data' })
    expect(observer.getCurrentQuery().state.status).toBe('success')
  })

  it('should keep the retry count when an observer rejoins a fetch', async () => {
    const queryFn = vi.fn<() => Promise<never>>(() =>
      Promise.reject(new Error('fail')),
    )
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn,
      retry: 2,
      retryDelay: 10,
    })

    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(5)
    unsubscribe()
    observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(100)

    expect(queryFn).toHaveBeenCalledTimes(3)
  })

  it('should keep retrying queryClient.query when an observer joins and leaves', async () => {
    const options = {
      queryKey: createKey(),
      queryFn: vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(new Error('failed'))
        .mockResolvedValue('data'),
      retry: 1,
      retryDelay: 10,
    }
    const promise = queryClient.query(options)
    const observer = new QueryObserver(queryClient, options)
    const unsubscribe = observer.subscribe(noop)
    unsubscribe()

    await vi.advanceTimersByTimeAsync(10)
    await expect(promise).resolves.toBe('data')
    expect(options.queryFn).toHaveBeenCalledTimes(2)
  })

  it('should resume a paused retry after the last observer leaves', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValue('data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      retry: 1,
      retryDelay: 10,
    })
    const unsubscribe = observer.subscribe(noop)
    onlineManager.setOnline(false)
    try {
      await vi.advanceTimersByTimeAsync(10)
      expect(observer.getCurrentQuery().state.fetchStatus).toBe('paused')
      unsubscribe()
    } finally {
      onlineManager.setOnline(true)
    }

    await vi.advanceTimersByTimeAsync(0)
    expect(queryClient.getQueryData(key)).toBe('data')
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['offline', (value: boolean) => onlineManager.setOnline(value)],
    ['in the background', (value: boolean) => focusManager.setFocused(value)],
  ] as const)(
    'should keep its data when the last observer leaves before a retry and the app is %s',
    async (_, setAvailable) => {
      const key = createKey()
      queryClient.setQueryData(key, 'data')
      const queryFn = vi
        .fn<() => Promise<string>>(() => Promise.resolve('new data'))
        .mockRejectedValueOnce(new Error('failed'))
        .mockRejectedValueOnce(new Error('failed'))
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn,
        retry: 2,
        retryDelay: 10,
      })
      const query = observer.getCurrentQuery()

      const unsubscribe = observer.subscribe(noop)
      await vi.advanceTimersByTimeAsync(5)
      setAvailable(false)
      unsubscribe()
      await vi.advanceTimersByTimeAsync(10)
      expect(query.state).toMatchObject({
        data: 'data',
        status: 'success',
        fetchStatus: 'paused',
      })

      setAvailable(true)
      await vi.advanceTimersByTimeAsync(10)
      expect(queryFn).toHaveBeenCalledTimes(3)
      expect(query.state).toMatchObject({
        data: 'new data',
        status: 'success',
        fetchStatus: 'idle',
      })
      focusManager.setFocused(undefined)
    },
  )

  it('should retry until the query function succeeds when "retry" is true', async () => {
    let count = 0
    const promise = queryClient.query({
      queryKey: createKey(),
      queryFn: () => (++count < 6 ? Promise.reject(new Error('fail')) : 'data'),
      retry: true,
      retryDelay: 1,
    })
    await vi.advanceTimersByTimeAsync(10)

    await expect(promise).resolves.toBe('data')
    expect(count).toBe(6)
  })

  it.each([
    ['the window gets focus', focusManager.setFocused.bind(focusManager)],
    ['the network is back', onlineManager.setOnline.bind(onlineManager)],
  ])('should not restart a running refetch when %s', async (_, set) => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(10)

    void observer.refetch()
    set(false)
    set(true)
    await vi.advanceTimersByTimeAsync(5)
    expect(queryFn).toHaveBeenCalledTimes(2)

    unsubscribe()
    focusManager.setFocused(undefined)
  })

  it('should not have any effect when cancelling a resolved query', async () => {
    const key = createKey()
    await queryClient
      .query({
        queryKey: key,
        queryFn: () => 'data',
      })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!
    query.cancel()
    await vi.advanceTimersByTimeAsync(10)
    expect(query.state.data).toBe('data')
  })

  it('should not have any effect when cancelling a rejected query', async () => {
    const key = createKey()
    const error = new Error('error')

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => Promise.reject(error),
      })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!
    query.cancel()
    await vi.advanceTimersByTimeAsync(10)
    expect(query.state.error).toBe(error)
    expect(query.state.error).not.toBeInstanceOf(CancelledError)
  })

  it('should release the retryer once its fetch has settled', async () => {
    const key = createKey()
    let refetch: Promise<unknown> | undefined
    const testCache = new QueryCache({
      onSuccess: (_data, query) => {
        refetch ??= query.fetch()
      },
    })
    const testClient = new QueryClient({ queryCache: testCache })

    const prefetch = testClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
      })
      .catch(noop)
    const query = testCache.find({ queryKey: key })!
    const firstPromise = query.promise
    expect(firstPromise).toBeDefined()
    await vi.advanceTimersByTimeAsync(10)
    await prefetch
    expect(query.promise).toBeDefined()
    expect(query.promise).not.toBe(firstPromise)
    await vi.advanceTimersByTimeAsync(10)
    await refetch
    expect(query.state.data).toBe('data')
    expect(query.promise).toBeUndefined()
  })

  it('should keep the previous query status when refetching', async () => {
    const key = createKey()

    await queryClient
      .query({ queryKey: key, queryFn: () => 'data' })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!
    expect(query.state.status).toBe('success')

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => Promise.reject<string>('reject'),
        retry: false,
      })
      .catch(noop)
    expect(query.state.status).toBe('error')

    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => Promise.reject<unknown>('reject')),
        retry: false,
      })
      .catch(noop)
    expect(query.state.status).toBe('error')
    await vi.advanceTimersByTimeAsync(10)
    expect(query.state.status).toBe('error')
  })

  it('should remove queries with gcTime 0 immediately after unsubscribing', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => {
        count++
        return 'data'
      },
      gcTime: 0,
      staleTime: Infinity,
    })
    const unsubscribe1 = observer.subscribe(() => undefined)
    unsubscribe1()
    await vi.advanceTimersByTimeAsync(0)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()

    const unsubscribe2 = observer.subscribe(() => undefined)
    unsubscribe2()
    await vi.advanceTimersByTimeAsync(0)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()
    expect(count).toBe(1)
  })

  it('should be garbage collected when unsubscribed to', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      gcTime: 0,
    })

    expect(queryCache.find({ queryKey: key })?.state.status).toBe('pending')

    const unsubscribe = observer.subscribe(() => undefined)
    expect(queryCache.find({ queryKey: key })?.state.status).toBe('pending')

    unsubscribe()
    await vi.advanceTimersByTimeAsync(0)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()
  })

  it('should be garbage collected later when unsubscribed and query is fetching', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(20).then(() => 'data'),
      gcTime: 10,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(20)
    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')

    observer.refetch()
    unsubscribe()
    // unsubscribe should not remove even though gcTime has elapsed b/c query is still fetching
    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')
    // should be removed after an additional staleTime wait
    await vi.advanceTimersByTimeAsync(30)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()
  })

  it('should not be garbage collected unless there are no subscribers', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      gcTime: 0,
    })

    expect(queryCache.find({ queryKey: key })?.state.status).toBe('pending')

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(100)
    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')

    unsubscribe()
    await vi.advanceTimersByTimeAsync(100)
    expect(queryCache.find({ queryKey: key })).toBeUndefined()

    queryClient.setQueryData(key, 'data')
    await vi.advanceTimersByTimeAsync(100)
    expect(queryCache.find({ queryKey: key })?.state.data).toBe('data')
  })

  it('should return proper count of observers', () => {
    const key = createKey()
    const options = { queryKey: key, queryFn: () => 'data' }
    const observer = new QueryObserver(queryClient, options)
    const observer2 = new QueryObserver(queryClient, options)
    const observer3 = new QueryObserver(queryClient, options)
    const query = queryCache.find({ queryKey: key })

    expect(query?.getObserversCount()).toBe(0)

    const unsubscribe1 = observer.subscribe(() => undefined)
    const unsubscribe2 = observer2.subscribe(() => undefined)
    const unsubscribe3 = observer3.subscribe(() => undefined)
    expect(query?.getObserversCount()).toBe(3)

    unsubscribe3()
    expect(query?.getObserversCount()).toBe(2)

    unsubscribe2()
    expect(query?.getObserversCount()).toBe(1)

    unsubscribe1()
    expect(query?.getObserversCount()).toBe(0)
  })

  it('should store meta object in query', async () => {
    const meta = {
      it: 'works',
    }

    const key = createKey()

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => 'data',
        meta,
      })
      .catch(noop)

    const query = queryCache.find({ queryKey: key })!

    expect(query.meta).toBe(meta)
    expect(query.options.meta).toBe(meta)
  })

  it('should update meta object on change', async () => {
    const meta = {
      it: 'works',
    }

    const key = createKey()
    const queryFn = () => 'data'

    await queryClient.query({ queryKey: key, queryFn, meta }).catch(noop)

    await queryClient
      .query({ queryKey: key, queryFn, meta: undefined })
      .catch(noop)

    const query = queryCache.find({ queryKey: key })!

    expect(query.meta).toBeUndefined()
    expect(query.options.meta).toBeUndefined()
  })

  it('should use default meta', async () => {
    const meta = {
      it: 'works',
    }

    const key = createKey()
    const queryFn = () => 'data'

    queryClient.setQueryDefaults(key, { meta })

    await queryClient.query({ queryKey: key, queryFn }).catch(noop)

    const query = queryCache.find({ queryKey: key })!

    expect(query.meta).toBe(meta)
  })

  it('should provide meta object inside query function', async () => {
    const meta = {
      it: 'works',
    }

    const queryFn = vi.fn<() => string>(() => 'data')

    const key = createKey()

    await queryClient.query({ queryKey: key, queryFn, meta }).catch(noop)
    expect(queryFn).toHaveBeenCalledWith(
      expect.objectContaining({
        meta,
      }),
    )
  })

  it('should refetch the observer when online method is called', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
    })

    const refetchSpy = vi.spyOn(observer, 'refetch')
    const unsubscribe = observer.subscribe(() => undefined)
    queryCache.onOnline()

    // Should refetch the observer
    expect(refetchSpy).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('should not add an existing observer', async () => {
    const key = createKey()

    await queryClient
      .query({ queryKey: key, queryFn: () => 'data' })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!
    expect(query.getObserversCount()).toBe(0)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
    })

    expect(query.getObserversCount()).toBe(0)

    query.addObserver(observer)
    expect(query.getObserversCount()).toBe(1)

    query.addObserver(observer)
    expect(query.getObserversCount()).toBe(1)
  })

  it('should not try to remove an observer that does not exist', async () => {
    const key = createKey()

    await queryClient
      .query({ queryKey: key, queryFn: () => 'data' })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
    })

    expect(query.getObserversCount()).toBe(0)

    const notifySpy = vi.spyOn(queryCache, 'notify')
    expect(() => query.removeObserver(observer)).not.toThrow()
    expect(notifySpy).not.toHaveBeenCalled()
  })

  it('should notify remaining observers when one unsubscribes during an update', () => {
    const key = createKey()
    const options = {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    } as const
    const firstObserver = new QueryObserver(queryClient, options)
    const secondObserver = new QueryObserver(queryClient, options)
    const secondListener =
      vi.fn<(result: QueryObserverResult<unknown, Error>) => void>()

    let unsubscribeFirst: () => void = () => undefined
    unsubscribeFirst = firstObserver.subscribe(() => {
      unsubscribeFirst()
    })
    const unsubscribeSecond = secondObserver.subscribe(secondListener)

    queryClient.setQueryData(key, 'data')
    expect(secondListener).toHaveBeenCalledTimes(1)
    expect(secondObserver.getCurrentResult().data).toBe('data')

    unsubscribeSecond()
  })

  it('should not change state on invalidate() if already invalidated', async () => {
    const key = createKey()

    await queryClient
      .query({ queryKey: key, queryFn: () => 'data' })
      .catch(noop)
    const query = queryCache.find({ queryKey: key })!

    query.invalidate()
    expect(query.state.isInvalidated).toBe(true)

    const previousState = query.state

    query.invalidate()

    expect(query.state).toBe(previousState)
  })

  it('should not dispatch "fetch" from fetch if query is already fetching', async () => {
    const key = createKey()

    const queryFn = () => sleep(10).then(() => 'data')

    const updates: Array<string> = []

    void queryClient.query({ queryKey: key, queryFn }).catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const query = queryCache.find({ queryKey: key })!

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      updates.push(event.type)
    })

    void query.fetch({
      queryKey: key,
      queryFn,
    })

    query.fetch({
      queryKey: key,
      queryFn,
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(updates).toStrictEqual([
      'updated', // type: 'fetch'
      'updated', // type: 'success'
    ])

    unsubscribe()
  })

  it('should throw an error from fetch if the queryFn is not defined', async () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      retry: false,
    })

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(10)
    const query = queryCache.find({ queryKey: key })!
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      error: new Error(`Missing queryFn: '${query.queryHash}'`),
    })

    unsubscribe()
  })

  it('should dispatch an error from fetch if the queryFn returns undefined', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => undefined,
      retry: false,
    })

    let observerResult: QueryObserverResult<unknown, unknown> | undefined

    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })
    await vi.advanceTimersByTimeAsync(10)

    const error = new Error(`${JSON.stringify(key)} data is undefined`)

    expect(observerResult).toMatchObject({
      isError: true,
      error,
    })

    expect(consoleErrorMock).toHaveBeenCalledWith(
      `Query data cannot be undefined. Please make sure to return a value other than undefined from your query function. Affected query key: ["${key}"]`,
    )

    unsubscribe()
  })

  it('should not retry on the server', async () => {
    const resetIsServer = setIsServer(true)

    const key = createKey()
    let count = 0

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => {
        count++
        return Promise.reject(new Error('error'))
      },
    })

    await observer.refetch()
    expect(count).toBe(1)

    resetIsServer()
  })

  it('should call initialDataUpdatedAt in constructor if defined as a function', async () => {
    const key = createKey()

    const initialDataUpdatedAtSpy = vi.fn<() => number | undefined>()

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => 'data',
        initialData: 'initial',
        initialDataUpdatedAt: initialDataUpdatedAtSpy,
      })
      .catch(noop)
    expect(initialDataUpdatedAtSpy).toHaveBeenCalledWith()
  })

  it('should work with initialDataUpdatedAt set to zero', async () => {
    const key = createKey()

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => 'data',
        staleTime: Infinity,
        initialData: 'initial',
        initialDataUpdatedAt: 0,
      })
      .catch(noop)
    expect(queryCache.find({ queryKey: key })?.state).toMatchObject({
      data: 'initial',
      status: 'success',
      dataUpdatedAt: 0,
    })
  })

  it('should garbage collect queries even if they never fetched', async () => {
    const key = createKey()

    queryClient.setQueryDefaults(key, { gcTime: 10 })

    const fn = vi.fn<(event: QueryCacheNotifyEvent) => void>()

    const unsubscribe = queryClient.getQueryCache().subscribe(fn)

    queryClient.setQueryData(key, 'data')
    const query = queryClient.getQueryCache().find({ queryKey: key })

    await vi.advanceTimersByTimeAsync(10)
    expect(fn).toHaveBeenLastCalledWith({ type: 'removed', query })

    expect(queryClient.getQueryCache().findAll()).toHaveLength(0)

    unsubscribe()
  })

  it('should always revert to idle state (#5968)', async () => {
    let mockedData = [1]

    const key = createKey()

    const queryFn = vi
      .fn<
        (
          context: QueryFunctionContext<ReturnType<typeof createKey>>,
        ) => Promise<unknown>
      >()
      .mockImplementation(
        ({ signal }) =>
          new Promise((resolve, reject) => {
            const abortListener = () => {
              clearTimeout(timerId)
              reject(signal.reason)
            }
            signal.addEventListener('abort', abortListener)

            const timerId = setTimeout(() => {
              signal.removeEventListener('abort', abortListener)
              resolve(mockedData.join(' - '))
            }, 50)
          }),
      )

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(50) // let it resolve
    expect(observer.getCurrentResult().data).toBe('1')
    expect(observer.getCurrentResult().fetchStatus).toBe('idle')

    mockedData = [1, 2] // update "server" state in the background

    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(5)
    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(5)
    unsubscribe() // unsubscribe to simulate unmount
    await vi.advanceTimersByTimeAsync(5)

    // reverted to previous data and idle fetchStatus
    expect(queryCache.find({ queryKey: key })?.state).toMatchObject({
      status: 'success',
      data: '1',
      fetchStatus: 'idle',
    })

    // set up a new observer to simulate a mount of new component
    const newObserver = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
    })
    const spy = vi.fn<(data: unknown) => void>()
    newObserver.subscribe(({ data }) => spy(data))
    await vi.advanceTimersByTimeAsync(60) // let it resolve
    expect(spy).toHaveBeenCalledWith('1 - 2')
  })

  it('should not reject a promise when silently cancelled in the background', async () => {
    const key = createKey()

    let x = 0

    queryClient.setQueryData(key, 'initial')
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockImplementation(() => sleep(100).then(() => 'data' + x))

    const promise = queryClient.query({
      queryKey: key,
      queryFn,
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)

    x = 1

    // cancel ongoing re-fetches
    void queryClient.refetchQueries({ queryKey: key }, { cancelRefetch: true })

    // The promise should not reject
    await vi.advanceTimersByTimeAsync(100)
    await expect(promise).resolves.toBe('data1')

    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should resolve all imperative callers after an invalidation replaces their fetch', async () => {
    const key = createKey()
    let fetchCount = 0
    const queryFn = vi.fn<() => Promise<string>>(async () => {
      const data = 'data' + ++fetchCount
      await sleep(100)
      return data
    })
    queryClient.setQueryData(key, 'initial')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: Infinity,
    })
    const unsubscribe = observer.subscribe(noop)
    const options = { queryKey: key, queryFn }
    const results = Promise.allSettled([
      queryClient.query(options),
      queryClient.query(options),
    ])

    await vi.advanceTimersByTimeAsync(10)
    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(100)

    await expect(results).resolves.toStrictEqual([
      { status: 'fulfilled', value: 'data2' },
      { status: 'fulfilled', value: 'data2' },
    ])
    expect(queryClient.getQueryData(key)).toBe('data2')
    expect(queryFn).toHaveBeenCalledTimes(2)
    unsubscribe()
  })

  it('should resolve an imperative caller after repeated invalidations replace its fetch', async () => {
    const key = createKey()
    let fetchCount = 0
    const queryFn = vi.fn<() => Promise<string>>(async () => {
      const data = 'data' + ++fetchCount
      await sleep(100)
      return data
    })
    queryClient.setQueryData(key, 'initial')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: Infinity,
    })
    const unsubscribe = observer.subscribe(noop)
    const results = Promise.allSettled([
      queryClient.query({ queryKey: key, queryFn }),
    ])

    await vi.advanceTimersByTimeAsync(10)
    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(10)
    void queryClient.invalidateQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(100)

    await expect(results).resolves.toStrictEqual([
      { status: 'fulfilled', value: 'data3' },
    ])
    expect(queryClient.getQueryData(key)).toBe('data3')
    expect(queryFn).toHaveBeenCalledTimes(3)
    unsubscribe()
  })

  it('should have an error log when queryFn data is not serializable', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')

    consoleErrorMock.mockReturnValue(undefined)

    const key = createKey()

    const queryFn = vi.fn<() => Promise<typeof data>>(() =>
      sleep(10).then(() => data),
    )

    const initialData = {
      foo: 'bar',
    }

    const data = {
      get foo(): void {
        return this.foo
      },
    }

    void queryClient
      .query({
        queryKey: key,
        queryFn,
        initialData,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const query = queryCache.find({ queryKey: key })!

    expect(queryFn).toHaveBeenCalledTimes(1)

    expect(query.state.status).toBe('error')
    expect(query.state.error?.message).toContain(
      'Maximum call stack size exceeded',
    )

    expect(consoleErrorMock).toHaveBeenCalledWith(
      expect.stringContaining(
        'Structural sharing requires data to be JSON serializable',
      ),
    )
  })

  it('should have an error status when setData has any error inside', async () => {
    const key = createKey()

    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    void queryClient
      .query({
        queryKey: key,
        queryFn,
        structuralSharing: () => {
          throw Error('Any error')
        },
      })
      .catch(noop)

    const query = queryCache.find({ queryKey: key })!

    expect(queryFn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(query.state.status).toBe('error')
  })

  it('should use persister if provided', async () => {
    const key = createKey()

    await queryClient
      .query({
        queryKey: key,
        queryFn: () => 'data',
        persister: () => Promise.resolve('persisted data'),
      })
      .catch(noop)

    const query = queryCache.find({ queryKey: key })!
    expect(query.state.data).toBe('persisted data')
  })

  it('should apply the data of a persister with the `dataUpdatedAt` it sets', async () => {
    const key = createKey()
    const dataUpdatedAt = Date.now() - 1000
    const updates: Array<number> = []
    const unsubscribe = queryCache.subscribe(({ query }) => {
      if (query.state.data !== undefined) {
        updates.push(query.state.dataUpdatedAt)
      }
    })

    await queryClient.query({
      queryKey: key,
      queryFn: () => 'data',
      persister: (_queryFn, _context, _query, fetched) => {
        fetched.updatedAt = dataUpdatedAt
        return 'persisted data'
      },
    })

    expect(queryCache.find({ queryKey: key })!.state.data).toBe(
      'persisted data',
    )
    expect(new Set(updates)).toStrictEqual(new Set([dataUpdatedAt]))
    unsubscribe()
  })

  it('should give the persister the state of its own fetch', async () => {
    const key = createKey()
    const states: Array<PersistedFetch> = []
    const unsubscribe = queryCache.subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'success' &&
        !event.action.manual
      ) {
        queryClient.setQueryData(key, 'manual', { updatedAt: 2 })
      }
    })

    await queryClient.query({
      queryKey: key,
      queryFn: () => 'fetched',
      persister: (queryFn, context, _query, fetched) => {
        fetched.updatedAt = 1
        states.push(fetched)
        return queryFn(context)
      },
    })

    expect(queryClient.getQueryData(key)).toBe('manual')
    expect(states).toMatchObject([
      {
        state: {
          data: 'fetched',
          dataUpdateCount: 1,
          dataUpdatedAt: 1,
          fetchStatus: 'idle',
        },
      },
    ])
    unsubscribe()
  })

  it('should use queryFn from observer if not provided in options', async () => {
    const key = createKey()
    const queryFn = () => Promise.resolve('data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: queryFn,
    })

    const query = new Query(queryClient, { queryKey: key })

    query.addObserver(observer)

    await query.fetch()
    const result = await query.state.data
    expect(result).toBe('data')
    expect(query.options.queryFn).toBe(queryFn)
  })

  it('should apply the defaults and add itself to the cache when it is created', () => {
    const key = createKey()
    queryClient.setQueryDefaults(key, { meta: { page: 1 } })
    const onEvent = vi.fn<(event: QueryCacheNotifyEvent) => void>()
    const unsubscribe = queryCache.subscribe(onEvent)

    const query = new Query(queryClient, { queryKey: key })

    expect(query.meta).toStrictEqual({ page: 1 })
    expect(queryCache.find({ queryKey: key })).toBe(query)
    expect(onEvent.mock.calls).toStrictEqual([[{ type: 'added', query }]])
    unsubscribe()
  })

  it('should call initialData function when it is a function', () => {
    const key = createKey()
    const initialDataFn = vi.fn<() => string>(() => 'initial data')

    const query = new Query(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      initialData: initialDataFn,
    })

    expect(initialDataFn).toHaveBeenCalledTimes(1)
    expect(query.state.data).toBe('initial data')
  })

  it('should update initialData when Query exists without data', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(100).then(() => 'data'),
    )

    const promise = queryClient
      .query({
        queryKey: key,
        queryFn,
        staleTime: 1000,
      })
      .catch(noop)
    vi.advanceTimersByTime(50)
    expect(queryClient.getQueryState(key)).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'fetching',
    })

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: 1000,
      initialData: 'initialData',
      initialDataUpdatedAt: 10,
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(queryClient.getQueryState(key)).toMatchObject({
      data: 'initialData',
      dataUpdatedAt: 10,
      status: 'success',
      fetchStatus: 'fetching',
    })
    vi.advanceTimersByTime(50)
    await promise
    expect(queryClient.getQueryState(key)).toMatchObject({
      data: 'data',
      status: 'success',
      fetchStatus: 'idle',
    })

    expect(queryFn).toHaveBeenCalledTimes(1)

    unsubscribe()

    // resetting should get us back ot 'initialData'
    queryClient.getQueryCache().find({ queryKey: key })!.reset()

    expect(queryClient.getQueryState(key)).toMatchObject({
      data: 'initialData',
      status: 'success',
      fetchStatus: 'idle',
    })
  })

  it('should keep the state of failed fetches when initialData is set later', async () => {
    const key = createKey()
    const error = new Error('error')
    await queryClient
      .query({ queryKey: key, queryFn: () => Promise.reject(error) })
      .catch(noop)
    const { errorUpdateCount, errorUpdatedAt } = queryClient.getQueryState(key)!
    expect(errorUpdateCount).toBe(1)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      enabled: false,
      initialData: 'initialData',
    })

    expect(observer.getCurrentResult()).toMatchObject({
      data: 'initialData',
      status: 'success',
      error: null,
      errorUpdateCount,
      errorUpdatedAt,
      failureCount: 1,
      failureReason: error,
      isFetched: true,
    })
  })

  it('should not override fetching state when revert happens after new observer subscribes', async () => {
    const key = createKey()
    let count = 0

    const queryFn = vi.fn<QueryFunction<string>>(
      async ({ signal: _signal }) => {
        // Destructure `signal` to intentionally consume it so observer-removal uses revert-cancel path
        await sleep(50)
        return 'data' + count++
      },
    )

    const query = new Query(queryClient, { queryKey: key, queryFn })

    const observer1 = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
    })

    query.addObserver(observer1)
    const promise1 = query.fetch()
    await vi.advanceTimersByTimeAsync(10)

    query.removeObserver(observer1)

    const observer2 = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
    })

    query.addObserver(observer2)

    query.fetch()
    await expect(promise1).rejects.toBeInstanceOf(CancelledError)
    await vi.advanceTimersByTimeAsync(50)
    expect(query.state.fetchStatus).toBe('idle')

    expect(queryFn).toHaveBeenCalledTimes(2)

    expect(query.state).toMatchObject({
      fetchStatus: 'idle',
      status: 'success',
      data: 'data1',
    })
  })

  it('should not increment dataUpdateCount when setting initialData on prefetched query', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>().mockReturnValue('fetched-data')

    // First prefetch the query (creates query without data)
    void queryClient
      .query({
        queryKey: key,
        queryFn,
      })
      .catch(noop)

    const query = queryCache.find({ queryKey: key })!
    expect(query.state.data).toBeUndefined()
    expect(query.state.dataUpdateCount).toBe(0)

    // Now create an observer with initialData
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      initialData: 'initial-data',
    })

    // The query should now have the initial data but dataUpdateCount should still be 0
    // since this was not fetched data but initial data
    expect(query.state.data).toBe('initial-data')
    expect(query.state.dataUpdateCount).toBe(0)

    // Get the initial state as captured by the observer
    const result = observer.getCurrentResult()
    expect(result.data).toBe('initial-data')
    expect(result.isFetchedAfterMount).toBe(false) // This should be false since no actual fetch occurred

    // Now trigger a refetch through the observer to simulate real-world usage
    await observer.refetch()

    // After actual fetch, dataUpdateCount should increment
    expect(query.state.dataUpdateCount).toBe(1)
    expect(query.state.data).toBe('fetched-data')

    // And isFetchedAfterMount should now be true
    const updatedResult = observer.getCurrentResult()
    expect(updatedResult.isFetchedAfterMount).toBe(true)
  })

  it.each([
    {
      type: 'success',
      queryFn: () => Promise.resolve('data'),
      result: { status: 'fulfilled', value: 'data' },
    },
    {
      type: 'error',
      queryFn: () => Promise.reject('error'),
      result: { status: 'rejected', reason: 'error' },
    },
  ])(
    'should have the promise of a fetch while the cache reports its $type',
    async ({ type, queryFn, result }) => {
      const promises: Array<Promise<unknown> | undefined> = []
      queryCache.config = {
        onSuccess: (_data, query) => promises.push(query.promise),
        onError: (_error, query) => promises.push(query.promise),
        onSettled: (_data, _error, query) => promises.push(query.promise),
      }
      queryCache.subscribe((event) => {
        if (event.type === 'updated' && event.action.type === type) {
          promises.push(event.query.promise)
        }
      })

      await queryClient.query({ queryKey: createKey(), queryFn }).catch(noop)

      await expect(Promise.allSettled(promises)).resolves.toStrictEqual([
        result,
        result,
        result,
      ])
    },
  )

  it('should not report an error that a query function throws right before its cancellation', async () => {
    const key = createKey()
    const onError = vi.fn<(error: Error) => void>()
    queryCache.config.onError = onError
    const queryFn = () => {
      throw new Error('synchronous')
    }

    const promise = queryClient.query({ queryKey: key, queryFn })
    void queryClient.cancelQueries({ queryKey: key })

    await expect(promise).rejects.toBeInstanceOf(CancelledError)
    expect(onError).not.toHaveBeenCalled()

    // The second fetch replaces the first one before its error has arrived
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      enabled: false,
      retry: false,
    })
    queryClient.setQueryData(key, 'data')
    void observer.refetch()
    await observer.refetch()

    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('should resolve a replaced fetch with the restored data when the new fetch is cancelled', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'new data'),
      enabled: false,
    })

    const replaced = observer.refetch({ throwOnError: true })
    const cancelled = observer.refetch({ throwOnError: true })
    void queryClient.cancelQueries({ queryKey: key })

    await expect(cancelled).resolves.toMatchObject({ data: 'data' })
    await expect(replaced).resolves.toMatchObject({ data: 'data' })
  })

  describe('when a cache listener throws on the fetch event', () => {
    const setup = async () => {
      const queryFn = vi.fn<(context: QueryFunctionContext) => QueryKey>(
        (context) => context.queryKey,
      )
      const observers = ['first', 'second'].map(
        (key) => new QueryObserver(queryClient, { queryKey: [key], queryFn }),
      )
      observers.forEach((observer) => observer.subscribe(noop))
      await vi.advanceTimersByTimeAsync(0)
      queryFn.mockClear()
      queryCache.subscribe((event) => {
        if (
          event.type === 'updated' &&
          event.action.type === 'fetch' &&
          event.query.queryKey[0] === 'first'
        ) {
          throw new Error('listener')
        }
      })
      return { observer: observers[0]!, queryFn }
    }

    it.each(['invalidateQueries', 'refetchQueries', 'resetQueries'] as const)(
      'should still fetch the other queries with %s',
      async (method) => {
        const { queryFn } = await setup()

        await queryClient[method]()

        expect(queryFn).toHaveBeenCalledTimes(1)
      },
    )

    it('should fail instead of fetching forever', async () => {
      const { observer } = await setup()

      await expect(observer.refetch({ throwOnError: true })).rejects.toThrow(
        'listener',
      )
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'error',
        fetchStatus: 'idle',
      })
    })
  })

  it('should not retain reverted state data after a failed refetch is reset', async () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const key = createKey()

    let weakData: WeakRef<{ payload: Array<string> }>
    {
      let bigData: { payload: Array<string> } | null = {
        payload: Array.from({ length: 1024 }, () => 'x'),
      }
      weakData = new WeakRef(bigData)
      queryClient.setQueryData(key, bigData)
      bigData = null
    }

    const query = queryCache.find({ queryKey: key })!
    await query
      .fetch({
        queryKey: key,
        queryFn: () => Promise.reject(new Error('network-fail')),
        retry: 0,
      })
      .catch(noop)

    await queryClient.resetQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(0)
    gc()
    await vi.advanceTimersByTimeAsync(0)
    gc()

    expect(weakData.deref()).toBeUndefined()
  })

  it('should not retain manually set data on an idle query after reset', async () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const key = createKey()

    let weakData: WeakRef<{ payload: Array<string> }>
    {
      let bigData: { payload: Array<string> } | null = {
        payload: Array.from({ length: 1024 }, () => 'x'),
      }
      weakData = new WeakRef(bigData)
      queryClient.setQueryData(key, bigData)
      bigData = null
    }

    await queryClient.resetQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(0)
    gc()
    await vi.advanceTimersByTimeAsync(0)
    gc()

    expect(weakData.deref()).toBeUndefined()
  })

  it('should preserve manual setQueryData made during a fetch event when a failed retry is reverted', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'initial')

    let updatedOnce = false
    const unsubscribe = queryCache.subscribe((event) => {
      if (
        !updatedOnce &&
        event.type === 'updated' &&
        event.action.type === 'fetch' &&
        event.query.queryHash === hashKey(key)
      ) {
        updatedOnce = true
        queryClient.setQueryData(key, 'from-listener')
      }
    })

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => Promise.reject(new Error('transient')),
      retry: 1,
      retryDelay: 100,
    })
    fetchPromise.catch(noop)

    await vi.advanceTimersByTimeAsync(0)
    expect(updatedOnce).toBe(true)

    const query = queryCache.find({ queryKey: key })!
    expect(query.state.fetchFailureCount).toBe(1)

    await queryClient.cancelQueries({ queryKey: key }, { revert: true })
    unsubscribe()

    expect(query.state).toMatchObject({
      data: 'from-listener',
      fetchFailureCount: 0,
      fetchFailureReason: null,
      fetchStatus: 'idle',
    })
  })

  it.each([
    { retry: false, retries: 0 },
    { retry: 0, retries: 0 },
    { retry: 1, retries: 1 },
  ])(
    'should only call retryDelay when the query retries (retry: $retry)',
    async ({ retry, retries }) => {
      const error = new Error('failed')
      const queryFn = vi.fn<() => Promise<never>>().mockRejectedValue(error)
      const retryDelay = vi.fn<() => number>().mockReturnValue(10)
      const promise = queryClient.query({
        queryKey: createKey(),
        queryFn,
        retry,
        retryDelay,
      })
      promise.catch(noop)

      await vi.advanceTimersByTimeAsync(10)
      await expect(promise).rejects.toBe(error)
      expect(queryFn).toHaveBeenCalledTimes(retries + 1)
      expect(retryDelay).toHaveBeenCalledTimes(retries)
    },
  )

  it.each(['retry', 'retryDelay'])(
    'should expose the error thrown by %s and fetch again afterwards',
    async (option) => {
      const callbackError = new Error(`${option} failed`)
      const observer = new QueryObserver(queryClient, {
        queryKey: createKey(),
        queryFn: vi
          .fn<() => Promise<string>>()
          .mockRejectedValueOnce(new TypeError('Failed to fetch'))
          .mockResolvedValue('data'),
        [option]: () => {
          throw callbackError
        },
      })
      const unsubscribe = observer.subscribe(vi.fn())
      await vi.advanceTimersByTimeAsync(0)
      const result = observer.getCurrentResult()
      expect(result).toMatchObject({
        status: 'error',
        fetchStatus: 'idle',
      })
      expect(result.error).toBe(callbackError)

      void observer.refetch()
      await vi.advanceTimersByTimeAsync(0)
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'success',
        data: 'data',
      })
      unsubscribe()
    },
  )

  it.each(['pause', 'continue'])(
    'should fail when a cache listener throws on the %s event',
    async (type) => {
      onlineManager.setOnline(false)
      const unsubscribe = queryCache.subscribe((event) => {
        if (event.type === 'updated' && event.action.type === type) {
          throw new Error('listener')
        }
      })
      const key = createKey()
      const promise = queryClient.query({
        queryKey: key,
        queryFn: () => Promise.resolve('data'),
      })
      promise.catch(noop)
      await vi.advanceTimersByTimeAsync(0)
      onlineManager.setOnline(true)
      await vi.advanceTimersByTimeAsync(0)
      unsubscribe()

      expect(queryClient.getQueryState(key)?.fetchStatus).toBe('idle')
      await expect(promise).rejects.toThrow('listener')
    },
  )

  it('should not retry when a cache listener throws on the failed event', async () => {
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new Error('failed'))
    const unsubscribe = queryCache.subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'failed') {
        throw new Error('listener')
      }
    })
    const key = createKey()
    const promise = queryClient.query({
      queryKey: key,
      queryFn,
      retry: 2,
      retryDelay: 10,
    })
    promise.catch(noop)
    await vi.advanceTimersByTimeAsync(100)
    unsubscribe()

    await expect(promise).rejects.toThrow('listener')
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryState(key)?.fetchStatus).toBe('idle')
  })

  it('should not count a failure when retry cancels the query', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')
    const query = queryCache.find({ queryKey: key })!
    const actions: Array<string> = []
    const unsubscribe = queryCache.subscribe((event) => {
      if (event.type === 'updated') {
        actions.push(event.action.type)
      }
    })
    void queryClient.query({
      queryKey: key,
      queryFn: () => Promise.reject(new Error('failed')),
      retry: () => {
        void query.cancel({ revert: true })
        return true
      },
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()

    expect(actions).toStrictEqual(['fetch', 'setState'])
    expect(query.state.fetchFailureCount).toBe(0)
  })

  it('should cancel the fetch when a cache listener throws while the state is restored', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')
    let signal: AbortSignal | undefined
    queryClient
      .query({
        queryKey: key,
        queryFn: (context) => {
          signal = context.signal
          return sleep(10).then(() => 'fetched')
        },
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(0)

    const unsubscribe = queryCache.subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'setState') {
        throw new Error('listener')
      }
    })
    expect(() => queryClient.cancelQueries({ queryKey: key })).toThrow(
      'listener',
    )
    unsubscribe()
    await vi.advanceTimersByTimeAsync(10)

    expect(queryClient.getQueryData(key)).toBe('cached')
    expect(signal?.aborted).toBe(true)
  })

  it.each<
    [string, (client: QueryClient, options: QueryObserverOptions) => unknown]
  >([
    [
      'fetches',
      (client, { queryKey }) =>
        client.getQueryCache().find({ queryKey })!.fetch(),
    ],
    [
      'mounts an observer',
      (client, options) =>
        new QueryObserver(client, options).subscribe(vi.fn()),
    ],
    [
      'invalidates',
      (client, { queryKey }) => client.invalidateQueries({ queryKey }),
    ],
  ])(
    'should leave one running fetch when a listener of the fetch event %s',
    async (_, act) => {
      const signals: Array<AbortSignal> = []
      const options = {
        queryKey: createKey(),
        queryFn: ({ signal }: { signal: AbortSignal }) => {
          signals.push(signal)
          return sleep(10).then(() => 'data')
        },
      }
      queryClient.setQueryData(options.queryKey, 'cached')
      new QueryObserver(queryClient, {
        ...options,
        staleTime: Infinity,
      }).subscribe(vi.fn())
      let done = false
      queryCache.subscribe((event) => {
        if (
          !done &&
          event.type === 'updated' &&
          event.action.type === 'fetch'
        ) {
          done = true
          void act(queryClient, options)
        }
      })

      void queryClient.query(options)
      await vi.advanceTimersByTimeAsync(10)

      expect(signals.filter((signal) => !signal.aborted)).toHaveLength(1)
      expect(queryClient.getQueryState(options.queryKey)).toMatchObject({
        data: 'data',
        fetchStatus: 'idle',
      })
    },
  )

  it('should leave one running fetch when a listener fetches while initialData is set', async () => {
    const query = queryCache.build(queryClient, { queryKey: createKey() })
    const signals: Array<AbortSignal> = []
    let done = false
    queryCache.subscribe((event) => {
      if (
        !done &&
        event.type === 'updated' &&
        event.action.type === 'setState'
      ) {
        done = true
        void query.fetch()
      }
    })
    void query.fetch({
      ...query.options,
      queryFn: ({ signal }) => {
        signals.push(signal)
        return sleep(10).then(() => 'data')
      },
      initialData: 'initial',
    })
    await vi.advanceTimersByTimeAsync(10)

    expect(signals.filter((signal) => !signal.aborted)).toHaveLength(1)
  })

  it('should not overwrite newer data with an older fetch when an abort listener fetches', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')
    const query = queryCache.find({ queryKey: key })!
    let run = 0
    void query.fetch({
      ...query.options,
      queryFn: ({ signal }) => {
        const id = ++run
        if (id === 1) {
          signal.addEventListener('abort', () => void query.fetch())
        }
        // The fetch of the abort listener is the slowest
        return sleep(id === 2 ? 30 : 10).then(() => `run ${id}`)
      },
    })
    await vi.advanceTimersByTimeAsync(0)
    void query.fetch(undefined, { cancelRefetch: true })
    await vi.advanceTimersByTimeAsync(30)

    expect(run).toBe(3)
    expect(queryClient.getQueryData(key)).toBe('run 3')
  })

  it('should return to idle when a listener throws during a replacement fetch', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
    })
    const first = observer.refetch()
    const unsubscribe = queryCache.subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'fetch') {
        throw new Error('listener')
      }
    })

    const replacement = observer.refetch({ throwOnError: true })
    unsubscribe()
    await expect(replacement).rejects.toThrow('listener')
    await first
    expect(queryClient.getQueryState(key)).toMatchObject({
      data: 'cached',
      status: 'error',
      fetchStatus: 'idle',
    })
  })

  it('should keep the latest data when every abort listener fetches again', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')
    const query = queryCache.find({ queryKey: key })!
    const requests: Array<PromiseWithResolvers<string>> = []
    const first = query.fetch({
      ...query.options,
      queryFn: ({ signal }) => {
        signal.addEventListener('abort', () => void query.fetch())
        const request = Promise.withResolvers<string>()
        requests.push(request)
        return request.promise
      },
    })
    const replacement = query.fetch(undefined, { cancelRefetch: true })

    // The requests ignore cancellation and finish out of order.
    expect(requests.length).toBeGreaterThan(1)
    requests.pop()!.resolve('latest')
    await expect(replacement).resolves.toBe('latest')
    for (const request of requests) {
      request.resolve('older')
    }
    await vi.advanceTimersByTimeAsync(0)
    expect(queryClient.getQueryData(key)).toBe('latest')
    await expect(first).resolves.toBe('latest')
  })

  it('should show the new fetch when onSuccess of the cache fetches again and throws', async () => {
    const key = createKey()
    let first = true
    const client = new QueryClient({
      queryCache: new QueryCache({
        onSuccess: (_, query) => {
          if (first) {
            first = false
            void query.fetch()
            throw new Error('callback')
          }
        },
      }),
    })
    const promise = client.query({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      retry: false,
    })
    promise.catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    expect(client.getQueryState(key)?.fetchStatus).toBe('fetching')
    await expect(promise).rejects.toThrow('callback')
    await vi.advanceTimersByTimeAsync(10)
    expect(client.getQueryState(key)).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
    })
  })
})
