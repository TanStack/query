import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it, vi } from 'vitest'
import { QueryClient } from '..'
import { infiniteQueryBehavior } from '../infiniteQueryBehavior'
import type { QueryFunction, QueryKey } from '..'

describe('InfiniteQueryBehavior', () => {
  it('should surface the abort reason when cancellation happens between refetched pages', async () => {
    const key = createKey()
    const abortController = new AbortController()
    const queryFn = vi
      .fn<QueryFunction<number, QueryKey, number>>()
      .mockImplementation(({ pageParam, signal }) => {
        void signal.aborted

        if (pageParam === 1) {
          abortController.abort()
        }

        return pageParam
      })

    const behavior = infiniteQueryBehavior<number, Error, number, number>()
    const context = {
      client: new QueryClient(),
      queryKey: key,
      fetchOptions: undefined,
      options: {
        queryKey: key,
        queryFn,
        initialPageParam: 1,
        getNextPageParam: (lastPage: number) => lastPage + 1,
      },
      state: {
        data: {
          pages: [1, 2],
          pageParams: [1, 2],
        },
      },
      fetchFn: () => Promise.resolve(),
      signal: abortController.signal,
    }

    behavior.onFetch(context as any, {} as any)

    await expect(context.fetchFn()).rejects.toBe(abortController.signal.reason)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })
})
