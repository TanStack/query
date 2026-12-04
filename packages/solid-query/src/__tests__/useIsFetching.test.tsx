import { fireEvent, render } from '@solidjs/testing-library'
import { QueryObserver } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { Show, createEffect, createRenderEffect, createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryCache, QueryClient, useIsFetching, useQuery } from '..'
import { renderWithClient, setActTimeout } from './utils'

describe('useIsFetching', () => {
  let queryCache: QueryCache
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryCache = new QueryCache()
    queryClient = new QueryClient({ queryCache })
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  // See https://github.com/tannerlinsley/react-query/issues/105
  it('should update as queries start and stop fetching', async () => {
    const key = createKey()

    function IsFetching() {
      const isFetching = useIsFetching()

      return <div>isFetching: {isFetching()}</div>
    }

    function Query() {
      const [ready, setReady] = createSignal(false)

      useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(50).then(() => 'test'),
        enabled: ready(),
      }))

      return <button onClick={() => setReady(true)}>setReady</button>
    }

    function Page() {
      return (
        <div>
          <IsFetching />
          <Query />
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /setReady/i }))
    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(50)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should not update state while rendering', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const isFetchingArray: Array<number> = []

    function IsFetching() {
      const isFetching = useIsFetching()

      createRenderEffect(() => {
        isFetchingArray.push(isFetching())
      })

      return null
    }

    function FirstQuery() {
      useQuery(() => ({
        queryKey: key1,
        queryFn: () => sleep(150).then(() => 'data'),
      }))

      return null
    }

    function SecondQuery() {
      useQuery(() => ({
        queryKey: key2,
        queryFn: () => sleep(200).then(() => 'data'),
      }))

      return null
    }

    function Page() {
      const [renderSecond, setRenderSecond] = createSignal(false)

      createEffect(() => {
        setActTimeout(() => {
          setRenderSecond(true)
        }, 100)
      })

      return (
        <>
          <IsFetching />
          <FirstQuery />
          <Show when={renderSecond()}>
            <SecondQuery />
          </Show>
        </>
      )
    }

    renderWithClient(queryClient, () => <Page />)

    // unlike react, Updating renderSecond wont cause a rerender for FirstQuery
    await vi.advanceTimersByTimeAsync(300)
    expect(isFetchingArray).toStrictEqual([0, 1, 2, 1, 0])
  })

  it('should be able to filter', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const isFetchingArray: Array<number> = []

    function One() {
      useQuery(() => ({
        queryKey: key1,
        queryFn: () => sleep(10).then(() => 'test'),
      }))

      return null
    }

    function Two() {
      useQuery(() => ({
        queryKey: key2,
        queryFn: () => sleep(20).then(() => 'test'),
      }))

      return null
    }

    function Page() {
      const [started, setStarted] = createSignal(false)
      const isFetching = useIsFetching(() => ({
        queryKey: key1,
      }))

      createRenderEffect(() => {
        isFetchingArray.push(isFetching())
      })

      return (
        <div>
          <button onClick={() => setStarted(true)}>setStarted</button>
          <div>isFetching: {isFetching()}</div>
          <Show when={started()}>
            <>
              <One />
              <Two />
            </>
          </Show>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /setStarted/i }))
    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(20)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    // at no point should we have isFetching: 2
    expect(isFetchingArray).toStrictEqual(expect.not.arrayContaining([2]))
  })

  it('should show the correct fetching state when mounted after a query', async () => {
    const key = createKey()

    function Page() {
      useQuery(() => ({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      }))

      const isFetching = useIsFetching()

      return (
        <div>
          <div>isFetching: {isFetching()}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should use provided custom queryClient', async () => {
    const customClient = new QueryClient()
    const key = createKey()

    function Page() {
      useQuery(
        () => ({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        }),
        () => customClient,
      )

      const isFetching = useIsFetching(undefined, () => customClient)

      return (
        <div>
          <div>isFetching: {isFetching()}</div>
        </div>
      )
    }

    const rendered = render(() => <Page />)

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should resubscribe when a custom queryClient changes', async () => {
    const queryClient1 = new QueryClient()
    const queryClient2 = new QueryClient()
    const key1 = createKey()
    const key2 = createKey()
    const [client, setClient] = createSignal(queryClient1)
    const queryCache1 = queryClient1.getQueryCache()
    const originalSubscribe1 = queryCache1.subscribe.bind(queryCache1)
    const unsubscribe1 = vi.fn<() => void>()

    vi.spyOn(queryCache1, 'subscribe').mockImplementation((listener) => {
      const cleanup = originalSubscribe1(listener)

      return () => {
        unsubscribe1()
        cleanup()
      }
    })

    function Page() {
      const isFetching = useIsFetching(undefined, client)

      return <div>isFetching: {isFetching()}</div>
    }

    const rendered = render(() => <Page />)

    const firstQuery = queryClient1.query({
      queryKey: key1,
      queryFn: () => sleep(20).then(() => 'test1'),
    })

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()

    setClient(queryClient2)
    expect(unsubscribe1).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    const secondQuery = queryClient2.query({
      queryKey: key2,
      queryFn: () => sleep(20).then(() => 'test2'),
    })

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(20)
    await Promise.all([firstQuery, secondQuery])
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should ignore observer events when filters do not depend on observers', async () => {
    const key = createKey()
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    function Page() {
      const isFetching = useIsFetching(() => ({ queryKey: key }))

      return <div>isFetching: {isFetching()}</div>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()

    const isFetchingSpy = vi.spyOn(queryClient, 'isFetching')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    observer.setOptions({ queryKey: key, enabled: false, staleTime: 1000 })
    observer.updateResult()
    unsubscribe()

    await vi.advanceTimersByTimeAsync(0)
    expect(isFetchingSpy).toHaveBeenCalledTimes(0)

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should update on observer events when filtering by type', async () => {
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const [filterType, setFilterType] = createSignal<'all' | 'active'>('all')

    function Page() {
      const active = useIsFetching(() => ({ queryKey: key, type: 'active' }))
      const inactive = useIsFetching(() => ({
        queryKey: key,
        type: 'inactive',
      }))
      const dynamic = useIsFetching(() => ({
        queryKey: key,
        type: filterType(),
      }))

      return (
        <div>
          <div>active: {active()}</div>
          <div>inactive: {inactive()}</div>
          <div>dynamic: {dynamic()}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()
    expect(rendered.getByText('dynamic: 1')).toBeInTheDocument()

    setFilterType('active')
    expect(rendered.getByText('dynamic: 0')).toBeInTheDocument()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })
    const unsubscribe = observer.subscribe(() => {})
    expect(rendered.getByText('active: 1')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 0')).toBeInTheDocument()
    expect(rendered.getByText('dynamic: 1')).toBeInTheDocument()

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: false,
    })
    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: true,
    })
    expect(rendered.getByText('active: 1')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 0')).toBeInTheDocument()

    unsubscribe()
    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for type filters with callback-based enabled', async () => {
    const key = createKey()
    const idleKey = createKey()

    queryClient.setQueryData(idleKey, 'idle')
    const idleQuery = queryClient.getQueryCache().find({ queryKey: idleKey })!
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const fetchingObserver = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
      enabled: () => idleQuery.getObserversCount() > 0,
    })
    const unsubscribeFetching = fetchingObserver.subscribe(() => {})

    function Page() {
      const active = useIsFetching(() => ({ queryKey: key, type: 'active' }))

      return <div>active: {active()}</div>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)
    expect(rendered.getByText('active: 0')).toBeInTheDocument()

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    const unsubscribeIdle = idleObserver.subscribe(() => {})
    expect(rendered.getByText('active: 1')).toBeInTheDocument()

    unsubscribeIdle()
    expect(rendered.getByText('active: 0')).toBeInTheDocument()

    unsubscribeFetching()
    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on observer events when filtering by stale', async () => {
    const key = createKey()

    queryClient.setQueryData(key, 'initial')
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'updated'),
      staleTime: 50,
    })
    const unsubscribe = observer.subscribe(() => {})
    const refetchPromise = queryClient.refetchQueries({ queryKey: key })

    function Page() {
      const stale = useIsFetching(() => ({ queryKey: key, stale: true }))
      const fresh = useIsFetching(() => ({ queryKey: key, stale: false }))

      return (
        <div>
          <div>stale: {stale()}</div>
          <div>fresh: {fresh()}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('stale: 0')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 1')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(52)
    expect(rendered.getByText('stale: 1')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 0')).toBeInTheDocument()

    observer.setOptions({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'updated'),
      staleTime: 200,
    })
    expect(rendered.getByText('stale: 0')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 1')).toBeInTheDocument()

    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    await refetchPromise
  })

  it('should update on observer events when filtering by predicate', async () => {
    const key = createKey()
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    function Page() {
      const observed = useIsFetching(() => ({
        queryKey: key,
        predicate: (query) => query.getObserversCount() > 0,
      }))

      return <div>observed: {observed()}</div>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    const unsubscribe = observer.subscribe(() => {})
    expect(rendered.getByText('observed: 1')).toBeInTheDocument()

    unsubscribe()
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for cross-query predicates', async () => {
    const key = createKey()
    const idleKey = createKey()

    queryClient.setQueryData(idleKey, 'idle')
    const idleQuery = queryClient.getQueryCache().find({ queryKey: idleKey })!
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    function Page() {
      const observed = useIsFetching(() => ({
        queryKey: key,
        predicate: () => idleQuery.getObserversCount() > 0,
      }))

      return <div>observed: {observed()}</div>
    }

    const rendered = renderWithClient(queryClient, () => <Page />)
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    const unsubscribeIdle = idleObserver.subscribe(() => {})
    expect(rendered.getByText('observed: 1')).toBeInTheDocument()

    unsubscribeIdle()
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })
})
