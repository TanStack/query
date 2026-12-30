import { createKey } from '@tanstack/query-test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, clear, noop } from '..'
import { infiniteQueryBehavior } from '../infiniteQueryBehavior'
import type { QueryCache, QueryFunction } from '..'

describe('InfiniteQueryBehavior', () => {
  let queryClient: QueryClient
  let queryCache: QueryCache

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
    queryCache = queryClient.getQueryCache()
    queryClient.mount()
  })

  afterEach(() => {
    clear(queryClient)
    vi.useRealTimers()
  })

  it('should surface the abort reason when cancellation happens between refetched pages', async () => {
    const key = createKey()
    const abortController = new AbortController()
    const queryFn = vi
      .fn<QueryFunction>()
      .mockImplementation(({ pageParam, signal }) => {
        void signal.aborted

        if (pageParam === 1) {
          abortController.abort()
        }

        return pageParam
      })

    const query = queryCache.build<unknown>(queryClient, { queryKey: key })
    const context = {
      client: queryClient,
      queryKey: key,
      fetchOptions: undefined,
      options: {
        queryKey: key,
        queryFn,
        initialPageParam: 1,
        getNextPageParam: (lastPage: number) => lastPage + 1,
      },
      state: {
        ...query.state,
        data: {
          pages: [1, 2],
          pageParams: [1, 2],
        },
      },
      signal: abortController.signal,
    }

    const fetch = infiniteQueryBehavior.createFetch(
      context,
      query,
      undefined,
      noop,
    )

    await expect(fetch()).rejects.toBe(abortController.signal.reason)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })
})
