import {
  QueryClient,
  dehydrate,
  getQueryData,
  getQueryState,
  hydrate,
  infiniteQuery,
  invalidateQueries,
  query,
  refetchQueries,
  setQueryData,
} from '@tanstack/query-core'
import { QueryClient as FullQueryClient } from '@tanstack/query-core/full'
import { createKey } from '@tanstack/query-test-utils'
import { describe, expect, it, vi } from 'vitest'

describe('client functions', () => {
  it('uses the same cache and defaults as the full client methods', async () => {
    const client = new FullQueryClient()
    const queryKey = createKey()
    client.setQueryDefaults(queryKey, { staleTime: Infinity })
    const queryFn = vi.fn<() => string>(() => 'fresh')

    client.setQueryData(queryKey, 'cached')
    await expect(query(client, { queryKey, queryFn })).resolves.toBe('cached')
    expect(queryFn).not.toHaveBeenCalled()

    await invalidateQueries(client, { queryKey })
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true)
    await expect(client.query({ queryKey, queryFn })).resolves.toBe('fresh')
    expect(getQueryData(client, queryKey)).toBe('fresh')
  })

  it('passes the original client to the query function', async () => {
    const client = new QueryClient()
    const otherKey = createKey()
    await query(client, {
      queryKey: createKey(),
      queryFn: (context) => {
        expect(context.client).toBe(client)
        return setQueryData(context.client, otherKey, 'data')
      },
    })
    expect(getQueryState(client, otherKey)?.data).toBe('data')
  })

  it('refetches restored pages before an infinite observer mounts', async () => {
    const queryKey = createKey()
    const server = new QueryClient()
    await infiniteQuery(server, {
      queryKey,
      queryFn: ({ pageParam }) => pageParam,
      initialPageParam: 2,
      getNextPageParam: (lastPage) => lastPage + 1,
      pages: 2,
    })

    const first = new QueryClient()
    hydrate(first, JSON.parse(JSON.stringify(dehydrate(server))))
    first.getQueryCache().find({ queryKey })!.setOptions({ queryKey })
    const snapshot = dehydrate(first)
    expect(snapshot.queries[0]?.queryType).toBe('infinite')

    const client = new QueryClient()
    const defaults = {
      queryFn: ({ pageParam }: { pageParam?: unknown }) =>
        `page-${String(pageParam)}`,
      getNextPageParam: (_page: string, _pages: Array<string>, param: number) =>
        param + 1,
    }
    client.setQueryDefaults(queryKey, defaults)
    hydrate(client, JSON.parse(JSON.stringify(snapshot)))
    await refetchQueries(client, { queryKey }, { throwOnError: true })
    expect(getQueryData(client, queryKey)).toStrictEqual({
      pages: ['page-2', 'page-3'],
      pageParams: [2, 3],
    })
  })
})
