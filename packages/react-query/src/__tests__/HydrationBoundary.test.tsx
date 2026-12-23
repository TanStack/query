import * as coreModule from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  noop,
  useIsHydrating,
  useQuery,
} from '..'
import type { hydrate } from '@tanstack/query-core'

describe('React hydration', () => {
  let stringifiedState: string

  beforeEach(async () => {
    vi.useFakeTimers()
    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: ['string'],
        queryFn: () => sleep(10).then(() => ['stringCached']),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydrated = dehydrate(queryClient)
    stringifiedState = JSON.stringify(dehydrated)
    queryClient.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should hydrate queries to the cache on context', async () => {
    const dehydratedState = JSON.parse(stringifiedState)
    const queryClient = new QueryClient()

    function Page() {
      const { data } = useQuery({
        queryKey: ['string'],
        queryFn: () => sleep(20).then(() => ['string']),
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    expect(rendered.getByText('stringCached')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('string')).toBeInTheDocument()
    queryClient.clear()
  })

  it('should hydrate queries to the cache on custom context', async () => {
    const queryClientInner = new QueryClient()
    const queryClientOuter = new QueryClient()

    const dehydratedState = JSON.parse(stringifiedState)

    function Page() {
      const { data } = useQuery({
        queryKey: ['string'],
        queryFn: () => sleep(20).then(() => ['string']),
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClientOuter}>
        <QueryClientProvider client={queryClientInner}>
          <HydrationBoundary state={dehydratedState}>
            <Page />
          </HydrationBoundary>
        </QueryClientProvider>
      </QueryClientProvider>,
    )

    expect(rendered.getByText('stringCached')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('string')).toBeInTheDocument()

    queryClientInner.clear()
    queryClientOuter.clear()
  })

  describe('ReactQueryCacheProvider with hydration support', () => {
    it('should hydrate new queries if queries change', async () => {
      const dehydratedState = JSON.parse(stringifiedState)
      const queryClient = new QueryClient()

      function Page({ queryKey }: { queryKey: [string] }) {
        const { data } = useQuery({
          queryKey,
          queryFn: () => sleep(20).then(() => queryKey),
        })
        return (
          <div>
            <h1>{data}</h1>
          </div>
        )
      }

      const rendered = render(
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={dehydratedState}>
            <Page queryKey={['string']} />
          </HydrationBoundary>
        </QueryClientProvider>,
      )

      expect(rendered.getByText('stringCached')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(21)
      expect(rendered.getByText('string')).toBeInTheDocument()

      const intermediateClient = new QueryClient()

      void intermediateClient
        .query({
          queryKey: ['string'],
          queryFn: () => sleep(20).then(() => ['should change']),
        })
        .catch(noop)
      void intermediateClient
        .query({
          queryKey: ['added'],
          queryFn: () => sleep(20).then(() => ['added']),
        })
        .catch(noop)
      await vi.advanceTimersByTimeAsync(20)
      const dehydrated = dehydrate(intermediateClient)
      intermediateClient.clear()

      rendered.rerender(
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={dehydrated}>
            <Page queryKey={['string']} />
            <Page queryKey={['added']} />
          </HydrationBoundary>
        </QueryClientProvider>,
      )

      // Existing observer should not have updated at this point,
      // as that would indicate a side effect in the render phase
      expect(rendered.getByText('string')).toBeInTheDocument()
      // New query data should be available immediately
      expect(rendered.getByText('added')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(0)
      // After effects phase has had time to run, the observer should have updated
      expect(rendered.queryByText('string')).not.toBeInTheDocument()
      expect(rendered.getByText('should change')).toBeInTheDocument()

      queryClient.clear()
    })

    // When we hydrate in transitions that are later aborted, it could be
    // confusing to both developers and users if we suddenly updated existing
    // state on the screen (why did this update when it was not stale, nothing
    // remounted, I didn't change tabs etc?).
    // Any queries that does not exist in the cache yet can still be hydrated
    // since they don't have any observers on the current page that would update.
    it('should hydrate new but not existing queries if transition is aborted', async () => {
      const initialDehydratedState = JSON.parse(stringifiedState)
      const queryClient = new QueryClient()

      function Page({ queryKey }: { queryKey: [string] }) {
        const { data } = useQuery({
          queryKey,
          queryFn: () => sleep(20).then(() => queryKey),
        })
        return (
          <div>
            <h1>{data}</h1>
          </div>
        )
      }

      const rendered = render(
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={initialDehydratedState}>
            <Page queryKey={['string']} />
          </HydrationBoundary>
        </QueryClientProvider>,
      )

      expect(rendered.getByText('stringCached')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(21)
      expect(rendered.getByText('string')).toBeInTheDocument()

      const intermediateClient = new QueryClient()
      void intermediateClient
        .query({
          queryKey: ['string'],
          queryFn: () => sleep(20).then(() => ['should not change']),
        })
        .catch(noop)
      void intermediateClient
        .query({
          queryKey: ['added'],
          queryFn: () => sleep(20).then(() => ['added']),
        })
        .catch(noop)
      await vi.advanceTimersByTimeAsync(20)

      const newDehydratedState = dehydrate(intermediateClient)
      intermediateClient.clear()

      function Thrower(): never {
        throw new Promise(() => {
          // Never resolve
        })
      }

      React.startTransition(() => {
        rendered.rerender(
          <React.Suspense fallback="loading">
            <QueryClientProvider client={queryClient}>
              <HydrationBoundary state={newDehydratedState}>
                <Page queryKey={['string']} />
                <Page queryKey={['added']} />
                <Thrower />
              </HydrationBoundary>
            </QueryClientProvider>
          </React.Suspense>,
        )

        expect(rendered.getByText('loading')).toBeInTheDocument()
      })

      React.startTransition(() => {
        rendered.rerender(
          <QueryClientProvider client={queryClient}>
            <HydrationBoundary state={initialDehydratedState}>
              <Page queryKey={['string']} />
              <Page queryKey={['added']} />
            </HydrationBoundary>
          </QueryClientProvider>,
        )

        // This query existed before the transition so it should stay the same
        expect(rendered.getByText('string')).toBeInTheDocument()
        expect(
          rendered.queryByText('should not change'),
        ).not.toBeInTheDocument()
        // New query data should be available immediately because it was
        // hydrated in the previous transition, even though the new dehydrated
        // state did not contain it
        expect(rendered.getByText('added')).toBeInTheDocument()
      })

      await vi.advanceTimersByTimeAsync(20)
      // It should stay the same even after effects have had a chance to run
      expect(rendered.getByText('string')).toBeInTheDocument()
      expect(rendered.queryByText('should not change')).not.toBeInTheDocument()

      queryClient.clear()
    })

    it('should hydrate queries to new cache if cache changes', async () => {
      const dehydratedState = JSON.parse(stringifiedState)
      const queryClient = new QueryClient()

      function Page() {
        const { data } = useQuery({
          queryKey: ['string'],
          queryFn: () => sleep(20).then(() => ['string']),
        })
        return (
          <div>
            <h1>{data}</h1>
          </div>
        )
      }

      const rendered = render(
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={dehydratedState}>
            <Page />
          </HydrationBoundary>
        </QueryClientProvider>,
      )

      expect(rendered.getByText('stringCached')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(21)
      expect(rendered.getByText('string')).toBeInTheDocument()
      const newClientQueryClient = new QueryClient()

      rendered.rerender(
        <QueryClientProvider client={newClientQueryClient}>
          <HydrationBoundary state={dehydratedState}>
            <Page />
          </HydrationBoundary>
        </QueryClientProvider>,
      )

      await vi.advanceTimersByTimeAsync(20)
      expect(rendered.getByText('string')).toBeInTheDocument()

      queryClient.clear()
      newClientQueryClient.clear()
    })
  })

  it('should not hydrate queries if state is null', async () => {
    const queryClient = new QueryClient()

    const hydrateSpy = vi.spyOn(coreModule, 'hydrate')

    function Page() {
      return null
    }

    render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={null}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await Promise.all(
      Array.from({ length: 1000 }).map(async (_, index) => {
        await vi.advanceTimersByTimeAsync(index)
        expect(hydrateSpy).toHaveBeenCalledTimes(0)
      }),
    )

    queryClient.clear()
  })

  it('should not hydrate queries if state is undefined', async () => {
    const queryClient = new QueryClient()

    const hydrateSpy = vi.spyOn(coreModule, 'hydrate')

    function Page() {
      return null
    }

    render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={undefined}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(hydrateSpy).toHaveBeenCalledTimes(0)

    queryClient.clear()
  })

  it('should not hydrate queries if state is not an object', async () => {
    const queryClient = new QueryClient()

    const hydrateSpy = vi.spyOn(coreModule, 'hydrate')

    function Page() {
      return null
    }

    render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={'invalid-state' as any}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(hydrateSpy).toHaveBeenCalledTimes(0)

    queryClient.clear()
  })

  it('should handle state without queries property gracefully', async () => {
    const queryClient = new QueryClient()

    const hydrateSpy = vi.spyOn(coreModule, 'hydrate')

    function Page() {
      return null
    }

    render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={{} as any}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(hydrateSpy).toHaveBeenCalledTimes(0)

    queryClient.clear()
  })

  // https://github.com/TanStack/query/issues/8677
  it('should not infinite loop when hydrating promises that resolve to errors', async () => {
    const originalHydrate = coreModule.hydrate
    const hydrateSpy = vi.spyOn(coreModule, 'hydrate')
    let hydrationCount = 0
    hydrateSpy.mockImplementation((...args: Parameters<typeof hydrate>) => {
      hydrationCount++
      // Arbitrary number
      if (hydrationCount > 10) {
        // This is a rough way to detect it. Calling hydrate multiple times with
        // the same data is usually fine, but in this case it indicates the
        // logic in HydrationBoundary is not working as expected.
        throw new Error('Too many hydrations detected')
      }
      return originalHydrate(...args)
    })

    // For the bug to trigger, there needs to already be a query in the cache,
    // with a dataUpdatedAt earlier than the dehydratedAt of the next query
    const clientQueryClient = new QueryClient()
    void clientQueryClient
      .query({
        queryKey: ['promise'],
        queryFn: () => sleep(20).then(() => 'existing'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(20)

    const prefetchQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: {
          shouldDehydrateQuery: () => true,
        },
      },
    })
    void prefetchQueryClient
      .query({
        queryKey: ['promise'],
        queryFn: () =>
          sleep(10).then(() => Promise.reject(new Error('Query failed'))),
      })
      .catch(noop)

    const dehydratedState = dehydrate(prefetchQueryClient)

    // Mimic what React/our synchronous thenable does for already rejected promises
    // @ts-expect-error
    dehydratedState.queries[0].promise.status = 'failure'

    function Page() {
      const { data } = useQuery({
        queryKey: ['promise'],
        queryFn: () => sleep(20).then(() => ['new']),
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={clientQueryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    expect(rendered.getByText('existing')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('new')).toBeInTheDocument()

    prefetchQueryClient.clear()
    clientQueryClient.clear()
  })

  it('should not refetch when query has enabled set to false', async () => {
    const queryFn = vi.fn<() => Promise<Array<string>>>()
    const queryClient = new QueryClient()

    function Page() {
      const { data } = useQuery({
        queryKey: ['string'],
        queryFn,
        enabled: false,
      })
      return <div>{JSON.stringify(data)}</div>
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={JSON.parse(stringifiedState)}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    expect(rendered.getByText('["stringCached"]')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('["stringCached"]')).toBeInTheDocument()

    queryClient.clear()
  })

  it('should not refetch when query has staleTime set to Infinity', async () => {
    const queryFn = vi.fn<() => Promise<Array<string>>>()
    const queryClient = new QueryClient()

    function Page() {
      const { data } = useQuery({
        queryKey: ['string'],
        queryFn,
        staleTime: Infinity,
      })
      return <div>{JSON.stringify(data)}</div>
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={JSON.parse(stringifiedState)}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    expect(rendered.getByText('["stringCached"]')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('["stringCached"]')).toBeInTheDocument()

    queryClient.clear()
  })

  it('should not double fetch when hydrating existing query with fresh data on subsequent visits', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'initial-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['revisit-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['revisit-test'],
        queryFn,
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['revisit-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not refetch when the cached data is stale but the hydrated data is fresh', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'client-data'),
    )

    const queryClient = new QueryClient()
    queryClient
      .query({
        queryKey: ['stale-cache-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(2000)

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['stale-cache-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    function Page() {
      const { data } = useQuery({
        queryKey: ['stale-cache-test'],
        queryFn,
        staleTime: 1000,
      })

      return <h1>{data}</h1>
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )
    await vi.advanceTimersByTimeAsync(10)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not refetch when refetchOnMount is true during hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['value-true-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['value-true-test'],
        queryFn,
        staleTime: Infinity,
        refetchOnMount: true,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['value-true-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not refetch when refetchOnMount function returns true during hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['function-true-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['function-true-test'],
        queryFn,
        staleTime: Infinity,
        refetchOnMount: () => true,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['function-true-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not refetch when refetchOnMount is false during hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['value-false-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['value-false-test'],
        queryFn,
        staleTime: 0,
        refetchOnMount: false,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['value-false-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not refetch when refetchOnMount function returns false during hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['function-false-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['function-false-test'],
        queryFn,
        staleTime: 0,
        refetchOnMount: () => false,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['function-false-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should still refetch when refetchOnMount is explicitly set to "always" despite hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['always-refetch-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['always-refetch-test'],
        queryFn,
        staleTime: 0,
        refetchOnMount: 'always',
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['always-refetch-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    // The first render matches the server (not fetching), then the hydration
    // effect surfaces the hydrated data.
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(10)

    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should still refetch when refetchOnMount function returns "always" despite hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['function-refetch-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['function-refetch-test'],
        queryFn,
        staleTime: 0,
        refetchOnMount: () => 'always',
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['function-refetch-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    // The first render matches the server (not fetching), then the hydration
    // effect surfaces the hydrated data.
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(10)

    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should refetch when hydrated data is stale (cached markup scenario)', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['stale-hydration-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    function Page() {
      const { data } = useQuery({
        queryKey: ['stale-hydration-test'],
        queryFn,
        // With `staleTime: 0` the hydrated data is already stale, as it would be
        // for cached markup rendered long ago.
        staleTime: 0,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['stale-hydration-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(1)

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not double fetch for multiple queries when hydrating', async () => {
    const queryFn1 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data-1'),
    )
    const queryFn2 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data-2'),
    )

    const queryClient = new QueryClient()

    queryClient.query({ queryKey: ['multi-1'], queryFn: queryFn1 }).catch(noop)
    queryClient.query({ queryKey: ['multi-2'], queryFn: queryFn2 }).catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn1).toHaveBeenCalledTimes(1)
    expect(queryFn2).toHaveBeenCalledTimes(1)

    function Page() {
      const query1 = useQuery({
        queryKey: ['multi-1'],
        queryFn: queryFn1,
        staleTime: Infinity,
      })
      const query2 = useQuery({
        queryKey: ['multi-2'],
        queryFn: queryFn2,
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{query1.data}</h1>
          <h2>{query2.data}</h2>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['multi-1'],
        queryFn: () => sleep(10).then(() => 'server-1'),
      })
      .catch(noop)
    serverQueryClient
      .query({
        queryKey: ['multi-2'],
        queryFn: () => sleep(10).then(() => 'server-2'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn1.mockClear()
    queryFn2.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('server-1')).toBeInTheDocument()
    expect(rendered.getByText('server-2')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should hydrate new queries immediately without pending flag', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'client-data'),
    )

    // Client has no existing query (empty cache)
    const queryClient = new QueryClient()

    function Page() {
      const { data } = useQuery({
        queryKey: ['new-query-test'],
        queryFn,
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['new-query-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    // New queries are hydrated in render, not deferred to the effect.
    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not hydrate when server data is older than client data', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['older-data-test'],
        queryFn: () => sleep(10).then(() => 'newer-client-data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    function Page() {
      const { data } = useQuery({
        queryKey: ['older-data-test'],
        queryFn,
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const serverQueryClient = new QueryClient()
    serverQueryClient.setQueryData(['older-data-test'], 'older-server-data', {
      updatedAt: Date.now() - 10000,
    })
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('newer-client-data')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should handle gracefully when query is removed from cache during hydration in useMemo', async () => {
    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['removed-query-test-memo'],
        queryFn: () => sleep(10).then(() => 'initial-data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['removed-query-test-memo'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    // Only the first `queryCache.get` call, from the classification in `useMemo`,
    // finds the query; the render-level classification and every lookup after it
    // see it as removed.
    const queryCache = queryClient.getQueryCache()
    const originalGet = queryCache.get.bind(queryCache)
    let callCount = 0
    vi.spyOn(queryCache, 'get').mockImplementation((queryHash) => {
      callCount++
      if (callCount === 1) {
        return originalGet(queryHash)
      }
      return undefined
    })

    function Page() {
      const { data } = useQuery({
        queryKey: ['removed-query-test-memo'],
        queryFn: () => sleep(10).then(() => 'new-data'),
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{data ?? 'loading'}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(rendered.container).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should handle gracefully when query is removed from cache during hydration in useEffect', async () => {
    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['removed-query-test-effect'],
        queryFn: () => sleep(10).then(() => 'initial-data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['removed-query-test-effect'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    // The classifications in `useMemo` and in render find the query, while every
    // lookup after them, from `useQuery` through the deferred `hydrate` in the
    // effect, sees it as removed.
    const queryCache = queryClient.getQueryCache()
    const originalGet = queryCache.get.bind(queryCache)
    let callCount = 0
    vi.spyOn(queryCache, 'get').mockImplementation((queryHash) => {
      callCount++
      if (callCount <= 2) {
        return originalGet(queryHash)
      }
      return undefined
    })

    function Page() {
      const { data } = useQuery({
        queryKey: ['removed-query-test-effect'],
        queryFn: () => sleep(10).then(() => 'new-data'),
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{data ?? 'loading'}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(rendered.container).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should not refetch after unmount and remount during hydration', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'new-data'),
    )

    const queryClient = new QueryClient()

    queryClient
      .query({
        queryKey: ['unmount-cleanup-test'],
        queryFn,
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    expect(queryFn).toHaveBeenCalledTimes(1)

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['unmount-cleanup-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    queryFn.mockClear()

    function Page() {
      const { data } = useQuery({
        queryKey: ['unmount-cleanup-test'],
        queryFn,
        staleTime: Infinity,
      })
      return (
        <div>
          <h1>{data ?? 'loading'}</h1>
        </div>
      )
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    rendered.unmount()

    const serverQueryClient2 = new QueryClient()
    serverQueryClient2
      .query({
        queryKey: ['unmount-cleanup-test'],
        queryFn: () => sleep(10).then(() => 'second-server-data'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState2 = dehydrate(serverQueryClient2)

    const rendered2 = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState2}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)

    expect(queryFn).toHaveBeenCalledTimes(0)
    expect(rendered2.getByText('second-server-data')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
    serverQueryClient2.clear()
  })

  it('should clear the pending hydration flag once hydration has completed', async () => {
    const queryClient = new QueryClient()

    // Populate the cache so the dehydrated query is treated as "existing".
    queryClient
      .query({
        queryKey: ['self-clear-test'],
        queryFn: () => sleep(10).then(() => 'cached'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    // Advance time so the server prefetch below produces a newer `dataUpdatedAt`
    // than the cached entry, ensuring the query is treated as pending hydration.
    await vi.advanceTimersByTimeAsync(10)

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['self-clear-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    // The same dehydrated state object is reused across renders, matching how it
    // is typically passed once from the server.
    const dehydratedState = dehydrate(serverQueryClient)

    const queryHash = queryClient.defaultQueryOptions({
      queryKey: ['self-clear-test'],
    }).queryHash
    const isHydratingLog: Array<boolean> = []

    function Probe() {
      isHydratingLog.push(useIsHydrating().has(queryHash))
      const { data } = useQuery({
        queryKey: ['self-clear-test'],
        queryFn: () => sleep(10).then(() => 'new-data'),
        staleTime: Infinity,
      })
      return <h1>{data}</h1>
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Probe />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    // The first render happens before the deferred hydration effect, so the
    // query is pending.
    expect(isHydratingLog[0]).toBe(true)

    // Let the hydration effect run so the cache catches up to the server data.
    await vi.advanceTimersByTimeAsync(0)

    // Re-render with the same `state` reference (as SSR would keep it stable).
    // The pending entry must have cleared, because the cache now matches the
    // hydrated data and the query is no longer classified as newer.
    isHydratingLog.length = 0
    rendered.rerender(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Probe />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    expect(isHydratingLog).toContain(false)
    expect(isHydratingLog).not.toContain(true)

    queryClient.clear()
    serverQueryClient.clear()
  })

  it('should render as not fetching on the first hydrating render even when the data is stale', async () => {
    const queryClient = new QueryClient()

    // Populate the cache with older data (simulating a first page visit).
    queryClient
      .query({
        queryKey: ['mismatch-test'],
        queryFn: () => sleep(10).then(() => 'cached'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    // Advance time so the server prefetch below is newer than the cache.
    await vi.advanceTimersByTimeAsync(10)

    const serverQueryClient = new QueryClient()
    serverQueryClient
      .query({
        queryKey: ['mismatch-test'],
        queryFn: () => sleep(10).then(() => 'fresh-from-server'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    const dehydratedState = dehydrate(serverQueryClient)

    const fetchingLog: Array<boolean> = []
    function Page() {
      const { data, isFetching } = useQuery({
        queryKey: ['mismatch-test'],
        queryFn: () => sleep(10).then(() => 'new-data'),
        // Immediately stale, so without the hydration guard the optimistic
        // first render would flip to fetching and mismatch the server.
        staleTime: 0,
      })
      fetchingLog.push(isFetching)
      return <h1>{data}</h1>
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )

    // The first render must match the server, which rendered the dehydrated
    // query as idle (not fetching), even though the data is now stale.
    expect(fetchingLog[0]).toBe(false)

    // Hydration lands the server data into the cache after the first render.
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('fresh-from-server')).toBeInTheDocument()

    queryClient.clear()
    serverQueryClient.clear()
  })
})
