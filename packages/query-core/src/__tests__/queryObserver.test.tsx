import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import {
  CancelledError,
  QueryClient,
  QueryObserver,
  defaultQueryFn,
  fetchOptimistic,
  focusManager,
  keepPreviousData,
  noop,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setIsServer } from './utils'
import type {
  QueryCacheNotifyEvent,
  QueryFunction,
  QueryObserverResult,
} from '@tanstack/query-core'

describe('queryObserver', () => {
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

  it('should select again when an input that threw comes back', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 'cached')
    const options = {
      queryKey,
      queryFn: defaultQueryFn,
      enabled: false,
      select: () => {
        throw new Error('selection failed')
      },
    } as const
    const observer = new QueryObserver(queryClient, options)
    expect(observer.getCurrentResult().error?.message).toBe('selection failed')

    observer.setOptions({
      ...options,
      queryKey: createKey(),
    })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      error: null,
    })

    observer.setOptions(options)
    expect(observer.getCurrentResult().error?.message).toBe('selection failed')
  })

  it('should clear a stored select error when select is removed', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 'cached')
    const options = {
      queryKey,
      queryFn: defaultQueryFn,
      enabled: false,
    } as const
    const observer = new QueryObserver(queryClient, {
      ...options,
      select: () => {
        throw new Error('selection failed')
      },
    })
    const unsubscribe = observer.subscribe(noop)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      error: expect.objectContaining({ message: 'selection failed' }),
      data: undefined,
    })

    observer.setOptions(options)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      error: null,
      data: 'cached',
    })

    queryClient.setQueryData(queryKey, 'fresh')
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      error: null,
      data: 'fresh',
    })
    unsubscribe()
  })

  it('should trigger a fetch when subscribed', () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const observer = new QueryObserver(queryClient, { queryKey: key, queryFn })
    const unsubscribe = observer.subscribe(() => undefined)
    unsubscribe()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should go through a pending state even when the queryFn returns synchronously', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const observer = new QueryObserver(queryClient, { queryKey: key, queryFn })
    const unsubscribe = observer.subscribe(() => undefined)

    // A synchronous return value is still wrapped in a promise, so the query
    // goes through a fetching state before it resolves.
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'data',
    })

    unsubscribe()
  })

  it('should be able to read latest data after subscribing', () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })

    const unsubscribe = observer.subscribe(vi.fn())
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'data',
    })

    unsubscribe()
  })

  describe('enabled is a callback that initially returns false', () => {
    let observer: QueryObserver<string, Error, string, string, Array<string>>
    let enabled: boolean
    let count: number
    let key: Array<string>

    beforeEach(() => {
      key = createKey()
      count = 0
      enabled = false

      observer = new QueryObserver(queryClient, {
        queryKey: key,
        staleTime: Infinity,
        enabled: () => enabled,
        queryFn: () =>
          sleep(10).then(() => {
            count++
            return 'data'
          }),
      })
    })

    it('should not fetch on mount', () => {
      const unsubscribe = observer.subscribe(vi.fn())

      // Has not fetched and is not fetching since its disabled
      expect(count).toBe(0)
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'idle',
        data: undefined,
      })

      unsubscribe()
    })

    it('should not be re-fetched when invalidated with refetchType: all', async () => {
      const unsubscribe = observer.subscribe(vi.fn())

      queryClient.invalidateQueries({ queryKey: key, refetchType: 'all' })

      // So we still expect it to not have fetched and not be fetching
      expect(count).toBe(0)
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'idle',
        data: undefined,
      })
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(0)

      unsubscribe()
    })

    it('should still trigger a fetch when refetch is called', async () => {
      const unsubscribe = observer.subscribe(vi.fn())
      expect(enabled).toBe(false)

      // Not the same with explicit refetch, this will override enabled and trigger a fetch anyway
      observer.refetch()
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'fetching',
        data: undefined,
      })
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(1)
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'success',
        fetchStatus: 'idle',
        data: 'data',
      })

      unsubscribe()
    })

    it('should fetch if unsubscribed, then enabled returns true, and then re-subscribed', async () => {
      let unsubscribe = observer.subscribe(vi.fn())
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'idle',
        data: undefined,
      })

      unsubscribe()

      enabled = true

      unsubscribe = observer.subscribe(vi.fn())

      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'fetching',
        data: undefined,
      })
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(1)

      unsubscribe()
    })

    it('should not be re-fetched if not subscribed to after enabled was toggled to true (fetchStatus: "idle")', () => {
      const unsubscribe = observer.subscribe(vi.fn())

      // Toggle enabled
      enabled = true

      unsubscribe()

      queryClient.invalidateQueries({ queryKey: key, refetchType: 'active' })
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'idle',
        data: undefined,
      })
      expect(count).toBe(0)
    })

    it('should not be re-fetched if not subscribed to after enabled was toggled to true (fetchStatus: "fetching")', async () => {
      const unsubscribe = observer.subscribe(vi.fn())

      // Toggle enabled
      enabled = true

      queryClient.invalidateQueries({ queryKey: key, refetchType: 'active' })
      expect(observer.getCurrentResult()).toMatchObject({
        status: 'pending',
        fetchStatus: 'fetching',
        data: undefined,
      })
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(1)

      unsubscribe()
    })

    it('should handle that the enabled callback updates the return value', async () => {
      const unsubscribe = observer.subscribe(vi.fn())

      // Toggle enabled
      enabled = true

      queryClient.invalidateQueries({ queryKey: key, refetchType: 'inactive' })

      // should not refetch since it was active and we only refetch inactive
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(0)

      queryClient.invalidateQueries({ queryKey: key, refetchType: 'active' })

      // should refetch since it was active and we refetch active
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(1)

      // Toggle enabled
      enabled = false

      // should not refetch since it is not active and we only refetch active
      queryClient.invalidateQueries({ queryKey: key, refetchType: 'active' })
      await vi.advanceTimersByTimeAsync(10)
      expect(count).toBe(1)

      unsubscribe()
    })
  })

  it('should be able to read latest data when re-subscribing (but not re-fetching)', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      staleTime: Infinity,
      queryFn: () =>
        sleep(10).then(() => {
          count++
          return 'data'
        }),
    })

    let unsubscribe = observer.subscribe(vi.fn())

    // unsubscribe before data comes in
    unsubscribe()
    expect(count).toBe(0)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      data: undefined,
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(count).toBe(1)

    // re-subscribe after data comes in
    unsubscribe = observer.subscribe(vi.fn())

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'data',
    })

    unsubscribe()
  })

  it('should notify when switching query', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const results: Array<QueryObserverResult> = []
    const observer = new QueryObserver(queryClient, {
      queryKey: key1,
      queryFn: () => 1,
    })
    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)
    observer.setOptions({ queryKey: key2, queryFn: () => 2 })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(results).toHaveLength(4)
    expect(results[0]).toMatchObject({ data: undefined, status: 'pending' })
    expect(results[1]).toMatchObject({ data: 1, status: 'success' })
    expect(results[2]).toMatchObject({ data: undefined, status: 'pending' })
    expect(results[3]).toMatchObject({ data: 2, status: 'success' })
  })

  it('should be able to fetch with a selector', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ count: 1 }),
      select: (data) => ({ myCount: data.count }),
    })
    let observerResult
    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(observerResult).toMatchObject({ data: { myCount: 1 } })
  })

  it('should be able to fetch with a selector using the fetch method', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ count: 1 }),
      select: (data) => ({ myCount: data.count }),
    })
    const observerResult = await observer.refetch()
    expect(observerResult.data).toMatchObject({ myCount: 1 })
  })

  it('should be able to fetch with a selector and object syntax', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ count: 1 }),
      select: (data) => ({ myCount: data.count }),
    })
    let observerResult
    const unsubscribe = observer.subscribe((result) => {
      observerResult = result
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(observerResult).toMatchObject({ data: { myCount: 1 } })
  })

  it('should run the selector again if the data changed', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ count }),
      select: (data) => {
        count++
        return { myCount: data.count }
      },
    })
    const observerResult1 = await observer.refetch()
    const observerResult2 = await observer.refetch()
    expect(count).toBe(2)
    expect(observerResult1.data).toMatchObject({ myCount: 0 })
    expect(observerResult2.data).toMatchObject({ myCount: 1 })
  })

  it('should run the selector again if the selector changed', async () => {
    const key = createKey()
    let count = 0
    const results: Array<QueryObserverResult> = []
    const queryFn = () => ({ count: 1 })
    const select1 = (data: ReturnType<typeof queryFn>) => {
      count++
      return { myCount: data.count }
    }
    const select2 = (_data: ReturnType<typeof queryFn>) => {
      count++
      return { myCount: 99 }
    }
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      select: select1,
    })
    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)
    observer.setOptions({
      queryKey: key,
      queryFn,
      select: select2,
    })
    await observer.refetch()
    unsubscribe()
    expect(count).toBe(2)
    expect(results).toHaveLength(5)
    expect(results[0]).toMatchObject({
      status: 'pending',
      isFetching: true,
      data: undefined,
    })
    expect(results[1]).toMatchObject({
      status: 'success',
      isFetching: false,
      data: { myCount: 1 },
    })
    expect(results[2]).toMatchObject({
      status: 'success',
      isFetching: false,
      data: { myCount: 99 },
    })
    expect(results[3]).toMatchObject({
      status: 'success',
      isFetching: true,
      data: { myCount: 99 },
    })
    expect(results[4]).toMatchObject({
      status: 'success',
      isFetching: false,
      data: { myCount: 99 },
    })
  })

  it('should not run the selector again if the data and selector did not change', async () => {
    const key = createKey()
    let count = 0
    const results: Array<QueryObserverResult> = []
    const queryFn = () => ({ count: 1 })
    const select = (data: ReturnType<typeof queryFn>) => {
      count++
      return { myCount: data.count }
    }
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      select,
    })
    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)
    observer.setOptions({
      queryKey: key,
      queryFn,
      select,
    })
    await observer.refetch()
    unsubscribe()
    expect(count).toBe(1)
    expect(results).toHaveLength(4)
    expect(results[0]).toMatchObject({
      status: 'pending',
      isFetching: true,
      data: undefined,
    })
    expect(results[1]).toMatchObject({
      status: 'success',
      isFetching: false,
      data: { myCount: 1 },
    })
    expect(results[2]).toMatchObject({
      status: 'success',
      isFetching: true,
      data: { myCount: 1 },
    })
    expect(results[3]).toMatchObject({
      status: 'success',
      isFetching: false,
      data: { myCount: 1 },
    })
  })

  it('should not run the selector again if the data did not change', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ count: 1 }),
      select: (data) => {
        count++
        return { myCount: data.count }
      },
    })
    const observerResult1 = await observer.refetch()
    const observerResult2 = await observer.refetch()
    expect(count).toBe(1)
    expect(observerResult1.data).toMatchObject({ myCount: 1 })
    expect(observerResult2.data).toMatchObject({ myCount: 1 })
  })

  it('should keep the result stable when updating a cached selector error', () => {
    const error = new Error('selector error')
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn: defaultQueryFn,
      initialData: 'data',
      enabled: false,
      select: () => {
        throw error
      },
    })
    const result = observer.getCurrentResult()

    expect(result).toMatchObject({ status: 'error', error })

    vi.advanceTimersByTime(1)
    observer.updateResult()

    expect(observer.getCurrentResult()).toBe(result)
  })

  it('should always run the selector again if selector throws an error and selector is not referentially stable', async () => {
    const key = createKey()
    const results: Array<QueryObserverResult> = []
    const queryFn = () => sleep(10).then(() => ({ count: 1 }))
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      select: () => {
        throw new Error('selector error')
      },
    })
    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(10)
    observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    unsubscribe()
    expect(results[0]).toMatchObject({
      status: 'pending',
      isFetching: true,
      data: undefined,
    })
    expect(results[1]).toMatchObject({
      status: 'error',
      isFetching: false,
      data: undefined,
    })
    expect(results[2]).toMatchObject({
      status: 'error',
      isFetching: true,
      data: undefined,
    })
    expect(results[3]).toMatchObject({
      status: 'error',
      isFetching: false,
      data: undefined,
    })
  })

  it('should not have isPlaceholderData true when selector throws on placeholder data', () => {
    const key = createKey()
    const queryFn = () => sleep(10).then(() => ({ count: 1 }))
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      placeholderData: { count: 0 },
      select: () => {
        throw new Error('selector error')
      },
    })

    const result = observer.getCurrentResult()

    expect(result.isError).toBe(true)
    expect(result.isPlaceholderData).toBe(false)
    expect(result.data).toBeUndefined()
  })

  it('should return stale data if selector throws an error', async () => {
    const key = createKey()
    const results: Array<QueryObserverResult> = []
    let shouldError = false
    const error = new Error('select error')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      retry: 0,
      queryFn: () => sleep(10).then(() => (shouldError ? 2 : 1)),
      select: (num) => {
        if (shouldError) {
          throw error
        }
        shouldError = true
        return String(num)
      },
    })

    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(10)
    observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    unsubscribe()

    expect(results[0]).toMatchObject({
      status: 'pending',
      isFetching: true,
      data: undefined,
      error: null,
    })
    expect(results[1]).toMatchObject({
      status: 'success',
      isFetching: false,
      data: '1',
      error: null,
    })
    expect(results[2]).toMatchObject({
      status: 'success',
      isFetching: true,
      data: '1',
      error: null,
    })
    expect(results[3]).toMatchObject({
      status: 'error',
      isFetching: false,
      data: '1',
      error,
    })
  })

  it('should not leak the select error of the previous query into the result of a different query', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key1,
      queryFn: () => sleep(10).then(() => ({ count: 1 })),
      select: (): { count: number } => {
        throw new Error('selector error')
      },
    })
    const unsubscribe = observer.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
    })

    observer.setOptions({
      queryKey: key2,
      queryFn: () => sleep(10).then(() => ({ count: 2 })),
      select: (data) => data,
    })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      data: undefined,
      error: null,
    })
    await vi.advanceTimersByTimeAsync(10)
    unsubscribe()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: { count: 2 },
      error: null,
    })
  })

  it('should not leak a stale select error through the memoized placeholderData path', async () => {
    const keyA = createKey()
    const keyB = createKey()
    const keyC = createKey()
    const placeholder = { count: 0 }
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      queryFn: () => sleep(10).then(() => ({ count: 1 })),
      placeholderData: placeholder,
      select: (data) => ({ selected: data.count }),
    })
    const unsubscribe = observer.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: { selected: 1 },
    })

    observer.setOptions({
      queryKey: keyB,
      queryFn: () => sleep(10).then(() => ({ count: 2 })),
      placeholderData: placeholder,
      select: (): { selected: number } => {
        throw new Error('selector error')
      },
    })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
    })

    observer.setOptions({
      queryKey: keyC,
      queryFn: () => sleep(10).then(() => ({ count: 3 })),
      placeholderData: placeholder,
      select: (data) => ({ selected: data.count }),
    })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: { selected: 0 },
      error: null,
      isPlaceholderData: true,
    })
    await vi.advanceTimersByTimeAsync(10)
    unsubscribe()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: { selected: 3 },
      error: null,
    })
  })

  it('should clear the select error when the query is reset', async () => {
    const key = createKey()
    let shouldThrow = true
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => ({ count: 1 })),
      select: (data): { count: number } => {
        if (shouldThrow) {
          throw new Error('selector error')
        }
        return data
      },
    })
    const unsubscribe = observer.subscribe(() => {})
    await vi.advanceTimersByTimeAsync(10)
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
    })

    shouldThrow = false
    queryClient.resetQueries({ queryKey: key })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      data: undefined,
      error: null,
    })
    await vi.advanceTimersByTimeAsync(10)
    unsubscribe()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: { count: 1 },
      error: null,
    })
  })

  it('should structurally share the selector', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => ({ count: ++count }),
      select: () => ({ myCount: 1 }),
    })
    const observerResult1 = await observer.refetch()
    const observerResult2 = await observer.refetch()
    expect(count).toBe(2)
    expect(observerResult1.data).toBe(observerResult2.data)
  })

  it('should not trigger a fetch when subscribed and disabled', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(queryFn).toHaveBeenCalledTimes(0)
  })

  it('should not trigger a fetch when subscribed and disabled by callback', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      enabled: () => false,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(queryFn).toHaveBeenCalledTimes(0)
  })

  it('should not trigger a fetch when not subscribed', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    new QueryObserver(queryClient, { queryKey: key, queryFn })

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)
  })

  it('should be able to watch a query without defining a query function', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const callback =
      vi.fn<(result: QueryObserverResult<unknown, Error>) => void>()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(callback)
    await queryClient.query({ queryKey: key, queryFn })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('should accept unresolved query config in update function', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })
    const results: Array<QueryObserverResult<unknown>> = []
    const unsubscribe = observer.subscribe((x) => {
      results.push(x)
    })
    observer.setOptions({
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
      staleTime: 10,
    })
    await queryClient.query({ queryKey: key, queryFn })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(2)
    expect(results[0]).toMatchObject({ isStale: false, data: undefined })
    expect(results[1]).toMatchObject({ isStale: false, data: 'data' })
  })

  it('should be able to handle multiple subscribers', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const observer = new QueryObserver<string>(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })
    const results1: Array<QueryObserverResult<string>> = []
    const results2: Array<QueryObserverResult<string>> = []
    const unsubscribe1 = observer.subscribe((x) => {
      results1.push(x)
    })
    const unsubscribe2 = observer.subscribe((x) => {
      results2.push(x)
    })
    await queryClient.query({ queryKey: key, queryFn })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe1()
    unsubscribe2()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(results1).toHaveLength(2)
    expect(results2).toHaveLength(2)
    expect(results1[0]).toMatchObject({ data: undefined })
    expect(results1[1]).toMatchObject({ data: 'data' })
    expect(results2[0]).toMatchObject({ data: undefined })
    expect(results2[1]).toMatchObject({ data: 'data' })
  })

  it('should finish the configured retries after unsubscribing', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new Error('failed'))
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      retry: 2,
      retryDelay: 50,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    await vi.advanceTimersByTimeAsync(150)

    expect(queryFn).toHaveBeenCalledTimes(3)
    expect(queryClient.getQueryState(key)).toMatchObject({
      fetchStatus: 'idle',
      status: 'error',
      fetchFailureCount: 3,
    })
  })

  it('should cancel a scheduled retry on unsubscribe if the query read the signal', async () => {
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new Error('failed'))
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn: ({ signal: _signal }) => queryFn(),
      retry: 2,
      retryDelay: 50,
    })
    const unsubscribe = observer.subscribe(noop)
    await vi.advanceTimersByTimeAsync(50)
    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(observer.getCurrentQuery().state.fetchStatus).toBe('idle')
  })

  it('should clear interval when unsubscribing to a refetchInterval query', async () => {
    const key = createKey()
    let count = 0

    const fetchData = () => {
      count++
      return Promise.resolve('data')
    }
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: fetchData,
      gcTime: 0,
      refetchInterval: 10,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    expect(count).toBe(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(count).toBe(2)

    unsubscribe()
    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.getQueryCache().find({ queryKey: key })).toBeUndefined()
    expect(count).toBe(2)
  })

  it.each([Number.NaN, Infinity, -10])(
    'should start no timer for a refetchInterval or gcTime of %d',
    async (time) => {
      const key = createKey()
      const queryFn = vi.fn<() => string>(() => 'data')
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn,
        staleTime: 'static',
        gcTime: time,
        refetchInterval: time,
      })
      const unsubscribe = observer.subscribe(() => undefined)
      await vi.advanceTimersByTimeAsync(0)
      expect(queryFn).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)

      unsubscribe()
      expect(vi.getTimerCount()).toBe(0)
      expect(queryClient.getQueryData(key)).toBe('data')
    },
  )

  it('should leave no timer when its last listener unsubscribes', async () => {
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn: () => 'data',
      staleTime: 1000,
      gcTime: Infinity,
      refetchInterval: 2000,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.getTimerCount()).toBe(2)

    unsubscribe()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('should refetch at the interval returned when refetchInterval is a function', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => {
        count++
        return Promise.resolve('data')
      },
      refetchInterval: () => 10,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    expect(count).toBe(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(count).toBe(2)

    unsubscribe()
  })

  it('should call refetchInterval with the query when it is a function', async () => {
    const key = createKey()
    const refetchInterval = vi.fn<() => number>(() => 10)
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      refetchInterval,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(10)
    expect(refetchInterval).toHaveBeenCalledWith(
      queryClient.getQueryCache().find({ queryKey: key }),
    )

    unsubscribe()
  })

  it('fetches and updates the result without notifying listeners with notifyOnChangeProps set to none', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      notifyOnChangeProps: 'none',
    })
    const listener = vi.fn<(result: QueryObserverResult) => void>()
    const unsubscribe = observer.subscribe(listener)

    await vi.advanceTimersByTimeAsync(10)

    expect(queryClient.getQueryData(key)).toBe('data')
    expect(observer.getCurrentResult().data).toBe('data')
    expect(listener).not.toHaveBeenCalled()

    unsubscribe()
  })

  it('suppresses notifications when an error appears or clears with notifyOnChangeProps set to none', async () => {
    const error = new Error('fetch failed')
    const observer = new QueryObserver(queryClient, {
      queryKey: createKey(),
      queryFn: vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('data'),
      notifyOnChangeProps: 'none',
      retry: false,
    })
    const listener = vi.fn<(result: QueryObserverResult) => void>()
    const unsubscribe = observer.subscribe(listener)

    await vi.advanceTimersByTimeAsync(0)

    expect(observer.getCurrentResult().error).toBe(error)
    expect(listener).not.toHaveBeenCalled()

    await observer.refetch()

    expect(observer.getCurrentResult().error).toBeNull()
    expect(listener).not.toHaveBeenCalled()

    unsubscribe()
  })

  it('should use placeholderData as non-cache data when pending a query with no data', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      placeholderData: 'placeholder',
    })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 'placeholder',
    })

    const results: Array<QueryObserverResult<unknown>> = []

    const unsubscribe = observer.subscribe((x) => {
      results.push(x)
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()

    expect(results).toHaveLength(2)
    expect(results[0]).toMatchObject({ status: 'success', data: 'placeholder' })
    expect(results[1]).toMatchObject({ status: 'success', data: 'data' })
  })

  it('should structurally share placeholder data', () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
      queryFn: () => 'data',
      placeholderData: {},
    })

    const firstData = observer.getCurrentResult().data

    observer.setOptions({
      queryKey: key,
      queryFn: defaultQueryFn,
      placeholderData: {},
    })

    const secondData = observer.getCurrentResult().data

    expect(firstData).toBe(secondData)
  })

  it('should throw an error if enabled option type is not valid', () => {
    const key = createKey()

    expect(
      () =>
        new QueryObserver(queryClient, {
          queryKey: key,
          queryFn: () => 'data',
          // @ts-expect-error
          enabled: null,
        }),
    ).toThrow('Expected enabled to be a boolean')
  })

  it('should return the current query from getCurrentQuery', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
    })

    expect(observer.getCurrentQuery().queryKey).toStrictEqual(key)
  })

  it('should throw an error if throwOnError option is true', async () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => Promise.reject<unknown>('error'),
      retry: false,
    })

    let error: string | null = null
    try {
      await observer.refetch({ throwOnError: true })
    } catch (err) {
      error = err as string
    }

    expect(error).toBe('error')
  })

  it('should not refetch in background if refetchIntervalInBackground is false', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')

    focusManager.setFocused(false)
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      refetchIntervalInBackground: false,
      refetchInterval: 10,
    })

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(30)
    expect(queryFn).toHaveBeenCalledTimes(1)

    // Clean-up
    unsubscribe()
    focusManager.setFocused(true)
  })

  it('should not use replaceEqualDeep for select value when structuralSharing option is true', async () => {
    const key = createKey()

    const data = { value: 'data' }
    const selectedData = { value: 'data' }

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => data,
      select: () => data,
    })

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult().data).toBe(data)

    observer.setOptions({
      queryKey: key,
      queryFn: () => data,
      structuralSharing: false,
      select: () => selectedData,
    })

    await observer.refetch()
    expect(observer.getCurrentResult().data).toBe(selectedData)

    unsubscribe()
  })

  it('should not use replaceEqualDeep for select value when structuralSharing option is true and placeholderData is defined', () => {
    const key = createKey()

    const data = { value: 'data' }
    const selectedData1 = { value: 'data' }
    const selectedData2 = { value: 'data' }
    const placeholderData1 = { value: 'data' }
    const placeholderData2 = { value: 'data' }

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => data,
      select: () => data,
    })

    observer.setOptions({
      queryKey: key,
      queryFn: () => data,
      select: () => {
        return selectedData1
      },
      placeholderData: placeholderData1,
    })

    observer.setOptions({
      queryKey: key,
      queryFn: () => data,
      select: () => {
        return selectedData2
      },
      placeholderData: placeholderData2,
      structuralSharing: false,
    })
    expect(observer.getCurrentResult().data).toBe(selectedData2)
  })

  it('should pass the correct previous queryKey (from prevQuery) to placeholderData function params with select', async () => {
    const results: Array<QueryObserverResult> = []
    const keys: Array<ReadonlyArray<unknown> | null> = []

    const key1 = createKey()
    const key2 = createKey()

    const data1 = { value: 'data1' }
    const data2 = { value: 'data2' }

    const observer = new QueryObserver(queryClient, {
      queryKey: key1,
      queryFn: () => data1,
      placeholderData: (prev, prevQuery) => {
        keys.push(prevQuery?.queryKey || null)
        return prev
      },
      select: (data) => data.value,
    })

    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)

    observer.setOptions({
      queryKey: key2,
      queryFn: () => data2,
      placeholderData: (prev, prevQuery) => {
        keys.push(prevQuery?.queryKey || null)
        return prev
      },
      select: (data) => data.value,
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    expect(results).toHaveLength(4)
    expect(keys).toHaveLength(3)
    expect(keys[0]).toBeNull() // First Query - status: 'pending', fetchStatus: 'idle'
    expect(keys[1]).toBeNull() // First Query - status: 'pending', fetchStatus: 'fetching'
    expect(keys[2]).toBe(key1) // Second Query - status: 'pending', fetchStatus: 'fetching'

    expect(results[0]).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'fetching',
    }) // Initial fetch
    expect(results[1]).toMatchObject({
      data: 'data1',
      status: 'success',
      fetchStatus: 'idle',
    }) // Successful fetch
    expect(results[2]).toMatchObject({
      data: 'data1',
      status: 'success',
      fetchStatus: 'fetching',
    }) // Fetch for new key, but using previous data as placeholder
    expect(results[3]).toMatchObject({
      data: 'data2',
      status: 'success',
      fetchStatus: 'idle',
    }) // Successful fetch for new key
  })

  it('should pass the correct previous data to placeholderData function params when select function is used in conjunction', async () => {
    const results: Array<QueryObserverResult> = []

    const key1 = createKey()
    const key2 = createKey()

    const data1 = { value: 'data1' }
    const data2 = { value: 'data2' }

    let selectCount = 0

    const observer = new QueryObserver(queryClient, {
      queryKey: key1,
      queryFn: () => data1,
      placeholderData: (prev) => prev,
      select: (data) => {
        selectCount++
        return data.value
      },
    })

    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)

    observer.setOptions({
      queryKey: key2,
      queryFn: () => data2,
      placeholderData: (prev) => prev,
      select: (data) => {
        selectCount++
        return data.value
      },
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()

    expect(results).toHaveLength(4)
    expect(results[0]).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'fetching',
    }) // Initial fetch
    expect(results[1]).toMatchObject({
      data: 'data1',
      status: 'success',
      fetchStatus: 'idle',
    }) // Successful fetch
    expect(results[2]).toMatchObject({
      data: 'data1',
      status: 'success',
      fetchStatus: 'fetching',
    }) // Fetch for new key, but using previous data as placeholder
    expect(results[3]).toMatchObject({
      data: 'data2',
      status: 'success',
      fetchStatus: 'idle',
    }) // Successful fetch for new key

    // it's 3 because select is an inline function
    expect(selectCount).toBe(3)
  })

  it('should use cached selectResult when switching between queries and placeholderData returns previousData', async () => {
    const results: Array<QueryObserverResult> = []

    const key1 = createKey()
    const key2 = createKey()

    const data1 = { value: 'data1' }
    const data2 = { value: 'data2' }

    const stableSelect = vi.fn<(data: { value: string }) => string>(
      (data: { value: string }) => data.value,
    )

    const observer = new QueryObserver(queryClient, {
      queryKey: key1,
      queryFn: () => data1,
      placeholderData: (prev) => prev,
      select: stableSelect,
    })

    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)

    observer.setOptions({
      queryKey: key2,
      queryFn: () => data2,
      placeholderData: (prev) => prev,
      select: stableSelect,
    })
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()

    expect(results).toHaveLength(4)
    expect(results[0]).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'fetching',
    }) // Initial fetch
    expect(results[1]).toMatchObject({
      data: 'data1',
      status: 'success',
      fetchStatus: 'idle',
    }) // Successful fetch
    expect(results[2]).toMatchObject({
      data: 'data1',
      status: 'success',
      fetchStatus: 'fetching',
    }) // Fetch for new key, but using previous data as placeholder
    expect(results[3]).toMatchObject({
      data: 'data2',
      status: 'success',
      fetchStatus: 'idle',
    }) // Successful fetch for new key

    expect(stableSelect).toHaveBeenCalledTimes(2)
    expect(stableSelect.mock.calls[0]![0]).toStrictEqual(data1)
    expect(stableSelect.mock.calls[1]![0]).toStrictEqual(data2)
  })

  it('should notify cache listeners when setOptions is called', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })

    const spy = vi.fn<(event: QueryCacheNotifyEvent) => void>()
    const unsubscribe = queryClient.getQueryCache().subscribe(spy)
    observer.setOptions({
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
      refetchInterval: 10,
    })

    const query = queryClient.getQueryCache().find({ queryKey: key })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith({
      type: 'observerOptionsUpdated',
      query,
      observer,
    })

    unsubscribe()
  })

  it('should not be stale for disabled observers', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
    })

    const result = observer.getCurrentResult()
    expect(result.isStale).toBe(false)
  })

  it('should not schedule timers for disabled observers', () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data', {
      updatedAt: Date.now() - 20,
    })

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      enabled: false,
      staleTime: 10,
      refetchInterval: 10,
    })
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')

    const unsubscribe = observer.subscribe(vi.fn())
    expect(setTimeoutSpy).not.toHaveBeenCalled()
    expect(setIntervalSpy).not.toHaveBeenCalled()

    unsubscribe()
  })

  it('should not schedule timers on the server', () => {
    const resetIsServer = setIsServer(true)

    try {
      const key = createKey()
      queryClient.setQueryData(key, 'data')

      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: defaultQueryFn,
        staleTime: 10,
        refetchInterval: 10,
      })
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')

      const unsubscribe = observer.subscribe(vi.fn())
      expect(setTimeoutSpy).not.toHaveBeenCalled()
      expect(setIntervalSpy).not.toHaveBeenCalled()

      unsubscribe()
    } finally {
      resetIsServer()
    }
  })

  it('should keep the stale timer when data arrives, and start it again for that data', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      staleTime: 20,
    })
    const unsubscribe = observer.subscribe(vi.fn())

    await vi.advanceTimersByTimeAsync(15)
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    queryClient.setQueryData(key, 2)
    expect(setTimeoutSpy).not.toHaveBeenCalled()

    // The timer of the first data fires
    await vi.advanceTimersByTimeAsync(6)
    expect(observer.getCurrentResult()).toMatchObject({
      data: 2,
      isStale: false,
    })

    await vi.advanceTimersByTimeAsync(15)
    expect(observer.getCurrentResult()).toMatchObject({
      data: 2,
      isStale: true,
    })

    unsubscribe()
  })

  it('should not start the stale timer again and again when staleTime exceeds the limit of setTimeout', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: defaultQueryFn,
      staleTime: 30 * 24 * 60 * 60 * 1000,
    })
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const unsubscribe = observer.subscribe(vi.fn())

    // A longer delay than 24.8 days fires at once
    await vi.advanceTimersByTimeAsync(100)
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('should allow staleTime as a function', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () =>
        sleep(5).then(() => ({
          data: 'data',
          staleTime: 20,
        })),
      staleTime: (query) => query.state.data?.staleTime ?? 0,
    })
    const results: Array<QueryObserverResult<unknown>> = []
    const unsubscribe = observer.subscribe((x) => {
      if (x.data) {
        results.push(x)
      }
    })
    await vi.advanceTimersByTimeAsync(25)
    expect(results[0]?.isStale).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(results[1]?.isStale).toBe(true)

    unsubscribe()
  })

  it('should not see queries as stale is staleTime is Static', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () =>
        sleep(5).then(() => ({
          data: 'data',
        })),
      staleTime: 'static',
    })
    const result = observer.getCurrentResult()
    expect(result.isStale).toBe(true) // no data = stale

    const results: Array<QueryObserverResult<unknown>> = []
    const unsubscribe = observer.subscribe((x) => {
      if (x.data) {
        results.push(x)
      }
    })
    await vi.advanceTimersByTimeAsync(5)
    expect(results[0]?.isStale).toBe(false)

    unsubscribe()
  })

  it('should not refetch on reconnect by default when networkMode is always', () => {
    const options = { queryKey: createKey(), queryFn: () => 'data' }
    const observer = new QueryObserver(queryClient, options)
    expect(observer.shouldFetchOnReconnect()).toBe(true)

    observer.setOptions({ ...options, networkMode: 'always' })
    expect(observer.shouldFetchOnReconnect()).toBe(false)

    observer.setOptions({
      ...options,
      networkMode: 'always',
      refetchOnReconnect: true,
    })
    expect(observer.shouldFetchOnReconnect()).toBe(true)
  })

  it('should return true from shouldFetchOnWindowFocus when refetchOnWindowFocus is true', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      refetchOnWindowFocus: true,
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(true)
  })

  it('should return false from shouldFetchOnWindowFocus when refetchOnWindowFocus is false', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      refetchOnWindowFocus: false,
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(false)
  })

  it('should return true from shouldFetchOnWindowFocus when refetchOnWindowFocus is "always" even if the query is fresh', async () => {
    const key = createKey()

    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      staleTime: Infinity,
      refetchOnWindowFocus: 'always',
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(true)
  })

  it('should return false from shouldFetchOnWindowFocus when the query is disabled even if refetchOnWindowFocus is "always"', () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      enabled: false,
      refetchOnWindowFocus: 'always',
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(false)
  })

  it('should return true from shouldFetchOnWindowFocus when refetchOnWindowFocus is a function returning true', () => {
    const key = createKey()
    const refetchOnWindowFocus = vi.fn<() => boolean>(() => true)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      refetchOnWindowFocus,
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(true)
    expect(refetchOnWindowFocus).toHaveBeenCalledWith(
      queryClient.getQueryCache().find({ queryKey: key }),
    )
  })

  it('should return false from shouldFetchOnWindowFocus when refetchOnWindowFocus is a function returning false', () => {
    const key = createKey()
    const refetchOnWindowFocus = vi.fn<() => boolean>(() => false)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      refetchOnWindowFocus,
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(false)
    expect(refetchOnWindowFocus).toHaveBeenCalledWith(
      queryClient.getQueryCache().find({ queryKey: key }),
    )
  })

  it('should return true from shouldFetchOnWindowFocus when refetchOnWindowFocus is a function returning "always" even if the query is fresh', async () => {
    const key = createKey()
    const refetchOnWindowFocus = vi.fn<() => 'always'>(() => 'always' as const)

    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      staleTime: Infinity,
      refetchOnWindowFocus,
    })

    expect(observer.shouldFetchOnWindowFocus()).toBe(true)
    expect(refetchOnWindowFocus).toHaveBeenCalledWith(
      queryClient.getQueryCache().find({ queryKey: key }),
    )
  })

  it('should tell the error of the first load from the error of a refetch', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => Promise.reject(new Error('failed')),
      retry: false,
    })
    expect(observer.getCurrentResult()).toMatchObject({
      isPending: true,
      isLoading: false,
    })

    const unsubscribe = observer.subscribe(() => undefined)
    expect(observer.getCurrentResult()).toMatchObject({
      isLoading: true,
      isRefetching: false,
      isLoadingError: false,
      isRefetchError: false,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      isLoading: false,
      isRefetching: false,
      isLoadingError: true,
      isRefetchError: false,
    })

    queryClient.setQueryData(key, 'data')
    void observer.refetch()
    expect(observer.getCurrentResult()).toMatchObject({
      isLoading: false,
      isRefetching: true,
      isLoadingError: false,
      isRefetchError: false,
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(observer.getCurrentResult()).toMatchObject({
      isLoading: false,
      isRefetching: false,
      isLoadingError: false,
      isRefetchError: true,
    })
    unsubscribe()
  })

  it('should fetch and return optimistic result via fetchOptimistic', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
    })

    const result = await fetchOptimistic(queryClient, observer, {
      queryKey: key,
      queryFn: () => 'data',
    })

    expect(result.status).toBe('success')
    expect(result.data).toBe('data')
  })

  it('should use the supplied queryFn via fetchOptimistic after the query is recreated', async () => {
    const key = createKey()
    const error = new Error('401 Unauthorized')
    const queryFn = vi.fn<() => Promise<never>>(() => Promise.reject(error))
    const options = {
      queryKey: key,
      queryFn,
      retry: false,
      staleTime: Infinity,
    }

    queryClient.setQueryData(key, 'data')

    const observer = new QueryObserver(queryClient, options)
    const unsubscribe = observer.subscribe(noop)

    queryClient.removeQueries({ queryKey: key })
    // Broadcast can recreate the query without a queryFn before the observer updates.
    queryClient.getQueryCache().build(queryClient, {
      queryKey: key,
      retry: false,
    })

    await expect(fetchOptimistic(queryClient, observer, options)).rejects.toBe(
      error,
    )
    expect(queryFn).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('should resolve fetchOptimistic with the refetched data when another observer is added', async () => {
    const options = {
      queryKey: createKey(),
      queryFn: () => sleep(10).then(() => 'new'),
    }
    queryClient.setQueryData(options.queryKey, 'old')
    const observer = new QueryObserver(queryClient, options)
    const unsubscribe = observer.subscribe(noop)

    const promise = fetchOptimistic(queryClient, observer, options)
    const unsubscribeOther = new QueryObserver(queryClient, options).subscribe(
      noop,
    )
    await vi.advanceTimersByTimeAsync(10)

    await expect(promise).resolves.toMatchObject({ data: 'new' })

    unsubscribe()
    unsubscribeOther()
  })

  it('should reject fetchOptimistic without adding the query again when the cache is cleared', async () => {
    const options = {
      queryKey: createKey(),
      queryFn: () => sleep(10).then(() => 'new'),
    }
    queryClient.setQueryData(options.queryKey, 'old')
    const observer = new QueryObserver(queryClient, options)
    const unsubscribe = observer.subscribe(noop)

    const promise = fetchOptimistic(queryClient, observer, options)
    queryClient.clear()

    await expect(promise).rejects.toBeInstanceOf(CancelledError)
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)

    unsubscribe()
  })

  it('should resolve fetchOptimistic with cached data while the fetch continues', async () => {
    const key = createKey()

    const queryFn = () => sleep(100).then(() => 'fetched')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
    })

    const promise = fetchOptimistic(queryClient, observer, {
      queryKey: key,
      queryFn,
    })

    await vi.advanceTimersByTimeAsync(10)

    queryClient.setQueryData(key, 'cached')

    const result = await promise

    expect(result).toMatchObject({
      data: 'cached',
      status: 'success',
      fetchStatus: 'fetching',
    })

    expect(queryClient.getQueryState(key)?.fetchStatus).toBe('fetching')
    await vi.advanceTimersByTimeAsync(100)
    expect(queryClient.getQueryData(key)).toBe('fetched')
    expect(queryClient.getQueryState(key)?.fetchStatus).toBe('idle')
  })

  it('notifies listeners of errors when only data is tracked', async () => {
    const key = createKey()
    const results: Array<QueryObserverResult> = []
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => Promise.reject('error'),
      retry: false,
    })

    const trackedResult = observer.trackResult(
      observer.getCurrentResult(),
      (prop) => {
        if (prop === 'data') {
          observer.trackProp(prop)
        }
      },
    )

    trackedResult.data

    const unsubscribe = observer.subscribe((result) => {
      results.push(result)
    })
    await vi.advanceTimersByTimeAsync(0)
    const lastResult = results[results.length - 1]
    expect(lastResult?.status).toBe('error')

    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      status: 'error',
      error: 'error',
    })

    unsubscribe()
  })

  it('should not refetch on mount when retryOnMount is false and query is in error state', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<never>>(() => Promise.reject('error'))

    // First observer causes query to fail
    const firstObserver = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      retry: false,
    })
    const unsubscribeFirst = firstObserver.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryState(key)?.status).toBe('error')

    unsubscribeFirst()

    // New observer with retryOnMount: false should not refetch
    const secondObserver = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      retry: false,
      retryOnMount: false,
    })
    const unsubscribeSecond = secondObserver.subscribe(vi.fn())
    await vi.advanceTimersByTimeAsync(0)

    // queryFn should still have been called only once (no refetch)
    expect(queryFn).toHaveBeenCalledTimes(1)

    unsubscribeSecond()
  })

  it('should not refetchOnMount when set to "always" when staleTime is Static', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => string>(() => 'data')
    queryClient.setQueryData(key, 'initial')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: 'static',
      refetchOnMount: 'always',
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(0)

    unsubscribe()
  })

  it('should not refetchOnWindowFocus when staleTime is static and query has background error', async () => {
    const key = createKey()
    let callCount = 0
    const queryFn = vi.fn<() => Promise<string>>(() => {
      callCount++
      if (callCount === 1) {
        return Promise.resolve('data')
      }
      return Promise.reject(new Error('background error'))
    })

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: 'static',
      refetchOnWindowFocus: true,
      retry: false,
    })

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(observer.getCurrentResult().data).toBe('data')
    expect(observer.getCurrentResult().status).toBe('success')

    await observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(observer.getCurrentResult().status).toBe('error')
    expect(observer.getCurrentResult().data).toBe('data')

    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(2)

    unsubscribe()
  })

  it('should refetchOnWindowFocus when query has background error and staleTime is not static', async () => {
    const key = createKey()
    let callCount = 0
    const queryFn = vi.fn<() => Promise<string>>(() => {
      callCount++
      if (callCount === 1) {
        return Promise.resolve('data')
      }
      if (callCount === 2) {
        return Promise.reject(new Error('background error'))
      }
      return Promise.resolve('new data')
    })

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: 1000,
      refetchOnWindowFocus: true,
      retry: false,
    })

    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(observer.getCurrentResult().data).toBe('data')
    expect(observer.getCurrentResult().status).toBe('success')

    await observer.refetch()
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(observer.getCurrentResult().status).toBe('error')
    expect(observer.getCurrentResult().data).toBe('data')

    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(3)

    unsubscribe()
  })

  it('should set fetchStatus to idle before the first fetch when _subscribed is false', () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      _subscribed: false,
    })

    const result = observer.getCurrentResult()
    expect(result.fetchStatus).toBe('idle')
  })

  it('should return isEnabled depending on enabled being resolved', () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      enabled: () => false,
    })

    const result = observer.getCurrentResult()
    expect(result.isEnabled).toBe(false)
  })

  it('should return isEnabled as true per default', () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
    })

    const result = observer.getCurrentResult()
    expect(result.isEnabled).toBe(true)
  })

  it('should not notify again when a result reader that already read the change is committed', () => {
    const queryKey = createKey()
    const options = queryClient.defaultQueryOptions({
      queryKey,
      queryFn: defaultQueryFn,
      enabled: false,
      notifyOnChangeProps: 'all',
    })
    const observer = new QueryObserver(queryClient, options)
    const listener = vi.fn<(result: QueryObserverResult) => void>()
    const cacheListener = vi.fn<(event: QueryCacheNotifyEvent) => void>()
    observer.subscribe(listener)
    queryClient.getQueryCache().subscribe(cacheListener)

    const reader = observer.createResultReader(options)
    queryClient.setQueryData(queryKey, 'data')
    vi.advanceTimersByTime(0)
    const result = reader.getSnapshot()
    expect(result.data).toBe('data')
    listener.mockClear()
    cacheListener.mockClear()

    reader.commit()
    vi.advanceTimersByTime(0)
    expect(listener).not.toHaveBeenCalled()
    expect(cacheListener).not.toHaveBeenCalled()
    expect(reader.getSnapshot()).toBe(result)
  })

  it('should read changed cache data without updating currentResult in a result reader', () => {
    const key = createKey()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
    })

    const defaultedOptions = queryClient.defaultQueryOptions({
      queryKey: key,
      queryFn: () => 'data',
    })

    // First render: no data yet
    const initialResult = observer
      .createResultReader(defaultedOptions)
      .getSnapshot()
    expect(initialResult.data).toBeUndefined()
    const currentResult = observer.getCurrentResult()

    // Another component sets data (e.g., dependent query resolved)
    queryClient.setQueryData(key, 'updated')

    // Reading picks up the cache update without changing the committed result.
    const updatedResult = observer
      .createResultReader(defaultedOptions)
      .getSnapshot()
    expect(updatedResult.data).toBe('updated')
    expect(observer.getCurrentResult()).toBe(currentResult)
    expect(observer.getCurrentResult().data).toBeUndefined()

    observer.updateResult()
    expect(observer.getCurrentResult().data).toBe('updated')
  })

  describe('StrictMode behavior', () => {
    it('should deduplicate calls to queryFn', async () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(50).then(() => 'data'),
      )
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn,
      })

      const unsubscribe1 = observer.subscribe(vi.fn())
      await vi.advanceTimersByTimeAsync(5)
      unsubscribe1()

      // replicate strict mode behavior
      await vi.advanceTimersByTimeAsync(5)
      const unsubscribe2 = observer.subscribe(vi.fn())
      await vi.advanceTimersByTimeAsync(40)
      expect(queryClient.getQueryState(key)).toMatchObject({
        status: 'success',
        data: 'data',
      })

      expect(queryFn).toHaveBeenCalledTimes(1)

      unsubscribe2()
    })

    it('should resolve with data when signal was consumed', async () => {
      const key = createKey()
      const queryFn = vi.fn<QueryFunction<string>>(({ signal }) =>
        sleep(50).then(() => 'data' + String(signal)),
      )
      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn,
      })

      const unsubscribe1 = observer.subscribe(vi.fn())
      await vi.advanceTimersByTimeAsync(5)
      unsubscribe1()

      // replicate strict mode behavior
      await vi.advanceTimersByTimeAsync(5)
      const unsubscribe2 = observer.subscribe(vi.fn())
      await vi.advanceTimersByTimeAsync(50)
      expect(queryClient.getQueryState(key)).toMatchObject({
        status: 'success',
        data: 'data[object AbortSignal]',
      })

      expect(queryFn).toHaveBeenCalledTimes(2)

      unsubscribe2()
    })
  })

  it('should keep a placeholder that select maps to undefined', async () => {
    const key = createKey()
    const options = (id: string) =>
      queryClient.defaultQueryOptions({
        queryKey: [...key, id],
        queryFn: () => [id],
        enabled: id !== '',
        placeholderData: keepPreviousData,
        select: (items: Array<string>) => items.find((item) => item === id),
      })
    const observer = new QueryObserver(queryClient, options('a'))
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)

    // 'b' is still loading, '' is disabled. What useQuery does on every
    // render: an optimistic result, then the options
    for (const id of ['b', '']) {
      for (let i = 0; i < 2; i++) {
        expect(
          observer.createResultReader(options(id)).getSnapshot().status,
        ).toBe('success')
        observer.setOptions(options(id))
        expect(observer.getCurrentResult()).toMatchObject({
          status: 'success',
          isPlaceholderData: true,
          data: undefined,
        })
      }
      await vi.advanceTimersByTimeAsync(0)
    }

    // A new placeholderData is not memoized, so its undefined means pending
    observer.setOptions({ ...options(''), placeholderData: () => undefined })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      isPlaceholderData: false,
      data: undefined,
    })

    unsubscribe()
  })

  it('should settle fetchOptimistic with the fetched data when options fail for data that was set', async () => {
    const key = createKey()
    const options = {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'fetched'),
      enabled: (query: { state: { data?: unknown } }) => {
        if (query.state.data === 'set') {
          throw new Error('enabled')
        }
        return true
      },
    }
    const promise = fetchOptimistic(
      queryClient,
      new QueryObserver(queryClient, options),
      options,
    )

    expect(() => queryClient.setQueryData(key, 'set')).toThrow('enabled')
    await vi.advanceTimersByTimeAsync(10)

    await expect(promise).resolves.toMatchObject({ data: 'fetched' })
  })

  it('should pass the newest result to every listener when the first one changes the data', () => {
    const queryKey = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey,
      queryFn: () => 'fetched',
      enabled: false,
    })
    const results: Array<string | undefined> = []
    observer.subscribe(({ data }) => {
      if (data === 'first') {
        queryClient.setQueryData(queryKey, 'second')
      }
    })
    observer.subscribe(({ data }) => results.push(data))

    queryClient.setQueryData(queryKey, 'first')

    expect(results).toStrictEqual(['second', 'second'])
  })

  it('should not keep the data from before its subscription in memory after a refetch', async () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const queryKey = createKey()
    const oldData = new WeakRef(
      queryClient.setQueryData(queryKey, { value: 'old' })!,
    )
    const observer = new QueryObserver(queryClient, {
      queryKey,
      queryFn: () => ({ value: 'new' }),
    })
    const unsubscribe = observer.subscribe(() => undefined)
    expect(observer.getCurrentResult().isFetchedAfterMount).toBe(false)

    await vi.advanceTimersByTimeAsync(0)
    gc()

    expect(observer.getCurrentResult()).toMatchObject({
      data: { value: 'new' },
      isFetchedAfterMount: true,
    })
    expect(oldData.deref()).toBeUndefined()
    unsubscribe()
  })
})
