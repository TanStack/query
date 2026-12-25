import { Writable } from 'node:stream'
import { act } from '@testing-library/react'
import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToPipeableStream } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  noop,
  useInfiniteQuery,
  useQueries,
  useQuery,
  useSuspenseQueries,
  useSuspenseQuery,
} from '..'
import type { DehydratedState } from '@tanstack/query-core'

interface Setup {
  options: Record<string, unknown>
  show?: (result: any) => unknown
  serializeData?: (data: any) => any
  deserializeData?: (data: any) => any
  /** How many nested boundaries receive the query, each with its own copy. */
  boundaries?: number
  /** The server is done with the part below the component, but its code is not loaded yet. */
  isPartLazy?: boolean
  /** Runs before the browser hydrates. */
  beforeHydration?: (client: QueryClient, state: DehydratedState) => void
  /** The part below the component in the browser. */
  clientPart?: React.ComponentType<{ result: any }>
}

const key = ['issue']
const base = { queryKey: key, queryFn: () => new Promise<any>(noop) }

const hooks: Record<string, (options: any) => any> = {
  useQuery: (options) => useQuery({ ...base, ...options }),
  useSuspenseQuery: (options) => useSuspenseQuery({ ...base, ...options }),
  useQueries: (options) =>
    useQueries({ queries: [{ ...base, ...options }] })[0],
  useSuspenseQueries: (options) =>
    useSuspenseQueries({ queries: [{ ...base, ...options }] })[0],
  useInfiniteQuery: (options) =>
    useInfiniteQuery({
      ...base,
      initialPageParam: 0,
      getNextPageParam: () => null,
      ...options,
    }),
}

