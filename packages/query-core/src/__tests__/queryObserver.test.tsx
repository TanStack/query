import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryClient,
  QueryObserver,
  focusManager,
  keepPreviousData,
  noop,
  timeoutManager,
} from '..'
import { setIsServer } from './utils'
import type {
  QueryCacheNotifyEvent,
  QueryFunction,
  QueryObserverResult,
} from '..'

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
      enabled: false,
      select: () => {
        throw new Error('selection failed')
      },
    }
    const observer = new QueryObserver(queryClient, options)
    expect(observer.getCurrentResult().error?.message).toBe('selection failed')

    observer.setOptions({ ...options, queryKey: createKey() })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'pending',
      error: null,
    })

    observer.setOptions(options)
    expect(observer.getCurrentResult().error?.message).toBe('selection failed')
  })

  it('should expose a falsy error thrown by select in the result', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      select: () => {
        throw ''
      },
    })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      isError: true,
      error: '',
    })
  })

  it('should expose a null thrown by select as an error', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      select: () => {
        throw null
      },
    })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      isError: true,
      error: null,
    })
  })

  it('should stamp a null thrown by select instead of reusing the success timestamp', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      select: (data) => data,
    })
    expect(observer.getCurrentResult().isSuccess).toBe(true)

    observer.setOptions({
      queryKey,
      select: () => {
        throw null
      },
    })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'error',
      isError: true,
      error: null,
    })
    expect(observer.getCurrentResult().errorUpdatedAt).toBeGreaterThan(0)
  })

  it('should not notify again when select throws the same NaN', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      select: () => {
        throw NaN
      },
    })
    const listener = vi.fn()
    observer.subscribe(listener)
    expect(listener).toHaveBeenCalledTimes(1)

    const result = observer.getCurrentResult()
    expect(result.isError).toBe(true)
    expect(Object.is(result.error, NaN)).toBe(true)

    observer.updateResult()
    observer.updateResult()

    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('should not notify error-tracking listeners for an unchanged NaN error', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      notifyOnChangeProps: ['error'],
      select: () => {
        throw NaN
      },
    })
    const listener = vi.fn()
    observer.subscribe(listener)

    queryClient.setQueryData(queryKey, 2)

    expect(listener).not.toHaveBeenCalled()
  })

  it('should return raw placeholder data when select is removed', () => {
    const queryKey = createKey()
    const options = {
      queryKey,
      enabled: false,
      placeholderData: 1,
      select: (data: number) => data * 10,
    }
    const observer = new QueryObserver(queryClient, options)
    expect(observer.getCurrentResult()).toMatchObject({
      data: 10,
      isPlaceholderData: true,
    })

    observer.setOptions({ ...options, select: undefined })

    expect(observer.getCurrentResult().data).toBe(1)
  })

  it('should notify throwOnError listeners when a null error appears', async () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      enabled: false,
      throwOnError: true,
      notifyOnChangeProps: ['data'],
      select: (data: number) => {
        if (data === 2) {
          throw null
        }
        return data
      },
    })
    const listener = vi.fn()
    observer.subscribe(listener)
    await vi.advanceTimersByTimeAsync(0)
    const callsBefore = listener.mock.calls.length

    queryClient.setQueryData(queryKey, 2)
    await vi.advanceTimersByTimeAsync(0)

    expect(listener).toHaveBeenCalledTimes(callsBefore + 1)
  })

  it('should notify when fetching ends with a retained selector error', async () => {
    const queryKey = createKey()
    let resolveFetch!: (data: number) => void
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      queryFn: () =>
        new Promise<number>((resolve) => {
          resolveFetch = resolve
        }),
      enabled: false,
      throwOnError: true,
      notifyOnChangeProps: ['data'],
      select: (data: number) => {
        if (data === 2) {
          throw null
        }
        return data
      },
    })
    const listener = vi.fn()
    observer.subscribe(listener)
    await vi.advanceTimersByTimeAsync(0)

    const fetchPromise = observer.refetch()
    queryClient.setQueryData(queryKey, 2)
    await vi.advanceTimersByTimeAsync(0)
    const callsWhileFetching = listener.mock.calls.length

    resolveFetch(2)
    await fetchPromise
    await vi.advanceTimersByTimeAsync(0)

    expect(listener.mock.calls.length).toBe(callsWhileFetching + 1)
  })

  it('should clear a select error when the selector is removed', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey,
      select: () => {
        throw ''
      },
    })
    expect(observer.getCurrentResult().isError).toBe(true)

    observer.setOptions({ queryKey })

    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      isError: false,
      error: null,
      data: 1,
    })
  })

  it('should not crash when the first select throws undefined', () => {
    const queryKey = createKey()
    queryClient.setQueryData(queryKey, 1)
    const observer = new QueryObserver(queryClient, { queryKey })

    expect(() =>
      observer.getOptimisticResult({
        ...queryClient.defaultQueryOptions({ queryKey }),
        select: () => {
          throw undefined
        },
      }),
    ).not.toThrow()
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
      enabled: false,
    })
    const results: Array<QueryObserverResult<unknown>> = []
    const unsubscribe = observer.subscribe((x) => {
      results.push(x)
    })
    observer.setOptions({ queryKey: key, enabled: false, staleTime: 10 })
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

  it('should stop retry when unsubscribing', async () => {
    const key = createKey()
    let count = 0
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => {
        count++
        return Promise.reject<unknown>('reject')
      },
      retry: 10,
      retryDelay: 50,
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(50)
    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    expect(count).toBe(2)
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

  it('should notify listeners when notifyOnChangeProps is a function returning props that changed', async () => {
    const key = createKey()

    queryClient.setQueryData(key, 'data')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'new data'),
      staleTime: Infinity,
      notifyOnChangeProps: () => ['data'],
    })
    const listener =
      vi.fn<(result: QueryObserverResult<string, Error>) => void>()

    const unsubscribe = observer.subscribe(listener)
    listener.mockClear()

    observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('should not notify listeners when notifyOnChangeProps is a function returning props that did not change', async () => {
    const key = createKey()

    queryClient.setQueryData(key, 'data')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
      staleTime: Infinity,
      notifyOnChangeProps: () => ['data'],
    })
    const listener =
      vi.fn<(result: QueryObserverResult<string, Error>) => void>()

    const unsubscribe = observer.subscribe(listener)
    listener.mockClear()

    observer.refetch()
    await vi.advanceTimersByTimeAsync(10)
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

    observer.setOptions({ queryKey: key, placeholderData: {} })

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
      enabled: false,
    })

    const spy = vi.fn<(event: QueryCacheNotifyEvent) => void>()
    const unsubscribe = queryClient.getQueryCache().subscribe(spy)
    observer.setOptions({ queryKey: key, enabled: false, refetchInterval: 10 })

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
      enabled: false,
      staleTime: 10,
      refetchInterval: 10,
    })
    const setTimeoutSpy = vi.spyOn(timeoutManager, 'setTimeout')
    const setIntervalSpy = vi.spyOn(timeoutManager, 'setInterval')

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
        staleTime: 10,
        refetchInterval: 10,
      })
      const setTimeoutSpy = vi.spyOn(timeoutManager, 'setTimeout')
      const setIntervalSpy = vi.spyOn(timeoutManager, 'setInterval')

      const unsubscribe = observer.subscribe(vi.fn())
      expect(setTimeoutSpy).not.toHaveBeenCalled()
      expect(setIntervalSpy).not.toHaveBeenCalled()

      unsubscribe()
    } finally {
      resetIsServer()
    }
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

  it('should fetch and return optimistic result via fetchOptimistic', async () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
    })

    const result = await observer.fetchOptimistic({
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

    await expect(observer.fetchOptimistic(options)).rejects.toBe(error)
    expect(queryFn).toHaveBeenCalledTimes(1)

    unsubscribe()
  })

  it('should resolve fetchOptimistic with cached data while the fetch continues', async () => {
    const key = createKey()

    const queryFn = () => sleep(100).then(() => 'fetched')

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
    })

    const promise = observer.fetchOptimistic({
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

  it('should track error prop when throwOnError is true', async () => {
    const key = createKey()
    const results: Array<QueryObserverResult> = []
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => Promise.reject('error'),
      retry: false,
      throwOnError: true,
    })

    const trackedResult = observer.trackResult(
      observer.getCurrentResult(),
      (prop) => {
        if (prop === 'data' || prop === 'status') {
          observer.trackProp(prop)
        }
      },
    )

    trackedResult.data
    trackedResult.status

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

  it('should not track error prop when throwOnError is not set', async () => {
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

    // Without throwOnError, `error` is not auto-added to trackedProps.
    // Since only `data` is tracked and it did not change (stayed undefined),
    // the listener is not invoked even though `error` prop changed.
    expect(results).toHaveLength(0)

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

  it('should set fetchStatus to idle when _optimisticResults is isRestoring', () => {
    const key = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => 'data',
      _optimisticResults: 'isRestoring',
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

  it('should update currentResult when getOptimisticResult is called with changed data', () => {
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
    const initialResult = observer.getOptimisticResult(defaultedOptions)
    expect(initialResult.data).toBeUndefined()

    // Another component sets data (e.g., dependent query resolved)
    queryClient.setQueryData(key, 'updated')

    // Re-render: getOptimisticResult should pick up the new data and update currentResult
    const updatedResult = observer.getOptimisticResult(defaultedOptions)
    expect(updatedResult.data).toBe('updated')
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
        expect(observer.getOptimisticResult(options(id)).status).toBe('success')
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

  it('should not leak a cached selection into a query without data', () => {
    const keyA = createKey()
    const keyB = createKey()
    queryClient.setQueryData(keyA, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      select: (data) => data * 10,
    })
    expect(observer.getCurrentResult().data).toBe(10)

    // Switch to B while it has no data; the cached selection from A must be
    // cleared so it cannot leak when B's selector later throws.
    observer.setOptions({
      queryKey: keyB,
      select: () => {
        throw ''
      },
    })
    queryClient.setQueryData(keyB, 2)
    observer.updateResult()

    expect(observer.getCurrentResult().error).toBe('')
    expect(observer.getCurrentResult().data).toBeUndefined()
  })

  it('should keep the live selection when fetchOptimistic runs without a selector', async () => {
    const keyA = createKey()
    const keyB = createKey()
    queryClient.setQueryData(keyA, 1)
    let shouldThrow = false
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      select: () => {
        if (shouldThrow) throw new Error('select failed')
        return 10
      },
    })
    expect(observer.getCurrentResult().data).toBe(10)
    const unsubscribe = observer.subscribe(() => {})

    await observer.fetchOptimistic({
      queryKey: keyB,
      queryFn: () => 'b',
    })

    // A's cached selection survives the optimistic fetch for B.
    shouldThrow = true
    queryClient.setQueryData(keyA, 2)
    observer.updateResult()
    expect(observer.getCurrentResult().data).toBe(10)
    unsubscribe()
  })

  it('should not apply the live selector error to a selector-free optimistic result', async () => {
    const keyA = createKey()
    const keyB = createKey()
    queryClient.setQueryData(keyA, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      select: () => {
        throw new Error('select failed')
      },
    })
    expect(observer.getCurrentResult().isError).toBe(true)

    // The optimistic result for B has no selector, so A's retained select
    // error must not leak into it.
    const result = await observer.fetchOptimistic({
      queryKey: keyB,
      queryFn: () => 'b',
    })
    expect(result.isError).toBe(false)
    expect(result.data).toBe('b')
  })

  it('should report a falsy error thrown by the optimistic selector itself', async () => {
    const keyA = createKey()
    const keyB = createKey()
    queryClient.setQueryData(keyA, 1)
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      select: (data) => data * 10,
    })
    expect(observer.getCurrentResult().data).toBe(10)

    const result = await observer.fetchOptimistic({
      queryKey: keyB,
      queryFn: () => 1,
      select: () => {
        throw null
      },
    })

    // The optimistic selector's own error applies to its result instead of
    // resolving as a success with the raw data...
    expect(result).toMatchObject({
      status: 'error',
      isError: true,
      error: null,
    })
    expect(result.data).toBeUndefined()
    // ...and it does not poison the live observer's selection state.
    observer.updateResult()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 10,
      error: null,
    })
  })

  it('should not overwrite the live selection with an optimistic selection', async () => {
    const keyA = createKey()
    const keyB = createKey()
    queryClient.setQueryData(keyA, 1)
    let shouldThrow = false
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      select: () => {
        if (shouldThrow) throw new Error('select failed')
        return 10
      },
    })
    expect(observer.getCurrentResult().data).toBe(10)
    const unsubscribe = observer.subscribe(() => {})

    const result = await observer.fetchOptimistic({
      queryKey: keyB,
      queryFn: () => 5,
      select: () => 99,
    })
    expect(result.data).toBe(99)

    // When A's selector later throws, the retained data is A's own last
    // selection, not the optimistic selection for B.
    shouldThrow = true
    queryClient.setQueryData(keyA, 2)
    observer.updateResult()
    expect(observer.getCurrentResult().isError).toBe(true)
    expect(observer.getCurrentResult().data).toBe(10)
    unsubscribe()
  })

  it('should not apply an optimistic selector error to the live placeholder result', async () => {
    const keyA = createKey()
    const keyB = createKey()
    const observer = new QueryObserver(queryClient, {
      queryKey: keyA,
      enabled: false,
      placeholderData: 1,
      select: (data) => data * 10,
    })
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 10,
      isPlaceholderData: true,
    })

    const result = await observer.fetchOptimistic({
      queryKey: keyB,
      queryFn: () => 2,
      select: () => {
        throw null
      },
    })
    expect(result).toMatchObject({ status: 'error', error: null })

    // The live result takes the memoized placeholder path, which skips
    // select; B's selector error must not surface there.
    observer.updateResult()
    expect(observer.getCurrentResult()).toMatchObject({
      status: 'success',
      data: 10,
      error: null,
      isPlaceholderData: true,
    })
  })
})
