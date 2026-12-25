import * as coreModule from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { render } from '@testing-library/react'
import * as React from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  noop,
  useQueries,
  useQuery,
  useSuspenseQuery,
} from '..'
import type { DehydratedState, hydrate } from '@tanstack/query-core'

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

  it('should refetch on the client cache when refetch is called from a mount effect while hydrating', async () => {
    const queryFn = vi.fn<() => Promise<Array<string>>>(() =>
      sleep(10).then(() => ['string']),
    )
    const dehydratedState = JSON.parse(stringifiedState)

    function Page() {
      const { data, refetch } = useQuery({
        queryKey: ['string'],
        queryFn,
        staleTime: Infinity,
      })
      React.useEffect(() => {
        void refetch()
      }, [refetch])
      return <div>{JSON.stringify(data)}</div>
    }

    function App({ queryClient }: { queryClient: QueryClient }) {
      return (
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={dehydratedState}>
            <Page />
          </HydrationBoundary>
        </QueryClientProvider>
      )
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = renderToString(
      <App queryClient={new QueryClient()} />,
    )
    expect(queryFn).toHaveBeenCalledTimes(0)

    const queryClient = new QueryClient()
    const rendered = render(<App queryClient={queryClient} />, {
      container,
      hydrate: true,
    })

    expect(rendered.getByText('["stringCached"]')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queryClient.isFetching({ queryKey: ['string'] })).toBe(1)
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('["string"]')).toBeInTheDocument()
    expect(queryClient.getQueryData(['string'])).toStrictEqual(['string'])

    queryClient.clear()
  })

  it('should hydrate with the data of an outer boundary when the inner boundary does not hold the query', async () => {
    const outerState = JSON.parse(stringifiedState)
    const prefetchClient = new QueryClient()
    prefetchClient.setQueryData(['other'], 'other')
    const innerState = JSON.parse(JSON.stringify(dehydrate(prefetchClient)))
    prefetchClient.clear()

    function Page() {
      const { data } = useQuery({
        queryKey: ['string'],
        queryFn: () => sleep(10).then(() => ['fetched']),
        staleTime: Infinity,
      })
      return <div>{JSON.stringify(data)}</div>
    }

    function App({ queryClient }: { queryClient: QueryClient }) {
      return (
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={outerState}>
            <HydrationBoundary state={innerState}>
              <Page />
            </HydrationBoundary>
          </HydrationBoundary>
        </QueryClientProvider>
      )
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = renderToString(
      <App queryClient={new QueryClient()} />,
    )
    expect(container.textContent).toBe('["stringCached"]')

    // The client cache already holds newer data than the server rendered.
    const queryClient = new QueryClient()
    queryClient.setQueryData(['string'], ['newer'], {
      updatedAt: Date.now() + 1000,
    })
    const onRecoverableError = vi.fn<(error: unknown) => void>()
    const rendered = render(<App queryClient={queryClient} />, {
      container,
      hydrate: true,
      onRecoverableError,
    })
    await vi.advanceTimersByTimeAsync(0)

    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(rendered.getByText('["newer"]')).toBeInTheDocument()

    queryClient.clear()
  })

  describe('when nested boundaries hold the same query', () => {
    const queryKey = ['post']
    const queryFn = () => sleep(10).then(() => 'fetched')

    const hooks = {
      useQuery: () => useQuery({ queryKey, queryFn, staleTime: Infinity }),
      useQueries: () =>
        useQueries({
          queries: [{ queryKey, queryFn, staleTime: Infinity }],
        })[0],
      useSuspenseQuery: () =>
        useSuspenseQuery({ queryKey, queryFn, staleTime: Infinity }),
    }

    function createState(data: string, updatedAt: number): DehydratedState {
      const prefetchClient = new QueryClient()
      prefetchClient.setQueryData(queryKey, data, { updatedAt })
      return JSON.parse(JSON.stringify(dehydrate(prefetchClient)))
    }

    function createPendingState(promise: Promise<unknown>): DehydratedState {
      const prefetchClient = new QueryClient()
      void prefetchClient.query({ queryKey, queryFn: () => promise })
      return dehydrate(prefetchClient, { shouldDehydrateQuery: () => true })
    }

    async function renderAndHydrate(
      useHook: () => { data: string | undefined },
      outer: DehydratedState,
      inner: DehydratedState,
    ) {
      const renders: Array<string | undefined> = []

      function Page() {
        const { data } = useHook()
        renders.push(data)
        return <div>{data ?? 'pending'}</div>
      }

      const createApp = () => (
        <QueryClientProvider client={new QueryClient()}>
          <HydrationBoundary state={outer}>
            <HydrationBoundary state={inner}>
              <Page />
            </HydrationBoundary>
          </HydrationBoundary>
        </QueryClientProvider>
      )

      const container = document.createElement('div')
      document.body.appendChild(container)
      container.innerHTML = renderToString(createApp())
      const serverText = container.textContent
      renders.length = 0

      const onRecoverableError = vi.fn<(error: unknown) => void>()
      render(createApp(), { container, hydrate: true, onRecoverableError })
      await vi.advanceTimersByTimeAsync(0)

      expect(onRecoverableError).not.toHaveBeenCalled()
      return { serverText, renders, container }
    }

    describe.each(Object.entries(hooks))('%s', (_name, useHook) => {
      it('should render the data of the outer boundary when it is newer', async () => {
        const { serverText, renders } = await renderAndHydrate(
          useHook,
          createState('outer', 2000),
          createState('inner', 1000),
        )

        expect(serverText).toBe('outer')
        expect(renders).toStrictEqual(['outer'])
      })

      it('should render the data of the inner boundary when it is newer', async () => {
        const { serverText, renders, container } = await renderAndHydrate(
          useHook,
          createState('outer', 1000),
          createState('inner', 2000),
        )

        expect(serverText).toBe('inner')
        expect(renders[0]).toBe('inner')
        expect(container.textContent).toBe('inner')
      })

      it('should render the data of the outer boundary while the query of the inner boundary is pending', async () => {
        const { serverText, renders, container } = await renderAndHydrate(
          useHook,
          createState('outer', 1000),
          createPendingState(sleep(100).then(() => 'streamed')),
        )

        expect(serverText).toBe('outer')
        expect(renders[0]).toBe('outer')
        expect(container.textContent).toBe('outer')

        await vi.advanceTimersByTimeAsync(100)
        expect(container.textContent).toBe('streamed')
      })
    })

    // A Suspense hook waits for the pending query instead.
    it.each([hooks.useQuery, hooks.useQueries])(
      'should render the data of the inner boundary when the query of the outer boundary is pending',
      async (useHook) => {
        const { serverText, renders } = await renderAndHydrate(
          useHook,
          createPendingState(new Promise(noop)),
          createState('inner', 1000),
        )

        expect(serverText).toBe('inner')
        expect(renders[0]).toBe('inner')
      },
    )
  })

  it('should render the streamed data with useSuspenseQuery when the query was pending at dehydration', async () => {
    const prefetchClient = new QueryClient()
    void prefetchClient
      .query({
        queryKey: ['streamed'],
        queryFn: () => sleep(10).then(() => ['streamed']),
      })
      .catch(noop)
    const dehydratedState = dehydrate(prefetchClient, {
      shouldDehydrateQuery: () => true,
    })
    await vi.advanceTimersByTimeAsync(10)
    // The promise has settled by the time the state is read, as a streamed promise can have.
    dehydratedState.queries[0]!.promise = {
      then: (onFulfilled) => Promise.resolve(onFulfilled?.(['streamed'])),
    } as Promise<unknown>
    prefetchClient.clear()

    const renders: Array<unknown> = []

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: ['streamed'],
        queryFn: () => sleep(10).then(() => ['fetched']),
        staleTime: Infinity,
      })
      renders.push(data)
      return <div>{JSON.stringify(data)}</div>
    }

    function App({ queryClient }: { queryClient: QueryClient }) {
      return (
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={dehydratedState}>
            <React.Suspense fallback="loading">
              <Page />
            </React.Suspense>
          </HydrationBoundary>
        </QueryClientProvider>
      )
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = renderToString(
      <App queryClient={new QueryClient()} />,
    )
    expect(container.textContent).toBe('["streamed"]')

    renders.length = 0
    const queryClient = new QueryClient()
    const rendered = render(<App queryClient={queryClient} />, {
      container,
      hydrate: true,
    })
    await vi.advanceTimersByTimeAsync(0)

    expect(renders[0]).toStrictEqual(['streamed'])
    expect(rendered.getByText('["streamed"]')).toBeInTheDocument()

    queryClient.clear()
  })

  it('should hydrate data that a selector turns into a function while the client query is pending', async () => {
    const dehydratedState = JSON.parse(stringifiedState)

    function Page() {
      const { data, isSuccess } = useQuery({
        queryKey: ['string'],
        queryFn: () => sleep(10).then(() => ['fetched']),
        select: (value) => () => value,
        staleTime: Infinity,
      })
      return <div>{isSuccess ? JSON.stringify(data()) : 'pending'}</div>
    }

    function App({ queryClient }: { queryClient: QueryClient }) {
      return (
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={dehydratedState}>
            <Page />
          </HydrationBoundary>
        </QueryClientProvider>
      )
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = renderToString(
      <App queryClient={new QueryClient()} />,
    )
    expect(container.textContent).toBe('["stringCached"]')

    // The client cache already holds the query without data, so the boundary hydrates it in an effect.
    const queryClient = new QueryClient()
    queryClient.getQueryCache().build(queryClient, { queryKey: ['string'] })
    const onRecoverableError = vi.fn<(error: unknown) => void>()
    const rendered = render(<App queryClient={queryClient} />, {
      container,
      hydrate: true,
      onRecoverableError,
    })
    await vi.advanceTimersByTimeAsync(0)

    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(rendered.getByText('["stringCached"]')).toBeInTheDocument()

    queryClient.clear()
  })

  it('should render the cache of an explicit client that the boundary does not hydrate on the server', () => {
    const dehydratedState = JSON.parse(stringifiedState)
    const boundaryClient = new QueryClient()
    const otherClient = new QueryClient()
    otherClient.setQueryData(['string'], ['otherClient'])

    function Page() {
      const { data } = useQuery(
        {
          queryKey: ['string'],
          queryFn: () => sleep(10).then(() => ['fetched']),
          staleTime: Infinity,
        },
        otherClient,
      )
      const [{ data: queriesData }] = useQueries(
        {
          queries: [
            {
              queryKey: ['string'],
              queryFn: () => sleep(10).then(() => ['fetched']),
              staleTime: Infinity,
            },
          ],
        },
        otherClient,
      )
      return (
        <div>
          {JSON.stringify(data)} {JSON.stringify(queriesData)}
        </div>
      )
    }

    const html = renderToString(
      <QueryClientProvider client={boundaryClient}>
        <HydrationBoundary state={dehydratedState}>
          <Page />
        </HydrationBoundary>
      </QueryClientProvider>,
    )
    const container = document.createElement('div')
    container.innerHTML = html

    expect(container.textContent).toBe('["otherClient"] ["otherClient"]')

    boundaryClient.clear()
    otherClient.clear()
  })

  it('should render the cache of a nested provider client that the boundary does not hydrate on the server', () => {
    const dehydratedState = JSON.parse(stringifiedState)
    const boundaryClient = new QueryClient()
    const otherClient = new QueryClient()
    otherClient.setQueryData(['string'], ['otherClient'])

    function Page() {
      const { data } = useQuery({
        queryKey: ['string'],
        queryFn: () => sleep(10).then(() => ['fetched']),
        staleTime: Infinity,
      })
      return <div>{JSON.stringify(data)}</div>
    }

    const html = renderToString(
      <QueryClientProvider client={boundaryClient}>
        <HydrationBoundary state={dehydratedState}>
          <QueryClientProvider client={otherClient}>
            <Page />
          </QueryClientProvider>
        </HydrationBoundary>
      </QueryClientProvider>,
    )
    const container = document.createElement('div')
    container.innerHTML = html

    expect(container.textContent).toBe('["otherClient"]')

    boundaryClient.clear()
    otherClient.clear()
  })

  describe('when time passes between the server render and hydration', () => {
    const queryKey = ['string']
    const queryFn = vi.fn<() => Promise<Array<string>>>(() =>
      sleep(10).then(() => ['fetched']),
    )

    beforeEach(() => {
      queryFn.mockClear()
    })

    function Result({
      data,
      isFetching,
    }: {
      data: Array<string> | undefined
      isFetching: boolean
    }) {
      return (
        <div>
          {JSON.stringify(data)}
          {isFetching ? ' fetching' : ''}
        </div>
      )
    }

    // Renders on the server, and hydrates that HTML a minute later, as when the HTML was cached.
    async function hydrateLater(
      Page: React.ComponentType,
      state: DehydratedState,
    ) {
      const App = ({ queryClient }: { queryClient: QueryClient }) => (
        <QueryClientProvider client={queryClient}>
          <HydrationBoundary state={state}>
            <React.Suspense fallback="loading">
              <Page />
            </React.Suspense>
          </HydrationBoundary>
        </QueryClientProvider>
      )
      const container = document.createElement('div')
      document.body.appendChild(container)
      container.innerHTML = renderToString(
        <App queryClient={new QueryClient()} />,
      )
      const serverText = container.textContent

      vi.setSystemTime(Date.now() + 60_000)
      const onRecoverableError = vi.fn<(error: unknown) => void>()
      render(<App queryClient={new QueryClient()} />, {
        container,
        hydrate: true,
        onRecoverableError,
      })
      await vi.advanceTimersByTimeAsync(0)
      return { container, serverText, onRecoverableError }
    }

    it.each([
      {
        name: 'useQuery',
        Page: () => (
          <Result {...useQuery({ queryKey, queryFn, staleTime: 1000 })} />
        ),
      },
      {
        name: 'useQuery with a staleTime function',
        Page: () => (
          <Result {...useQuery({ queryKey, queryFn, staleTime: () => 1000 })} />
        ),
      },
      {
        name: 'useQueries',
        Page: () => (
          <Result
            {...useQueries({
              queries: [{ queryKey, queryFn, staleTime: 1000 }],
            })[0]}
          />
        ),
      },
      {
        name: 'useSuspenseQuery',
        Page: () => (
          <Result
            {...useSuspenseQuery({ queryKey, queryFn, staleTime: 1000 })}
          />
        ),
      },
    ])(
      'should hydrate data that went stale as not fetching, and refetch it after, with $name',
      async ({ Page }) => {
        const { container, serverText, onRecoverableError } =
          await hydrateLater(Page, JSON.parse(stringifiedState))

        expect(serverText).toBe('["stringCached"]')
        expect(onRecoverableError).not.toHaveBeenCalled()
        expect(queryFn).toHaveBeenCalledTimes(1)
        expect(container.textContent).toBe('["stringCached"] fetching')
        await vi.advanceTimersByTimeAsync(11)
        expect(container.textContent).toBe('["fetched"]')
      },
    )

    it('should hydrate data that was already stale on the server as fetching', async () => {
      const { serverText, onRecoverableError } = await hydrateLater(
        () => <Result {...useQuery({ queryKey, queryFn, staleTime: 0 })} />,
        JSON.parse(stringifiedState),
      )

      expect(serverText).toBe('["stringCached"] fetching')
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(queryFn).toHaveBeenCalledTimes(1)
    })

    it('should not show or start a refetch of static data', async () => {
      const { container, serverText, onRecoverableError } = await hydrateLater(
        () => (
          <Result
            {...useQuery({
              queryKey,
              queryFn,
              staleTime: 'static',
              refetchOnMount: 'always',
            })}
          />
        ),
        JSON.parse(stringifiedState),
      )

      expect(serverText).toBe('["stringCached"]')
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(queryFn).toHaveBeenCalledTimes(0)
      expect(container.textContent).toBe('["stringCached"]')
    })

    it('should hydrate streamed data that went stale as not fetching with useSuspenseQuery', async () => {
      const prefetchClient = new QueryClient()
      void prefetchClient
        .query({ queryKey, queryFn: () => sleep(10).then(() => ['streamed']) })
        .catch(noop)
      const dehydratedState = dehydrate(prefetchClient, {
        shouldDehydrateQuery: () => true,
      })
      await vi.advanceTimersByTimeAsync(10)
      // The promise has settled by the time the state is read, as a streamed promise can have.
      dehydratedState.queries[0]!.promise = {
        then: (onFulfilled) => Promise.resolve(onFulfilled?.(['streamed'])),
      } as Promise<unknown>
      prefetchClient.clear()

      const { container, serverText, onRecoverableError } = await hydrateLater(
        () => (
          <Result
            {...useSuspenseQuery({ queryKey, queryFn, staleTime: 1000 })}
          />
        ),
        dehydratedState,
      )

      expect(serverText).toBe('["streamed"]')
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(queryFn).toHaveBeenCalledTimes(1)
      expect(container.textContent).toBe('["streamed"] fetching')
      await vi.advanceTimersByTimeAsync(11)
      expect(container.textContent).toBe('["fetched"]')
    })
  })
})
