import * as coreModule from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  noop,
  useQuery,
} from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { hydrateQueries } from '@tanstack/query-core'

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

      expect(rendered.getByText('stringCached')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(20)
      expect(rendered.getByText('string')).toBeInTheDocument()

      queryClient.clear()
      newClientQueryClient.clear()
    })
  })

  // https://github.com/TanStack/query/issues/8677
  it('should not infinite loop when hydrating promises that resolve to errors', async () => {
    const originalHydrateQueries = coreModule.hydrateQueries
    const hydrateSpy = vi.spyOn(coreModule, 'hydrateQueries')
    let hydrationCount = 0
    hydrateSpy.mockImplementation(
      (...args: Parameters<typeof hydrateQueries>) => {
        hydrationCount++
        // Arbitrary number
        if (hydrationCount > 10) {
          // This is a rough way to detect it. Hydrating multiple times with
          // the same data is usually fine, but in this case it indicates the
          // logic in HydrationBoundary is not working as expected.
          throw new Error('Too many hydrations detected')
        }
        return originalHydrateQueries(...args)
      },
    )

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
    // Once for new queries during the render, once for existing ones in the effect
    expect(hydrationCount).toBe(2)

    prefetchQueryClient.clear()
    clientQueryClient.clear()
  })

  it('should hydrate already streamed data into an existing query that is still fetching', async () => {
    const prefetchQueryClient = new QueryClient({
      defaultOptions: { dehydrate: { shouldDehydrateQuery: () => true } },
    })
    void prefetchQueryClient
      .query({
        queryKey: ['promise'],
        queryFn: () => sleep(10).then(() => 'server'),
      })
      .catch(noop)
    const dehydratedState = dehydrate(prefetchQueryClient)

    // Mimic what React does for streamed promises that have already resolved
    // @ts-expect-error
    dehydratedState.queries[0].promise.then = (cb) => {
      cb?.('server')
      return Promise.resolve('server')
    }

    const queryClient = new QueryClient()

    function Page() {
      const { data } = useQuery({
        queryKey: ['promise'],
        queryFn: () => sleep(20).then(() => 'client'),
      })
      return <h1>{data ?? 'loading'}</h1>
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    )
    expect(rendered.getByText('loading')).toBeInTheDocument()

    rendered.rerender(
      <QueryClientProvider client={queryClient}>
        <Page />
        <HydrationBoundary state={dehydratedState} />
      </QueryClientProvider>,
    )
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('server')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(20)
    expect(rendered.getByText('client')).toBeInTheDocument()

    prefetchQueryClient.clear()
    queryClient.clear()
  })

  it('should hydrate new queries with the options of the same render', () => {
    const queryClient = new QueryClient()
    const states = ['first', 'second'].map((name) => {
      const serverQueryClient = new QueryClient()
      serverQueryClient.setQueryData([name], name)
      return dehydrate(serverQueryClient)
    })

    const App = ({ index }: { index: number }) => (
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary
          state={states[index]!}
          options={{
            defaultOptions: {
              deserializeData: (data) => `${data} with options ${index}`,
            },
          }}
        />
      </QueryClientProvider>
    )

    const rendered = render(<App index={0} />)
    expect(queryClient.getQueryData(['first'])).toBe('first with options 0')

    rendered.rerender(<App index={1} />)
    expect(queryClient.getQueryData(['second'])).toBe('second with options 1')

    queryClient.clear()
  })

  it('should hydrate existing queries with its options', () => {
    const key = ['key']
    const queryClient = new QueryClient()
    queryClient.setQueryData(key, 'client', { updatedAt: 1 })
    const serverQueryClient = new QueryClient()
    serverQueryClient.setQueryData(key, 'server', { updatedAt: 2 })

    render(
      <QueryClientProvider client={queryClient}>
        <HydrationBoundary
          state={dehydrate(serverQueryClient)}
          options={{
            defaultOptions: {
              deserializeData: (data) => `${data} with options`,
            },
          }}
        />
      </QueryClientProvider>,
    )

    expect(queryClient.getQueryData(key)).toBe('server with options')

    queryClient.clear()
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

  it('should not hydrate a removed query again when an Activity is shown again', async () => {
    const key = ['user']
    const serverClient = new QueryClient()
    serverClient.setQueryData(key, 'Ann', { updatedAt: 1 })
    const state = dehydrate(serverClient)
    const queryClient = new QueryClient()
    // This is newer, so the state is not used
    queryClient.setQueryData(key, 'Ann')
    const users: Array<string> = []

    function User() {
      const { data = 'loading' } = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'Bob'),
        staleTime: Infinity,
      })
      users.push(data)
      return data
    }

    const page = (mode: 'visible' | 'hidden') => (
      <QueryClientProvider client={queryClient}>
        <React.Activity mode={mode}>
          <HydrationBoundary state={state}>
            <User />
          </HydrationBoundary>
        </React.Activity>
      </QueryClientProvider>
    )
    const rendered = render(page('visible'))
    rendered.rerender(page('hidden'))
    queryClient.clear()
    await act(() => vi.advanceTimersByTimeAsync(0))
    users.length = 0

    rendered.rerender(page('visible'))
    await act(() => vi.advanceTimersByTimeAsync(10))

    expect([...new Set(users)]).toStrictEqual(['loading', 'Bob'])
    queryClient.clear()
    serverClient.clear()
  })
})
