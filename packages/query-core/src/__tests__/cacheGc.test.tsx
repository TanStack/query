import {
  Mutation,
  MutationObserver,
  QueryClient,
  QueryObserver,
  clear,
  getQueryData,
  query as runQuery,
  setQueryData,
} from '@tanstack/query-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('garbage collection after cache removal', () => {
  let client: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    client = new QueryClient({
      defaultOptions: {
        queries: { gcTime: 1000 },
        mutations: { gcTime: 1000 },
      },
    })
  })

  afterEach(() => {
    clear(client)
    vi.useRealTimers()
  })

  it('should clear an existing mutation timer on clear', () => {
    const cache = client.getMutationCache()
    Mutation.build(client, {})
    expect(vi.getTimerCount()).toBe(1)

    cache.clear()

    expect(cache.getAll()).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('should clear an existing mutation timer on remove', () => {
    const cache = client.getMutationCache()
    const mutation = Mutation.build(client, {})
    expect(vi.getTimerCount()).toBe(1)

    cache.remove(mutation)

    expect(cache.getAll()).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('should not schedule mutation GC when an observer resets after clear', async () => {
    const observer = new MutationObserver(client, {
      mutationFn: () => Promise.resolve('done'),
    })
    await observer.mutate()
    expect(vi.getTimerCount()).toBe(0)

    clear(client)
    observer.reset()

    expect(vi.getTimerCount()).toBe(0)
  })

  it('should keep only the replacement query timer when a removed fetch settles', async () => {
    const queryKey = ['replacement']
    const pending = runQuery(client, {
      queryKey,
      queryFn: ({ signal }) =>
        new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason))
        }),
    })

    clear(client)
    setQueryData(client, queryKey, 'replacement')
    await expect(pending).rejects.toThrow('CancelledError')

    expect(getQueryData(client, queryKey)).toBe('replacement')
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(client.getQueryCache().getAll()).toHaveLength(0)
  })

  it('should not schedule query GC when an observer unsubscribes after clear', async () => {
    const queryKey = ['observed']
    const queryFn = () => Promise.resolve('data')
    await runQuery(client, { queryKey, queryFn })
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn,
      staleTime: Infinity,
    })
    const unsubscribe = observer.subscribe(() => {})
    expect(vi.getTimerCount()).toBe(0)

    clear(client)
    unsubscribe()

    expect(vi.getTimerCount()).toBe(0)
  })

  it('should clear a timer scheduled by an abort listener during removal', async () => {
    const observer = new QueryObserver(client, {
      queryKey: ['aborted'],
      queryFn: ({ signal }) =>
        new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => {
            unsubscribe()
            reject(signal.reason)
          })
        }),
    })
    const unsubscribe = observer.subscribe(() => {})
    const query = observer.getCurrentQuery()
    expect(vi.getTimerCount()).toBe(0)

    clear(client)
    const timersAfterClear = vi.getTimerCount()
    await query.cancel()

    expect(timersAfterClear).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})
