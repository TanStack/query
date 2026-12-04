import { persistQueryClientSave } from '@tanstack/query-persist-client-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { QueryClient, noop, useQueries, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, within } from '@testing-library/react'
import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PersistQueryClientProvider } from '../PersistQueryClientProvider'
import type {
  PersistedClient,
  Persister,
  Promisable,
} from '@tanstack/query-persist-client-core'
import type {
  DefinedUseQueryResult,
  Query,
  UseQueryResult,
} from '@tanstack/react-query'

const createMockPersister = (): Persister => {
  let storedState: PersistedClient | undefined

  return {
    persistClient(persistClient: PersistedClient) {
      storedState = persistClient
    },
    async restoreClient() {
      return sleep(10).then(() => storedState)
    },
    removeClient() {
      storedState = undefined
    },
  }
}

const createMockErrorPersister = (
  removeClient: Persister['removeClient'],
): [Error, Persister] => {
  const error = new Error('restore failed')
  return [
    error,
    {
      async persistClient() {
        // noop
      },
      async restoreClient() {
        await sleep(10)
        throw error
      },
      removeClient,
    },
  ]
}

describe('PersistQueryClientProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should restore cache from persister', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
      })

      states.push(state)

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    expect(rendered.getByText('fetchStatus: idle')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    expect(states).toHaveLength(3)

    expect(states[0]).toMatchObject({
      status: 'pending',
      fetchStatus: 'idle',
      data: undefined,
    })

    expect(states[1]).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: 'hydrated',
    })

    expect(states[2]).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'fetched',
    })
  })

  const hydrationDataUpdatedAt = Date.UTC(2026, 0, 1)

  const hydrationStaleTimes = [
    { name: 'numeric staleTime', staleTime: 1000 },
    { name: 'callback staleTime', staleTime: () => 1000 },
    {
      name: 'different durations',
      staleTime: (query: Query<string>) =>
        query.state.dataUpdatedAt === hydrationDataUpdatedAt ? 2000 : 100,
      restoredFreshness: 'stale',
    },
    {
      name: 'static server data',
      staleTime: (query: Query<string>) =>
        query.state.dataUpdatedAt === hydrationDataUpdatedAt
          ? ('static' as const)
          : 100,
      restoredFreshness: 'stale',
    },
    {
      name: 'static restored data',
      staleTime: (query: Query<string>) =>
        query.state.dataUpdatedAt === hydrationDataUpdatedAt
          ? 100
          : ('static' as const),
      serverFreshness: 'stale',
      invalidatedFreshness: 'fresh',
    },
  ]

  it.each(hydrationStaleTimes)('hydrates with $name', async (testCase) => {
    const {
      staleTime,
      serverFreshness = 'fresh',
      restoredFreshness = 'fresh',
      invalidatedFreshness = 'stale',
    } = testCase
    const queryKey = createKey()
    const serverClient = new QueryClient()
    const client = new QueryClient()
    const persistedClient = new QueryClient()
    const persister = createMockPersister()
    const onRecoverableError = vi.fn<(error: unknown) => void>()
    const updatedAt = hydrationDataUpdatedAt
    serverClient.setQueryData(queryKey, 'data', { updatedAt })
    client.setQueryData(queryKey, 'data', { updatedAt })
    vi.setSystemTime(updatedAt + 100)

    function Page() {
      const { isStale } = useQuery({
        queryKey,
        queryFn: async () => 'data',
        staleTime,
        refetchOnMount: false,
      })

      return <div>{isStale ? 'stale' : 'fresh'}</div>
    }

    let resolvePage!: (module: { default: typeof Page }) => void
    const delayedPage = new Promise<{ default: typeof Page }>((resolve) => {
      resolvePage = resolve
    })
    const LazyPage = React.lazy(() => delayedPage)

    function App({
      queryClient,
      PageComponent,
    }: {
      queryClient: QueryClient
      PageComponent: React.ComponentType
    }) {
      return (
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{ persister }}
        >
          <React.Suspense fallback={<div>suspended</div>}>
            <PageComponent />
          </React.Suspense>
        </PersistQueryClientProvider>
      )
    }

    const container = document.createElement('div')
    container.innerHTML = renderToString(
      <App queryClient={serverClient} PageComponent={Page} />,
    )
    const rendered = within(container)
    const serverElement = rendered.getByText(serverFreshness)

    vi.setSystemTime(updatedAt + 500)
    persistedClient.setQueryData(queryKey, 'data')
    await persistQueryClientSave({ queryClient: persistedClient, persister })

    let root: ReturnType<typeof hydrateRoot> | undefined
    try {
      await act(() => {
        root = hydrateRoot(
          container,
          <App queryClient={client} PageComponent={LazyPage} />,
          { onRecoverableError },
        )
      })
      await act(() => vi.advanceTimersByTimeAsync(10))
      expect(client.getQueryState(queryKey)?.dataUpdatedAt).toBe(
        updatedAt + 500,
      )

      vi.setSystemTime(updatedAt + 1100)
      await act(async () => {
        resolvePage({ default: Page })
        await delayedPage
      })

      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(rendered.getByText(restoredFreshness)).toBe(serverElement)

      await act(async () => {
        await client.invalidateQueries({ queryKey, refetchType: 'none' })
        await vi.advanceTimersByTimeAsync(1)
      })
      expect(rendered.getByText(invalidatedFreshness)).toBe(serverElement)
    } finally {
      await act(() => root?.unmount())
      client.clear()
      serverClient.clear()
      persistedClient.clear()
    }
  })

  it.each([
    { serverData: undefined, initialData: undefined, markup: 'loading' },
    {
      serverData: 'server data',
      initialData: undefined,
      markup: 'server data',
    },
    { serverData: undefined, initialData: 'seed', markup: 'seed' },
  ])(
    'should preserve $markup until a delayed boundary hydrates',
    async ({ serverData, initialData, markup }) => {
      const key = createKey()
      const serverClient = new QueryClient()
      const client = new QueryClient()
      const persistedClient = new QueryClient()
      const persister = createMockPersister()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        Promise.resolve('fetched'),
      )
      const onRecoverableError = vi.fn<(error: unknown) => void>()

      const updatedAt = Date.now() - 1
      serverClient.setQueryData(key, serverData, { updatedAt })
      client.setQueryData(key, serverData, { updatedAt })
      persistedClient.setQueryData(key, 'restored')
      await persistQueryClientSave({ queryClient: persistedClient, persister })

      function Page() {
        const options = {
          queryKey: key,
          queryFn,
          staleTime: Infinity,
        }
        const selected = useQuery({
          ...options,
          initialData,
          select: (value) => () => value,
        })
        const shared = useQuery(options)

        return (
          <div>
            {selected.data?.() ?? 'loading'} / {shared.data ?? 'loading'} /{' '}
            {shared.isStale ? 'stale' : 'fresh'}
          </div>
        )
      }

      let resolvePage!: (module: { default: typeof Page }) => void
      const delayedPage = new Promise<{ default: typeof Page }>((resolve) => {
        resolvePage = resolve
      })
      const LazyPage = React.lazy(() => delayedPage)
      function App({
        queryClient,
        PageComponent,
      }: {
        queryClient: QueryClient
        PageComponent: React.ComponentType
      }) {
        return (
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{ persister }}
          >
            <React.Suspense fallback={<div>suspended</div>}>
              <PageComponent />
            </React.Suspense>
          </PersistQueryClientProvider>
        )
      }

      const container = document.createElement('div')
      container.innerHTML = renderToString(
        <App queryClient={serverClient} PageComponent={Page} />,
      )
      const rendered = within(container)
      const serverFreshness =
        serverData === undefined && initialData === undefined
          ? 'stale'
          : 'fresh'
      const serverText = `${markup} / ${markup} / ${serverFreshness}`
      const serverElement = rendered.getByText(serverText)

      let root: ReturnType<typeof hydrateRoot> | undefined
      try {
        await act(() => {
          root = hydrateRoot(
            container,
            <App queryClient={client} PageComponent={LazyPage} />,
            { onRecoverableError },
          )
        })

        await act(() => vi.advanceTimersByTimeAsync(10))
        expect(client.getQueryData(key)).toBe('restored')
        expect(container.textContent).toBe(serverText)

        await act(async () => {
          resolvePage({ default: Page })
          await delayedPage
        })

        expect(onRecoverableError).not.toHaveBeenCalled()
        expect(rendered.getByText('restored / restored / fresh')).toBe(
          serverElement,
        )
        expect(queryFn).not.toHaveBeenCalled()
      } finally {
        await act(() => root?.unmount())
        client.clear()
        serverClient.clear()
        persistedClient.clear()
      }
    },
  )

  it('should subscribe correctly in StrictMode', async () => {
    const key = createKey()

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
      })

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
          <button
            onClick={() => {
              queryClient.setQueryData(key, 'updated')
            }}
          >
            update
          </button>
        </div>
      )
    }

    const rendered = render(
      <React.StrictMode>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{ persister }}
        >
          <Page />
        </PersistQueryClientProvider>
        ,
      </React.StrictMode>,
    )

    expect(rendered.getByText('fetchStatus: idle')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /update/i }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(rendered.getByText('updated')).toBeInTheDocument()

    const statePromise = persister.restoreClient()
    await act(() => vi.advanceTimersByTimeAsync(10))
    const state = await statePromise

    expect(state?.clientState.queries[0]?.state.data).toBe('updated')
  })

  it('should also put useQueries into idle state', async () => {
    const key = createKey()
    const states: Array<UseQueryResult> = []

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    function Page() {
      const [state] = useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => sleep(10).then(() => 'fetched'),
          },
        ],
      })

      states.push(state)

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    expect(rendered.getByText('fetchStatus: idle')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    expect(states).toHaveLength(3)

    expect(states[0]).toMatchObject({
      status: 'pending',
      fetchStatus: 'idle',
      data: undefined,
    })

    expect(states[1]).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: 'hydrated',
    })

    expect(states[2]).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'fetched',
    })
  })

  it('should show initialData while restoring', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<string>> = []

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
        initialData: 'initial',
        // make sure that initial data is older than the hydration data
        // otherwise initialData would be newer and takes precedence
        initialDataUpdatedAt: 1,
      })

      states.push(state)

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    expect(rendered.getByText('initial')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    expect(states).toHaveLength(3)

    expect(states[0]).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'initial',
    })

    expect(states[1]).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: 'hydrated',
    })

    expect(states[2]).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'fetched',
    })
  })

  it('should not refetch after restoring when data is fresh', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    let fetched = false

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: async () => {
          await sleep(10)
          fetched = true
          return 'fetched'
        },
        staleTime: Infinity,
      })

      states.push(state)

      return (
        <div>
          <h1>data: {state.data ?? 'null'}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    expect(rendered.getByText('data: null')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: hydrated')).toBeInTheDocument()

    expect(states).toHaveLength(2)

    expect(fetched).toBe(false)

    expect(states[0]).toMatchObject({
      status: 'pending',
      fetchStatus: 'idle',
      data: undefined,
    })

    expect(states[1]).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'hydrated',
    })
  })

  it('should call onSuccess after successful restoring', async () => {
    const key = createKey()

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
      })

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const onSuccess = vi.fn<() => void>()

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
        onSuccess={onSuccess}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    expect(onSuccess).toHaveBeenCalledTimes(0)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    expect(onSuccess).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()
  })

  it('should await onSuccess after successful restoring', async () => {
    const key = createKey()

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    const states: Array<string> = []

    function Page() {
      const { data, fetchStatus } = useQuery({
        queryKey: key,
        queryFn: async () => {
          states.push('fetching')
          await sleep(10)
          states.push('fetched')
          return 'fetched'
        },
      })

      return (
        <div>
          <h1>{data}</h1>
          <h2>fetchStatus: {fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
        onSuccess={async () => {
          states.push('onSuccess')
          await sleep(20)
          states.push('onSuccess done')
        }}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    await act(() => vi.advanceTimersByTimeAsync(30))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    expect(states).toStrictEqual([
      'onSuccess',
      'onSuccess done',
      'fetching',
      'fetched',
    ])
  })

  it('should remove cache after non-successful restoring', async () => {
    const key = createKey()
    const consoleErrorMock = vi.spyOn(console, 'error')
    vi.spyOn(console, 'warn').mockReturnValue(undefined)
    consoleErrorMock.mockReturnValue(undefined)

    const queryClient = new QueryClient()
    const removeClient = vi.fn<() => Promisable<void>>()
    const onSuccess = vi.fn<() => void>()
    const onError = vi.fn<() => void>()

    const [error, persister] = createMockErrorPersister(removeClient)

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
      })

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister }}
        onSuccess={onSuccess}
        onError={onError}
      >
        <Page />
      </PersistQueryClientProvider>,
    )

    await act(() => vi.advanceTimersByTimeAsync(10))
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()
    expect(removeClient).toHaveBeenCalledTimes(1)
    expect(onSuccess).toHaveBeenCalledTimes(0)
    expect(onError).toHaveBeenCalledTimes(1)

    expect(consoleErrorMock).toHaveBeenCalledTimes(1)
    expect(consoleErrorMock).toHaveBeenNthCalledWith(1, error)
  })

  it('should be able to persist into multiple clients', async () => {
    const key = createKey()
    const states: Array<UseQueryResult> = []

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createMockPersister()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    const onSuccess = vi.fn<() => void>()

    const queryFn1 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'queryFn1'),
    )
    const queryFn2 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'queryFn2'),
    )

    function App() {
      const [client, setClient] = React.useState(
        () =>
          new QueryClient({
            defaultOptions: {
              queries: {
                queryFn: queryFn1,
              },
            },
          }),
      )

      React.useEffect(() => {
        setClient(
          new QueryClient({
            defaultOptions: {
              queries: {
                queryFn: queryFn2,
              },
            },
          }),
        )
      }, [])

      return (
        <PersistQueryClientProvider
          client={client}
          persistOptions={{ persister }}
          onSuccess={onSuccess}
        >
          <Page />
        </PersistQueryClientProvider>
      )
    }

    function Page() {
      const state = useQuery({ queryKey: key })

      states.push(state)

      return (
        <div>
          <h1>{String(state.data)}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(<App />)

    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('queryFn2')).toBeInTheDocument()

    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(1)
    expect(onSuccess).toHaveBeenCalledTimes(1)

    expect(states).toHaveLength(4)

    expect(states[0]).toMatchObject({
      status: 'pending',
      fetchStatus: 'idle',
      data: undefined,
    })

    expect(states[1]).toMatchObject({
      status: 'pending',
      fetchStatus: 'idle',
      data: undefined,
    })

    expect(states[2]).toMatchObject({
      status: 'success',
      fetchStatus: 'fetching',
      data: 'hydrated',
    })

    expect(states[3]).toMatchObject({
      status: 'success',
      fetchStatus: 'idle',
      data: 'queryFn2',
    })
  })

  it('should only restore once in StrictMode', async () => {
    let restoreCount = 0
    const createPersister = (): Persister => {
      let storedState: PersistedClient | undefined

      return {
        persistClient(persistClient) {
          storedState = persistClient
        },
        async restoreClient() {
          restoreCount++
          return sleep(10).then(() => storedState)
        },
        removeClient() {
          storedState = undefined
        },
      }
    }

    const key = createKey()

    const queryClient = new QueryClient()
    void queryClient
      .query({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'hydrated'),
      })
      .catch(noop)
    await vi.advanceTimersByTimeAsync(10)

    const persister = createPersister()

    const onSuccess = vi.fn<() => void>()

    persistQueryClientSave({ queryClient, persister })
    await vi.advanceTimersByTimeAsync(0)

    queryClient.clear()

    function Page() {
      const state = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'fetched'),
      })

      return (
        <div>
          <h1>{state.data}</h1>
          <h2>fetchStatus: {state.fetchStatus}</h2>
        </div>
      )
    }

    const rendered = render(
      <React.StrictMode>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{ persister }}
          onSuccess={onSuccess}
        >
          <Page />
        </PersistQueryClientProvider>
      </React.StrictMode>,
    )

    expect(rendered.getByText('fetchStatus: idle')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('hydrated')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(restoreCount).toBe(1)
  })
})
