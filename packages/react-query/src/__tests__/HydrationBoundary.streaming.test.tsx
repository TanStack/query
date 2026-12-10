import { Query } from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { act } from '@testing-library/react'
import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  noop,
  useQuery,
  useSuspenseQuery,
} from '..'
import type { DehydratedState } from '@tanstack/query-core'

// A query that was still pending when it was dehydrated, with the promise that streams its data to
// the side that renders it.
function createPendingState(promise: PromiseLike<unknown>): DehydratedState {
  const prefetchClient = new QueryClient()
  void prefetchClient
    .query({
      queryKey: ['key'],
      queryFn: () => sleep(10).then(() => 'streamed'),
    })
    .catch(noop)
  const state = dehydrate(prefetchClient, { shouldDehydrateQuery: () => true })
  expect(state.queries[0]!.state.status).toBe('pending')
  expect(state.queries[0]!.state.data).toBeUndefined()
  return {
    ...state,
    queries: state.queries.map((query) => ({
      ...query,
      promise: promise as Promise<unknown>,
    })),
  }
}

// A promise that has already resolved, as a streamed promise is when its data arrived before
// hydration: it calls back synchronously.
const resolvedThenable = <T,>(value: T) =>
  ({
    then: (onFulfilled?: (value: T) => unknown) =>
      Promise.resolve(onFulfilled?.(value)),
  }) as Promise<T>

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('HydrationBoundary with a streamed query and a hook with initialData', () => {
  let log: Array<string>
  let side: 'server' | 'client'
  let liveClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    log = []
    // Records when 'initialData' turns a query without data into a success, and whether that
    // query is in the real cache ('live') or in the private client of the boundary ('snapshot').
    const setOptions = Query.prototype.setOptions
    vi.spyOn(Query.prototype, 'setOptions').mockImplementation(function (
      this: Query,
      options,
    ) {
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- the constructor calls 'setOptions' before it assigns 'state'
      const hadData = this.state?.data !== undefined
      setOptions.call(this, options)
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- see above
      if (!hadData && this.state?.data !== undefined) {
        const isLive = liveClient.getQueryCache().getAll().includes(this)
        log.push(
          `${side}:${isLive ? 'live' : 'snapshot'}-query:${String(this.state.data)}`,
        )
      }
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  function Seed() {
    const { data } = useQuery({
      queryKey: ['key'],
      queryFn: () => sleep(10).then(() => 'fetched'),
      initialData: 'seed',
      staleTime: Infinity,
    })
    log.push(`${side}:useQuery:${data}`)
    return <div>useQuery={data};</div>
  }

  function SuspenseReader() {
    const { data } = useSuspenseQuery({
      queryKey: ['key'],
      queryFn: () => sleep(10).then(() => 'fetched'),
      staleTime: Infinity,
    })
    log.push(`${side}:useSuspenseQuery:${String(data)}`)
    return <div>useSuspenseQuery={String(data)};</div>
  }

  function renderOnServer(app: (state: DehydratedState) => React.ReactNode) {
    side = 'server'
    liveClient = new QueryClient()
    const container = document.createElement('div')
    document.body.appendChild(container)
    // The streamed data has not arrived while the server renders.
    container.innerHTML = renderToString(
      app(createPendingState(new Promise(noop))),
    )
    liveClient.clear()
    return container
  }

  async function hydrateOnClient(
    container: HTMLElement,
    app: React.ReactNode,
    onRecoverableError: (error: unknown) => void,
  ) {
    let root!: ReturnType<typeof hydrateRoot>
    // An awaited act, so that a hook that suspends while hydrating is retried.
    // oxlint-disable-next-line typescript/require-await -- an async callback makes act wait for the suspended work
    await act(async () => {
      root = hydrateRoot(container, app, { onRecoverableError })
    })
    return root
  }

  describe('both hooks in the same Suspense boundary', () => {
    const App = ({ state }: { state: DehydratedState }) => (
      <QueryClientProvider client={liveClient}>
        <HydrationBoundary state={state}>
          <React.Suspense fallback="loading">
            <Seed />
            <SuspenseReader />
          </React.Suspense>
        </HydrationBoundary>
      </QueryClientProvider>
    )

    function renderAppOnServer() {
      const container = renderOnServer((state) => <App state={state} />)
      // useSuspenseQuery does not suspend: it reads the real cache, which useQuery seeded first.
      // Its server snapshot holds 'seed' too, as useQuery seeded the snapshot query before.
      expect(log).toStrictEqual([
        'server:live-query:seed',
        'server:snapshot-query:seed',
        'server:useQuery:seed',
        'server:useSuspenseQuery:seed',
      ])
      expect(container.textContent).toBe('useQuery=seed;useSuspenseQuery=seed;')
      log = []
      return container
    }

    it('should hydrate with the seeded data when the streamed data arrived before hydration', async () => {
      const container = renderAppOnServer()

      side = 'client'
      liveClient = new QueryClient()
      const onRecoverableError = vi.fn<(error: unknown) => void>()
      const root = await hydrateOnClient(
        container,
        <App state={createPendingState(resolvedThenable('streamed'))} />,
        onRecoverableError,
      )

      expect(onRecoverableError).not.toHaveBeenCalled()
      // The real cache already holds the streamed data, so only the snapshot query is seeded. Both
      // hooks hydrate with 'seed', then render the real cache.
      expect(log).toStrictEqual([
        'client:snapshot-query:seed',
        'client:useQuery:seed',
        'client:useSuspenseQuery:seed',
        'client:useQuery:streamed',
        'client:useSuspenseQuery:streamed',
      ])
      expect(container.textContent).toBe(
        'useQuery=streamed;useSuspenseQuery=streamed;',
      )

      act(() => root.unmount())
      liveClient.clear()
    })

    it('should hydrate with the seeded data when the streamed data is pending at hydration', async () => {
      const container = renderAppOnServer()

      side = 'client'
      liveClient = new QueryClient()
      const stream = deferred<string>()
      const onRecoverableError = vi.fn<(error: unknown) => void>()
      const root = await hydrateOnClient(
        container,
        <App state={createPendingState(stream.promise)} />,
        onRecoverableError,
      )

      expect(onRecoverableError).not.toHaveBeenCalled()
      // Both hooks hydrate with 'seed', and render the real cache, which useQuery seeded too, after
      // hydration.
      expect(log).toStrictEqual([
        'client:live-query:seed',
        'client:snapshot-query:seed',
        'client:useQuery:seed',
        'client:useSuspenseQuery:seed',
        'client:useQuery:seed',
        'client:useSuspenseQuery:seed',
      ])
      expect(container.textContent).toBe('useQuery=seed;useSuspenseQuery=seed;')

      log = []
      await act(async () => {
        stream.resolve('streamed')
        await vi.advanceTimersByTimeAsync(0)
      })

      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(log).toStrictEqual([
        'client:useQuery:streamed',
        'client:useSuspenseQuery:streamed',
      ])
      expect(container.textContent).toBe(
        'useQuery=streamed;useSuspenseQuery=streamed;',
      )

      act(() => root.unmount())
      liveClient.clear()
    })
  })

  describe('the hooks in separate Suspense boundaries that hydrate in another order', () => {
    const App = ({
      state,
      First,
    }: {
      state: DehydratedState
      First: React.ComponentType
    }) => (
      <QueryClientProvider client={liveClient}>
        <HydrationBoundary state={state}>
          <React.Suspense fallback="loading-1">
            <First />
          </React.Suspense>
          <React.Suspense fallback="loading-2">
            <SuspenseReader />
          </React.Suspense>
        </HydrationBoundary>
      </QueryClientProvider>
    )

    function renderAppOnServer() {
      // The server has loaded the code of the first boundary before it renders.
      const ServerFirst = React.lazy(() => resolvedThenable({ default: Seed }))
      const container = renderOnServer((state) => (
        <App state={state} First={ServerFirst} />
      ))
      expect(log).toStrictEqual([
        'server:live-query:seed',
        'server:snapshot-query:seed',
        'server:useQuery:seed',
        'server:useSuspenseQuery:seed',
      ])
      expect(container.innerHTML).toBe(
        '<!--$--><div>useQuery=<!-- -->seed<!-- -->;</div><!--/$-->' +
          '<!--$--><div>useSuspenseQuery=<!-- -->seed<!-- -->;</div><!--/$-->',
      )
      log = []
      return container
    }

    async function hydrateSecondBoundaryFirst(
      container: HTMLElement,
      streamedPromise: PromiseLike<unknown>,
    ) {
      side = 'client'
      // The client loads the code of the first boundary only after the second has hydrated.
      const chunk = deferred<{ default: typeof Seed }>()
      const ClientFirst = React.lazy(() => chunk.promise)
      const onRecoverableError = vi.fn<(error: unknown) => void>()
      const root = await hydrateOnClient(
        container,
        <App state={createPendingState(streamedPromise)} First={ClientFirst} />,
        onRecoverableError,
      )
      return { root, chunk, onRecoverableError }
    }

    async function expectMismatchInSecondBoundary(
      container: HTMLElement,
      root: ReturnType<typeof hydrateRoot>,
      chunk: ReturnType<typeof deferred<{ default: typeof Seed }>>,
      onRecoverableError: ReturnType<typeof vi.fn>,
    ) {
      // The second boundary hydrates before useQuery ran on the client, so nothing has seeded the
      // snapshot query. useSuspenseQuery cannot use the dehydrated query without data, renders the
      // real cache, and does not match the server HTML. React renders the boundary again on the
      // client.
      expect(log).toStrictEqual([
        'client:useSuspenseQuery:streamed',
        'client:useSuspenseQuery:streamed',
      ])
      expect(onRecoverableError).toHaveBeenCalledTimes(1)
      const [error] = onRecoverableError.mock.calls[0]!
      expect(String(error)).toContain(
        "Hydration failed because the server rendered text didn't match the client.",
      )
      expect(String(error)).toMatch(/\+ +streamed\n- +seed/)
      expect((error as Error).cause).toBeUndefined()
      expect(container.innerHTML).toBe(
        '<!--$--><div>useQuery=<!-- -->seed<!-- -->;</div><!--/$-->' +
          '<div>useSuspenseQuery=streamed;</div>',
      )

      log = []
      await act(async () => {
        chunk.resolve({ default: Seed })
        await vi.advanceTimersByTimeAsync(0)
      })

      // The first boundary hydrates later. The real cache holds data by then, so useQuery seeds
      // only the snapshot query and hydrates with 'seed', which matches the server HTML.
      expect(log).toStrictEqual([
        'client:snapshot-query:seed',
        'client:useQuery:seed',
        'client:useQuery:streamed',
      ])
      expect(onRecoverableError).toHaveBeenCalledTimes(1)
      expect(container.textContent).toBe(
        'useQuery=streamed;useSuspenseQuery=streamed;',
      )

      act(() => root.unmount())
      liveClient.clear()
    }

    it('reproduces a hydration mismatch in the second boundary when the streamed data arrived before hydration', async () => {
      const container = renderAppOnServer()

      liveClient = new QueryClient()
      const { root, chunk, onRecoverableError } =
        await hydrateSecondBoundaryFirst(
          container,
          resolvedThenable('streamed'),
        )

      // Nothing suspended on the query, so the second boundary hydrated right away.
      expect(onRecoverableError).toHaveBeenCalledTimes(1)
      await expectMismatchInSecondBoundary(
        container,
        root,
        chunk,
        onRecoverableError,
      )
    })

    it('reproduces a hydration mismatch in the second boundary when the streamed data is pending at hydration', async () => {
      const container = renderAppOnServer()

      liveClient = new QueryClient()
      const stream = deferred<string>()
      const { root, chunk, onRecoverableError } =
        await hydrateSecondBoundaryFirst(container, stream.promise)

      // useSuspenseQuery suspended on the pending query, so nothing has hydrated yet.
      expect(log).toStrictEqual([])
      expect(onRecoverableError).not.toHaveBeenCalled()
      await act(async () => {
        stream.resolve('streamed')
        await vi.advanceTimersByTimeAsync(0)
      })

      await expectMismatchInSecondBoundary(
        container,
        root,
        chunk,
        onRecoverableError,
      )
    })
  })
})
