import { QueryClient, QueryObserver, streamedQuery } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('streamedQuery', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    queryClient.mount()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  function createAsyncNumberGenerator(amount: number, start = 0) {
    return {
      async *[Symbol.asyncIterator]() {
        let num = start
        while (num < amount + start) {
          await sleep(50)
          yield num++
        }
      },
    }
  }

  it('should wait for a streamFn that returns a promise', async () => {
    await expect(
      queryClient.query({
        queryKey: createKey(),
        queryFn: streamedQuery({
          streamFn: () => Promise.resolve([1, 2]) as Promise<any>,
        }),
      }),
    ).resolves.toStrictEqual([1, 2])
  })

  it('should stream data from an AsyncIterable', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(3),
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1, 2],
    })

    unsubscribe()
  })

  it('should allow Arrays to be returned from the stream', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: async function* () {
          for await (const num of createAsyncNumberGenerator(3)) {
            yield [num, num] as const
          }
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [[0, 0]],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [
        [0, 0],
        [1, 1],
      ],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
    })

    unsubscribe()
  })

  it('should handle empty streams', async () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: async function* () {},
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [],
    })

    unsubscribe()
  })

  it('should replace on refetch', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(2),
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1],
    })

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(40)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1],
    })

    unsubscribe()
  })

  it('should support refetchMode append', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(2),
        refetchMode: 'append',
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1],
    })

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })
    await vi.advanceTimersByTimeAsync(40)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1, 0],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1, 0, 1],
    })

    unsubscribe()
  })

  it('should support refetchMode replace', async () => {
    const key = createKey()
    let offset = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(2, offset),
        refetchMode: 'replace',
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1],
    })

    offset = 100

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })
    await vi.advanceTimersByTimeAsync(40)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [100, 101],
    })

    unsubscribe()
  })

  it('should abort ongoing stream when refetch happens', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: (context) => {
          // just consume the signal
          void context.signal
          return createAsyncNumberGenerator(3)
        },
        refetchMode: 'append',
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })
    await vi.advanceTimersByTimeAsync(40)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1, 0],
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1, 0, 1, 2],
    })

    unsubscribe()
  })

  it('should abort when unsubscribed', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: (context) => {
          // just consume the signal
          void context.signal
          return createAsyncNumberGenerator(3)
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(60)
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0],
    })

    unsubscribe()
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0],
    })
  })

  it('should not abort when signal not consumed', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(3),
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(60)
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0],
    })

    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    expect(queryClient.getQueryState(key)).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: [0, 1],
    })
  })

  it.each(['append', 'replace'] as const)(
    'should stop %s writes after explicit cancellation when the stream ignores the signal',
    async (refetchMode) => {
      const key = createKey()
      queryClient.setQueryData(key, [99])
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: streamedQuery({
          streamFn: () => createAsyncNumberGenerator(3),
          refetchMode,
        }),
        persister: (queryFn, context) => queryFn({ ...context }),
      })

      const unsubscribe = observer.subscribe(vi.fn())
      await vi.advanceTimersByTimeAsync(50)
      await queryClient.cancelQueries({ queryKey: key })
      const cancelledData = queryClient.getQueryData(key)
      expect(cancelledData).toStrictEqual(
        refetchMode === 'append' ? [99, 0] : [99],
      )

      await vi.advanceTimersByTimeAsync(150)
      expect(queryClient.getQueryData(key)).toStrictEqual(cancelledData)
      unsubscribe()
    },
  )

  it('should preserve a non-streamed replacement when the old stream ignores the signal', async () => {
    const key = createKey()
    const queryFn = streamedQuery({
      streamFn: () => createAsyncNumberGenerator(3),
    })
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: (context) => queryFn(context),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(50)
    observer.setOptions({ queryKey: key, queryFn: () => [100] })
    await observer.refetch()
    await vi.advanceTimersByTimeAsync(150)

    expect(queryClient.getQueryData(key)).toStrictEqual([100])
    unsubscribe()
  })

  it('should preserve the new stream when the old stream ignores the signal', async () => {
    const key = createKey()
    let offset = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => {
          const stream = createAsyncNumberGenerator(3, offset)
          offset += 100
          return stream
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(50)
    void observer.refetch()
    await vi.advanceTimersByTimeAsync(150)

    expect(queryClient.getQueryData(key)).toStrictEqual([100, 101, 102])
    unsubscribe()
  })

  it('should ignore a chunk queued just before cancellation', async () => {
    const key = createKey()
    queryClient.setQueryData(key, [99])
    let resolveChunk: (chunk: IteratorResult<number>) => void = () => {
      throw new Error('The iterator has not started')
    }
    const next = vi.fn<() => Promise<IteratorResult<number>>>(
      () =>
        new Promise<IteratorResult<number>>((resolve) => {
          resolveChunk = resolve
        }),
    )
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        refetchMode: 'append',
        streamFn: () => ({
          [Symbol.asyncIterator]: () => ({ next }),
        }),
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    resolveChunk({ done: false, value: 1 })
    void queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(0)

    expect(queryClient.getQueryData(key)).toStrictEqual([99])
    expect(next).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it.each(['queryFn', 'persister'] as const)(
    'should not start a stream after cancellation during a delayed %s',
    async (delayIn) => {
      const key = createKey()
      queryClient.setQueryData(key, [99])
      const streamFn = vi.fn<() => AsyncIterable<number>>(() =>
        createAsyncNumberGenerator(1),
      )
      const queryFn = streamedQuery({ streamFn })
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn:
          delayIn === 'queryFn'
            ? async (context) => {
                await sleep(50)
                return queryFn(context)
              }
            : queryFn,
        persister:
          delayIn === 'persister'
            ? async (fn, context) => {
                await sleep(50)
                return fn({ ...context })
              }
            : undefined,
      })

      const unsubscribe = observer.subscribe(vi.fn())
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData(key, [100])
      await vi.advanceTimersByTimeAsync(100)

      expect(streamFn).not.toHaveBeenCalled()
      expect(queryClient.getQueryData(key)).toStrictEqual([100])
      unsubscribe()
    },
  )

  it('should not stream for a replaced fetch whose persister calls it late', async () => {
    const key = createKey()
    let fetches = 0
    const streamFn = vi.fn<() => ReturnType<typeof createAsyncNumberGenerator>>(
      () => createAsyncNumberGenerator(2),
    )
    const observer = new QueryObserver<Array<number>>(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({ streamFn, refetchMode: 'append' }),
      // The first call takes longer, so that the second fetch is running when it calls the stream
      persister: async (queryFn, context) => {
        await sleep(fetches++ ? 10 : 20)
        return queryFn(context)
      },
      initialData: [],
      staleTime: Infinity,
    })
    const unsubscribe = observer.subscribe(vi.fn())

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(5)
    void observer.refetch()
    await vi.advanceTimersByTimeAsync(200)

    expect(streamFn).toHaveBeenCalledTimes(1)
    expect(observer.getCurrentResult().data).toStrictEqual([0, 1])

    unsubscribe()
  })

  it('should keep streaming when the persister has already returned restored data', async () => {
    const key = createKey()
    let refreshed: Promise<unknown> | undefined

    void queryClient.query<Array<number>>({
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(3),
        refetchMode: 'append',
      }),
      persister: (queryFn, context) => {
        refreshed = Promise.resolve(queryFn(context))
        return [-1]
      },
    })
    await vi.advanceTimersByTimeAsync(200)

    await expect(refreshed).resolves.toStrictEqual([-1, 0, 1, 2])
  })

  it('should not give a persister the incomplete data of a cancelled stream', async () => {
    const key = createKey()
    const store = vi.fn<(data: Array<number>) => void>()
    const promise = queryClient.query<Array<number>>({
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(3),
      }),
      persister: async (queryFn, context) => {
        const data = await queryFn(context)
        store(data)
        return data
      },
    })
    promise.catch(() => undefined)
    await vi.advanceTimersByTimeAsync(75)

    await queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(200)

    expect(store).not.toHaveBeenCalled()
  })

  it('should not give a persister the data of a stream that ends because it is aborted', async () => {
    const key = createKey()
    const store = vi.fn<(data: Array<number>) => void>()
    queryClient.setQueryData(key, [0, 1, 2])
    const promise = queryClient.query<Array<number>>({
      queryKey: key,
      queryFn: streamedQuery({
        async *streamFn({ signal }) {
          for (let num = 0; !signal.aborted; num++) {
            yield num
            await sleep(50)
          }
        },
        refetchMode: 'replace',
      }),
      persister: async (queryFn, context) => {
        const data = await queryFn(context)
        store(data)
        return data
      },
    })
    await vi.advanceTimersByTimeAsync(75)

    await queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(200)

    await expect(promise).resolves.toStrictEqual([0, 1, 2])
    expect(store).not.toHaveBeenCalled()
  })

  it.each([
    { refetchMode: 'append', expected: [-1, 0, 1] },
    { refetchMode: 'replace', expected: [0, 1] },
  ] as const)(
    'should $refetchMode the data of a cached query with a context of the application',
    async ({ refetchMode, expected }) => {
      const key = createKey()
      queryClient.setQueryData(key, [-1])

      const result = streamedQuery({
        streamFn: () => createAsyncNumberGenerator(2),
        refetchMode,
      })({
        client: queryClient,
        queryKey: key,
        meta: undefined,
        signal: new AbortController().signal,
      })
      await vi.advanceTimersByTimeAsync(200)

      await expect(result).resolves.toStrictEqual(expected)
      expect(queryClient.getQueryData(key)).toStrictEqual(expected)
    },
  )

  it('should stop a stream into another query when its own fetch is cancelled', async () => {
    const key = createKey()
    const streamKey = createKey()
    const queryFn = streamedQuery({
      streamFn: () => createAsyncNumberGenerator(3),
    })
    const promise = queryClient.query({
      queryKey: key,
      queryFn: (context) => queryFn({ ...context, queryKey: streamKey }),
    })
    promise.catch(() => undefined)
    await vi.advanceTimersByTimeAsync(75)

    await queryClient.cancelQueries({ queryKey: key })
    await vi.advanceTimersByTimeAsync(200)

    expect(queryClient.getQueryData(streamKey)).toStrictEqual([0])
  })

  it('should keep a custom signal getter lazy', async () => {
    const key = createKey()
    const controller = new AbortController()
    const getSignal = vi.fn<() => AbortSignal>(() => controller.signal)
    const queryFn = streamedQuery({
      streamFn: () => createAsyncNumberGenerator(1),
    })

    const result = queryFn({
      client: queryClient,
      queryKey: key,
      meta: undefined,
      get signal() {
        return getSignal()
      },
    })
    await vi.advanceTimersByTimeAsync(50)

    await expect(result).resolves.toStrictEqual([0])
    expect(getSignal).not.toHaveBeenCalled()
  })

  it('should support custom reducer', async () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(2),
        reducer: (acc, chunk) => ({
          ...acc,
          [chunk]: true,
        }),
        initialValue: {},
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: {
        0: true,
        1: true,
      },
    })

    unsubscribe()
  })

  it('should support custom reducer with initialValue', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(2),
        reducer: (acc, chunk) => ({
          ...acc,
          [chunk]: true,
        }),
        initialValue: {
          10: true,
          11: true,
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: {
        10: true,
        11: true,
        0: true,
        1: true,
      },
    })

    unsubscribe()
  })

  it('should preserve null returned by a custom reducer', async () => {
    const key = createKey()
    const data = await queryClient.query({
      queryKey: key,
      queryFn: streamedQuery<number, string | null>({
        initialValue: 'initial',
        reducer: () => null,
        // oxlint-disable-next-line typescript/require-await -- 'streamFn' needs an async iterable, and this generator has nothing to await
        streamFn: async function* () {
          yield 1
        },
      }),
    })
    expect(data).toBeNull()
    expect(queryClient.getQueryData(key)).toBeNull()
  })

  it('should keep error state on reset refetch when initialData is defined', async () => {
    const key = createKey()
    let shouldError = false
    const error = new Error('stream failed')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      initialData: ['initial'],
      retry: false,
      queryFn: streamedQuery({
        refetchMode: 'reset',
        // oxlint-disable-next-line typescript/require-await -- 'streamFn' needs an async iterable, and this generator has nothing to await
        streamFn: async function* () {
          if (shouldError) {
            throw error
          }

          yield 0
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: ['initial', 0],
    })

    shouldError = true

    const refetchPromise = observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    await expect(refetchPromise).resolves.toMatchObject({
      status: 'error',
      error,
      data: ['initial'],
    })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
      data: ['initial'],
      error,
    })

    unsubscribe()
  })

  it('should treat a fetch after an initial error as a refetch for reset mode', async () => {
    const key = createKey()
    let shouldError = true
    const error = new Error('stream failed')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      retry: false,
      queryFn: streamedQuery({
        refetchMode: 'reset',
        streamFn: async function* () {
          if (shouldError) {
            throw error
          }

          yield* createAsyncNumberGenerator(1)
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
      data: undefined,
      error,
    })

    shouldError = false

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
      error: null,
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0],
      error: null,
    })

    unsubscribe()
  })

  it('should reset to initialData on refetch after an initial error', async () => {
    const key = createKey()
    let shouldError = true
    const error = new Error('stream failed')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      initialData: ['initial'],
      retry: false,
      queryFn: streamedQuery({
        refetchMode: 'reset',
        streamFn: async function* () {
          if (shouldError) {
            throw error
          }

          yield* createAsyncNumberGenerator(1)
        },
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
      data: ['initial'],
      error,
    })

    shouldError = false

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: ['initial'],
      error: null,
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: ['initial', 0],
      error: null,
    })

    unsubscribe()
  })

  it('should not call reducer twice when refetchMode is replace', async () => {
    const key = createKey()
    const arr: Array<number> = []

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        // oxlint-disable-next-line typescript/require-await -- 'streamFn' needs an async iterable, and this generator has nothing to await
        streamFn: async function* () {
          const v = [1, 2, 3]
          yield* v
        },
        reducer: (oldStream, newChunk) => {
          arr.push(newChunk)
          return [...oldStream, newChunk]
        },
        initialValue: [] as Array<number>,
        refetchMode: 'replace',
      }),
    })

    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(arr).toStrictEqual([1, 2, 3])
    expect(observer.getCurrentResult().data).toStrictEqual([1, 2, 3])

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    expect(arr).toStrictEqual([1, 2, 3, 1, 2, 3])
    expect(observer.getCurrentResult().data).toStrictEqual([1, 2, 3])

    unsubscribe()
  })

  it('should restore the data when a refetch is cancelled before its first chunk', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({ streamFn: () => createAsyncNumberGenerator(2) }),
    })
    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(100)
    expect(observer.getCurrentResult().data).toStrictEqual([0, 1])

    void observer.refetch()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(10)
    await queryClient.cancelQueries({ queryKey: key })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: [0, 1],
    })

    unsubscribe()
  })

  it('should keep the chunks and manual updates since the start of a cancelled refetch', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: streamedQuery({
        streamFn: () => createAsyncNumberGenerator(3),
      }),
    })
    const unsubscribe = observer.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(150)

    void observer.refetch()
    await vi.advanceTimersByTimeAsync(110)
    await queryClient.cancelQueries({ queryKey: key })
    expect(observer.getCurrentResult().data).toStrictEqual([0, 1])

    void observer.refetch()
    queryClient.setQueryData(key, [42])
    await queryClient.cancelQueries({ queryKey: key })
    expect(observer.getCurrentResult().data).toStrictEqual([42])

    unsubscribe()
  })

  it('should count every failed attempt when a chunk arrives before the failure', async () => {
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn: streamedQuery({
        streamFn: async function* () {
          yield await Promise.resolve('chunk')
          throw new Error('failed')
        },
      }),
      retry: 2,
      retryDelay: 10,
    })
    const unsubscribe = observer.subscribe(vi.fn())
    const failures: Array<[count: number, message: string | undefined]> = []
    const addFailure = () => {
      const { failureCount, failureReason } = observer.getCurrentResult()
      failures.push([failureCount, failureReason?.message])
    }

    await vi.advanceTimersByTimeAsync(0)
    addFailure()
    await vi.advanceTimersByTimeAsync(10)
    addFailure()
    await vi.advanceTimersByTimeAsync(10)
    addFailure()

    expect(failures).toStrictEqual([
      [1, 'failed'],
      [2, 'failed'],
      [3, 'failed'],
    ])

    // The next fetch counts from the start
    void observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult().failureCount).toBe(1)
    unsubscribe()
  })
})
