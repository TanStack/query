import { QueryObserver } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, clear, resetQueries } from '..'
import { getSuspensePromise } from '../suspense'

describe('getSuspensePromise', () => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  })

  afterEach(() => {
    clear(queryClient)
    vi.useRealTimers()
  })

  it('should reuse the suspense promise while a query is pending', async () => {
    const key = createKey()
    const options = queryClient.defaultQueryOptions({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
    })
    const observer = new QueryObserver(queryClient, options)
    const errorResetBoundary = { isReset: false }

    const firstPromise = getSuspensePromise(
      observer.createResultReader(options).getSnapshot(),
      options,
      queryClient,
      errorResetBoundary,
      observer,
    )
    const secondPromise = getSuspensePromise(
      observer.createResultReader(options).getSnapshot(),
      options,
      queryClient,
      errorResetBoundary,
      observer,
    )

    expect(firstPromise).toBeInstanceOf(Promise)
    expect(secondPromise).toBe(firstPromise)

    await vi.advanceTimersByTimeAsync(10)
    await firstPromise
  })

  it('should create a new suspense promise when fetching again after it settles', async () => {
    const key = createKey()
    const options = queryClient.defaultQueryOptions({
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'data'),
    })
    const observer = new QueryObserver(queryClient, options)
    const errorResetBoundary = { isReset: false }

    const firstPromise = getSuspensePromise(
      observer.createResultReader(options).getSnapshot(),
      options,
      queryClient,
      errorResetBoundary,
      observer,
    )

    await vi.advanceTimersByTimeAsync(10)
    await firstPromise
    await resetQueries(queryClient, { queryKey: key })

    const secondPromise = getSuspensePromise(
      observer.createResultReader(options).getSnapshot(),
      options,
      queryClient,
      errorResetBoundary,
      observer,
    )

    expect(secondPromise).toBeInstanceOf(Promise)
    expect(secondPromise).not.toBe(firstPromise)

    await vi.advanceTimersByTimeAsync(10)
    await secondPromise
  })
})
