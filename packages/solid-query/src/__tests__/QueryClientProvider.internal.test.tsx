import { render } from '@solidjs/testing-library'
import { QueryCache } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { Show, batch, createMemo, createRoot, createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '..'
import { useQueryClientResolver } from '../QueryClientProvider'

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
      const query = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      }))

      return (
        <div>
          <h1>{query.data}</h1>
        </div>
      )
    }

    const rendered = render(() => (
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>
    ))

    await vi.advanceTimersByTimeAsync(10)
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
      const query = useQuery(() => ({
        queryKey: key1,
        queryFn: () => sleep(10).then(() => 'test1'),
      }))

      return (
        <div>
          <h1>{query.data}</h1>
        </div>
      )
    }
    function Page2() {
      const query = useQuery(() => ({
        queryKey: key2,
        queryFn: () => sleep(10).then(() => 'test2'),
      }))

      return (
        <div>
          <h1>{query.data}</h1>
        </div>
      )
    }

    const rendered = render(() => (
      <>
        <QueryClientProvider client={queryClient1}>
          <Page1 />
        </QueryClientProvider>
        <QueryClientProvider client={queryClient2}>
          <Page2 />
        </QueryClientProvider>
      </>
    ))

    await vi.advanceTimersByTimeAsync(10)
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
      const query = useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      }))

      return (
        <div>
          <h1>{query.data}</h1>
        </div>
      )
    }

    const rendered = render(() => (
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>
    ))

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('test')).toBeInTheDocument()

    expect(queryCache.find({ queryKey: key })?.options.gcTime).toBe(Infinity)
  })

  it('should unmount the mounted client when removed after the client prop can no longer be read', () => {
    const queryClient = new QueryClient()
    const mountSpy = vi.spyOn(queryClient, 'mount')
    const unmountSpy = vi.spyOn(queryClient, 'unmount')
    const [session, setSession] = createSignal<{
      client: QueryClient
    } | null>({ client: queryClient })

    render(() => (
      <Show when={session()}>
        <QueryClientProvider client={session()!.client}>
          <div>child</div>
        </QueryClientProvider>
      </Show>
    ))

    expect(mountSpy).toHaveBeenCalledTimes(1)
    expect(unmountSpy).not.toHaveBeenCalled()

    expect(() => setSession(null)).not.toThrow()
    expect(unmountSpy).toHaveBeenCalledTimes(1)
  })

  it('should unmount the mounted client when the client prop changes and the provider is removed in the same batch', () => {
    const queryClient1 = new QueryClient()
    const queryClient2 = new QueryClient()
    const unmountSpy1 = vi.spyOn(queryClient1, 'unmount')
    const mountSpy2 = vi.spyOn(queryClient2, 'mount')
    const unmountSpy2 = vi.spyOn(queryClient2, 'unmount')
    const [client, setClient] = createSignal(queryClient1)
    const [show, setShow] = createSignal(true)

    render(() => (
      <Show when={show()}>
        <QueryClientProvider client={client()}>
          <div>child</div>
        </QueryClientProvider>
      </Show>
    ))

    batch(() => {
      setClient(queryClient2)
      setShow(false)
    })

    expect(unmountSpy1).toHaveBeenCalledTimes(1)
    expect(mountSpy2).not.toHaveBeenCalled()
    expect(unmountSpy2).not.toHaveBeenCalled()
  })

  describe('useQueryClient', () => {
    it('should throw an error if no query client has been set', () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      function Page() {
        useQueryClient()
        return null
      }

      expect(() => render(() => <Page />)).toThrow(
        'No QueryClient set, use QueryClientProvider to set one',
      )
    })
  })

  it('should not throw an error if user provides custom query client', () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)

    function Page() {
      const client = new QueryClient()
      useQueryClient(client)
      return null
    }

    render(() => <Page />)

    expect(consoleErrorMock).not.toHaveBeenCalled()
  })

  it('should create a query client resolver that is safe to call in reactive callbacks', () => {
    const queryClient = new QueryClient()
    let resolveClient!: () => QueryClient

    function Page() {
      resolveClient = useQueryClientResolver()
      return null
    }

    render(() => (
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>
    ))

    createRoot((dispose) => {
      const client = createMemo(() => resolveClient())

      expect(client()).toBe(queryClient)
      dispose()
    })
  })

  it('should defer missing provider errors until a resolver is called', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    let resolveClient!: () => QueryClient

    function Page() {
      resolveClient = useQueryClientResolver()
      return null
    }

    expect(() => render(() => <Page />)).not.toThrow()

    expect(() =>
      createRoot((dispose) => {
        const client = createMemo(() => resolveClient())
        client()
        dispose()
      }),
    ).toThrow('No QueryClient set, use QueryClientProvider to set one')
  })
})