describe.each(Object.keys(hooks))('hydrating %s', (name) => {
  const useHook = hooks[name]!
  const data =
    name === 'useInfiniteQuery'
      ? { pages: [{ title: 'old' }], pageParams: [0] }
      : { title: 'old' }

  const withTitle = (title: string) =>
    JSON.parse(JSON.stringify(data).replace('old', title))

  let log: Array<string>
  let effects: number
  let client: QueryClient
  const onRecoverableError = vi.fn<(error: unknown) => void>()

  beforeEach(() => {
    vi.useFakeTimers()
    onRecoverableError.mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  // Hydrates a component with a query 2 seconds after the server rendered it. The part below that
  // component can't hydrate yet, by default because the server is not done with it.
  async function hydrate({
    options,
    show = (result) => Boolean(result.data),
    serializeData,
    deserializeData,
    boundaries = 1,
    isPartLazy = false,
    beforeHydration,
    clientPart,
  }: Setup) {
    function Issue({
      part: Part,
    }: {
      part: React.ComponentType<{ result: any }>
    }) {
      const result = useHook(options)
      const text = String(show(result))
      log.push(text)
      // Reading the data tracks it, so leave that to the part when it reads the result.
      const data = clientPart ? undefined : result.data
      React.useEffect(() => {
        effects++
      }, [data])
      return (
        <p>
          {text}:
          <React.Suspense fallback="the server is not done">
            <Part result={result} />
          </React.Suspense>
        </p>
      )
    }

    const tree = (
      queryClient: QueryClient,
      states: Array<DehydratedState>,
      part: React.ComponentType<{ result: any }>,
    ) => (
      <QueryClientProvider client={queryClient}>
        {states.reduce<React.ReactNode>(
          (children, state) => (
            <HydrationBoundary
              state={state}
              options={{ defaultOptions: { deserializeData } }}
            >
              {children}
            </HydrationBoundary>
          ),
          <Issue part={part} />,
        )}
      </QueryClientProvider>
    )

    const notReady = React.lazy(() => new Promise<never>(noop))

    log = []
    const serverClient = new QueryClient()
    serverClient.setQueryData(key, data)
    const states = Array.from({ length: boundaries }, () =>
      dehydrate(serverClient, { serializeData }),
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    let html = ''
    await new Promise<void>((resolve) => {
      const { pipe } = renderToPipeableStream(
        tree(
          new QueryClient(),
          states,
          isPartLazy ? () => 'server content' : notReady,
        ),
        {
          onShellReady: () => {
            pipe(
              new Writable({
                write(chunk, _encoding, callback) {
                  html += String(chunk)
                  callback()
                },
              }),
            )
            resolve()
          },
        },
      )
    })
    container.innerHTML = html
    expect(container.textContent).toContain(
      isPartLazy ? 'server content' : 'the server is not done',
    )

    vi.setSystemTime(Date.now() + 2000)
    // React only waits for a missing part while the document is loading.
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')
    log = []
    effects = 0
    client = new QueryClient()
    beforeHydration?.(client, states[0]!)
    await act(() => {
      hydrateRoot(
        container,
        tree(
          client,
          JSON.parse(JSON.stringify(states)),
          clientPart ?? (isPartLazy ? notReady : () => 'client'),
        ),
        { onRecoverableError },
      )
    })
    return container
  }

  const getOutcome = (container: HTMLElement) => ({
    renders: log,
    effects,
    keepsServerHtml: container.textContent.includes('the server is not done'),
    errors: onRecoverableError.mock.calls,
  })

  const renderedOnce = {
    renders: ['true'],
    effects: 1,
    keepsServerHtml: true,
    errors: [],
  }

  const select = () => ({ title: 'selected' })

  it.each([
    ['fresh data', { staleTime: Infinity }],
    ['stale data', { staleTime: 1000 }],
    ['fresh data and select', { staleTime: Infinity, select }],
    ['stale data and select', { staleTime: 1000, select }],
    [
      'fresh data and notifyOnChangeProps all',
      { staleTime: Infinity, notifyOnChangeProps: 'all' },
    ],
    [
      'stale data and notifyOnChangeProps none',
      { staleTime: 1000, notifyOnChangeProps: 'none' },
    ],
  ])('should render once with %s', async (_name, options) => {
    const container = await hydrate({ options })

    expect(getOutcome(container)).toStrictEqual(renderedOnce)
  })

  it.each([1, 2])(
    'should render once and deserialize once with %i boundaries',
    async (boundaries) => {
      const deserializeData = vi.fn<(serialized: { json: object }) => object>(
        ({ json }) => ({ ...json }),
      )
      const container = await hydrate({
        options: { staleTime: Infinity },
        serializeData: (json) => ({ json }),
        deserializeData,
        boundaries,
      })

      expect(getOutcome(container)).toStrictEqual(renderedOnce)
      // Once by the server render, and once by the client.
      expect(deserializeData).toHaveBeenCalledTimes(2)
    },
  )

  it('should render once when two boundaries have a copy of the data', async () => {
    const container = await hydrate({
      options: { staleTime: Infinity },
      boundaries: 2,
    })

    expect(getOutcome(container)).toStrictEqual(renderedOnce)
  })

  it('should keep showing content whose code is not loaded yet', async () => {
    const container = await hydrate({
      options: { staleTime: Infinity },
      isPartLazy: true,
    })

    expect(container.textContent).toContain('server content')
  })

  it('should render again when something it shows changed since the server render', async () => {
    const container = await hydrate({
      options: { staleTime: 1000 },
      show: (result) => (result.isFetching ? 'fetching' : 'idle'),
    })

    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(log[0]).toBe('idle')
    expect(log.at(-1)).toBe('fetching')
    expect(container.textContent).toContain('fetching:')
  })

  it.each([undefined, 'none'] as const)(
    'should show newer data of the browser after hydration with notifyOnChangeProps %s',
    async (notifyOnChangeProps) => {
      const container = await hydrate({
        options: { staleTime: Infinity, notifyOnChangeProps },
        show: (result) => JSON.stringify(result.data),
        beforeHydration: (queryClient) =>
          queryClient.setQueryData(key, withTitle('new')),
      })

      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(log[0]).toContain('old')
      expect(container.textContent).toContain('new')
    },
  )

  it.each([false, true])(
    'should hydrate when the browser has other data of the same version, with deserializeData %s',
    async (isSerialized) => {
      const container = await hydrate({
        options: { staleTime: Infinity },
        show: (result) => JSON.stringify(result.data),
        serializeData: isSerialized ? (json) => ({ json }) : undefined,
        deserializeData: isSerialized ? ({ json }) => ({ ...json }) : undefined,
        // Such as a persister that does not store every field.
        beforeHydration: (queryClient, state) =>
          queryClient.setQueryData(key, withTitle('restored'), {
            updatedAt: state.queries[0]!.state.dataUpdatedAt,
          }),
      })

      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(log[0]).toContain('old')
      expect(container.textContent).toContain('restored')
    },
  )

  it('should render once when two boundaries have a copy of data that deserializes to an object with a date', async () => {
    const container = await hydrate({
      options: { staleTime: Infinity },
      serializeData: (json) => ({ json }),
      deserializeData: ({ json }) => ({ ...json, date: new Date(0) }),
      boundaries: 2,
    })

    expect(getOutcome(container)).toStrictEqual(renderedOnce)
  })

  it('should show newer data of the browser when only a child that hydrates later reads it', async () => {
    let loadPart!: () => void
    const part = React.lazy(
      () =>
        new Promise<{ default: React.ComponentType<{ result: any }> }>(
          (resolve) => {
            loadPart = () =>
              resolve({
                default: ({ result }) => JSON.stringify(result.data),
              })
          },
        ),
    )
    const container = await hydrate({
      options: { staleTime: Infinity },
      show: (result) => result.isPending,
      beforeHydration: (queryClient) =>
        queryClient.setQueryData(key, withTitle('new')),
      isPartLazy: true,
      clientPart: part,
    })
    await act(async () => {
      loadPart()
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(container.textContent).toContain('new')
  })

  it('should still render later updates', async () => {
    const container = await hydrate({
      options: { staleTime: Infinity },
      show: (result) => JSON.stringify(result.data),
    })
    expect(container.textContent).toContain('old')

    await act(async () => {
      client.setQueryData(key, withTitle('new'))
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(container.textContent).toContain('new')
  })
})
