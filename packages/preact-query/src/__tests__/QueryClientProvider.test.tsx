import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
  getQueryData,
  useQuery,
  useQueryClient,
} from '@tanstack/preact-query'
import {
  QueryClientProvider as FullProvider,
  QueryClient as FullQueryClient,
  useQueryClient as useFullQueryClient,
} from '@tanstack/preact-query/full'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('QueryClientProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should set a specific cache for all queries to use', async () => {
    const key = createKey()

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({ queryCache })

    function Page() {
      const { data } = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      })

      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('test')).toBeInTheDocument()

    expect(queryCache.find({ queryKey: key })?.state.data).toBe('test')
  })

  it('should allow multiple caches to be partitioned', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const queryCache1 = new QueryCache()
    const queryCache2 = new QueryCache()

    const queryClient1 = new QueryClient({ queryCache: queryCache1 })
    const queryClient2 = new QueryClient({ queryCache: queryCache2 })

    function Page1() {
      const { data } = useQuery({
        queryKey: key1,
        queryFn: () => sleep(10).then(() => 'test1'),
      })

      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }
    function Page2() {
      const { data } = useQuery({
        queryKey: key2,
        queryFn: () => sleep(10).then(() => 'test2'),
      })

      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = render(
      <>
        <QueryClientProvider client={queryClient1}>
          <Page1 />
        </QueryClientProvider>
        <QueryClientProvider client={queryClient2}>
          <Page2 />
        </QueryClientProvider>
      </>,
    )

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('test1')).toBeInTheDocument()
    expect(rendered.getByText('test2')).toBeInTheDocument()

    expect(queryCache1.find({ queryKey: key1 })?.state.data).toBe('test1')
    expect(queryCache1.find({ queryKey: key2 })).toBeUndefined()
    expect(queryCache2.find({ queryKey: key1 })).toBeUndefined()
    expect(queryCache2.find({ queryKey: key2 })?.state.data).toBe('test2')
  })

  it("should use defaultOptions for queries when they don't provide their own config", async () => {
    const key = createKey()

    const queryCache = new QueryCache()
    const queryClient = new QueryClient({
      queryCache,
      defaultOptions: {
        queries: {
          gcTime: Infinity,
        },
      },
    })

    function Page() {
      const { data } = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      })

      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('test')).toBeInTheDocument()

    expect(queryCache.find({ queryKey: key })?.options.gcTime).toBe(Infinity)
  })

  it('shares one client between both entry points', () => {
    const client = new FullQueryClient()
    const key = createKey()
    client.setQueryData(key, 'cached')

    function Page() {
      const current = useQueryClient()
      const full = useFullQueryClient()
      expect(current).toBe(client)
      expect(full).toBe(current)
      return <span>{getQueryData<string>(current, key)}</span>
    }

    const rendered = render(
      <FullProvider client={client}>
        <Page />
      </FullProvider>,
    )
    expect(rendered.getByText('cached')).toBeInTheDocument()
  })

  it('throws in development when a nested provider supplies a minimal client to the full hook', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    function Page() {
      useFullQueryClient()
      return null
    }

    expect(() =>
      render(
        <FullProvider client={new FullQueryClient()}>
          <QueryClientProvider client={new QueryClient()}>
            <Page />
          </QueryClientProvider>
        </FullProvider>,
      ),
    ).toThrow('requires a QueryClient from /full')
  })

  describe('useQueryClient', () => {
    it('should throw an error if no query client has been set', () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      function Page() {
        useQueryClient()
        return null
      }

      expect(() => render(<Page />)).toThrow(
        'No QueryClient set, use QueryClientProvider to set one',
      )
    })
  })
})
