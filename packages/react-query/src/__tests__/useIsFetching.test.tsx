import { QueryObserver, notifyManager } from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { act, fireEvent, render } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryCache, QueryClient, useIsFetching, useQuery } from '..'
import { renderWithClient, setActTimeout } from './utils'
import type { Query } from '..'

describe('useIsFetching', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // See https://github.com/tannerlinsley/react-query/issues/105
  it('should update as queries start and stop fetching', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    function IsFetching() {
      const isFetching = useIsFetching()

      return <div>isFetching: {isFetching}</div>
    }

    function Query() {
      const [ready, setReady] = React.useState(false)

      useQuery({
        queryKey: key,
        queryFn: () => sleep(50).then(() => 'test'),
        enabled: ready,
      })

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

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /setReady/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(51)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should not update state while rendering', async () => {
    const queryClient = new QueryClient()

    const key1 = createKey()
    const key2 = createKey()

    const isFetchingArray: Array<number> = []

    function IsFetching() {
      const isFetching = useIsFetching()

      isFetchingArray.push(isFetching)

      return null
    }

    function FirstQuery() {
      useQuery({
        queryKey: key1,
        queryFn: () => sleep(100).then(() => 'data1'),
      })

      return null
    }

    function SecondQuery() {
      useQuery({
        queryKey: key2,
        queryFn: () => sleep(100).then(() => 'data2'),
      })

      return null
    }

    function Page() {
      const [renderSecond, setRenderSecond] = React.useState(false)

      React.useEffect(() => {
        setActTimeout(() => {
          setRenderSecond(true)
        }, 50)
      }, [])

      return (
        <>
          <IsFetching />
          <FirstQuery />
          {renderSecond && <SecondQuery />}
        </>
      )
    }

    renderWithClient(queryClient, <Page />)

    expect(isFetchingArray[0]).toBe(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(isFetchingArray[1]).toBe(1)
    await vi.advanceTimersByTimeAsync(50)
    expect(isFetchingArray[2]).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(isFetchingArray[3]).toBe(2)
    await vi.advanceTimersByTimeAsync(50)
    expect(isFetchingArray[4]).toBe(1)
    await vi.advanceTimersByTimeAsync(50)
    expect(isFetchingArray[5]).toBe(0)

    expect(isFetchingArray).toStrictEqual([0, 1, 1, 2, 1, 0])
  })

  it('should be able to filter', async () => {
    const queryClient = new QueryClient()
    const key1 = createKey()
    const key2 = createKey()

    const isFetchingArray: Array<number> = []

    function One() {
      useQuery({
        queryKey: key1,
        queryFn: () => sleep(10).then(() => 'test1'),
      })

      return null
    }

    function Two() {
      useQuery({
        queryKey: key2,
        queryFn: () => sleep(20).then(() => 'test2'),
      })

      return null
    }

    function Page() {
      const [started, setStarted] = React.useState(false)
      const isFetching = useIsFetching({ queryKey: key1 })

      isFetchingArray.push(isFetching)

      return (
        <div>
          <button onClick={() => setStarted(true)}>setStarted</button>
          <div>isFetching: {isFetching}</div>
          {started ? (
            <>
              <One />
              <Two />
            </>
          ) : null}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /setStarted/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()

    // at no point should we have isFetching: 2
    expect(isFetchingArray).toStrictEqual(expect.not.arrayContaining([2]))
  })

  it('should show the correct fetching state when mounted after a query', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    function Page() {
      useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'test'),
      })

      const isFetching = useIsFetching()

      return (
        <div>
          <div>isFetching: {isFetching}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
  })

  it('should use provided custom queryClient', async () => {
    const onSuccess =
      vi.fn<(data: unknown, query: Query<unknown, unknown, unknown>) => void>()

    const queryCache = new QueryCache({ onSuccess })
    const queryClient = new QueryClient({ queryCache })
    const key = createKey()

    function Page() {
      useQuery(
        {
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        },
        queryClient,
      )

      const isFetching = useIsFetching({}, queryClient)

      return (
        <div>
          <div>isFetching: {isFetching}</div>
        </div>
      )
    }

    const rendered = render(<Page />)

    expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('should ignore observer events when filters do not depend on observers', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    const notifySpy = vi.fn<() => void>()
    const originalBatchCalls = notifyManager.batchCalls
    const batchCallsSpy = vi
      .spyOn(notifyManager, 'batchCalls')
      .mockImplementation((callback) => {
        const batched = originalBatchCalls(callback)
        return (...args) => {
          notifySpy()
          return batched(...args)
        }
      })

    const subscribeSpy = vi.spyOn(queryClient.getQueryCache(), 'subscribe')

    function Page() {
      const [tick, setTick] = React.useState(0)
      const isFetching = useIsFetching({ queryKey: key })

      return (
        <div>
          <div>isFetching: {isFetching}</div>
          <button onClick={() => setTick((n) => n + 1)}>rerender {tick}</button>
        </div>
      )
    }

    try {
      const rendered = renderWithClient(queryClient, <Page />)

      expect(rendered.getByText('isFetching: 1')).toBeInTheDocument()

      fireEvent.click(rendered.getByRole('button', { name: /rerender/i }))
      expect(subscribeSpy).toHaveBeenCalledTimes(1)

      const isFetchingSpy = vi.spyOn(queryClient, 'isFetching')
      notifySpy.mockClear()

      const observer = new QueryObserver(queryClient, {
        queryKey: key,
        enabled: false,
      })
      const unsubscribe = observer.subscribe(() => {})
      observer.setOptions({ queryKey: key, enabled: false, staleTime: 1000 })
      observer.updateResult()
      unsubscribe()

      await vi.advanceTimersByTimeAsync(0)
      expect(notifySpy).toHaveBeenCalledTimes(0)
      expect(isFetchingSpy).toHaveBeenCalledTimes(0)

      await vi.advanceTimersByTimeAsync(101)
      await fetchPromise
      expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
    } finally {
      batchCallsSpy.mockRestore()
    }
  })

  it('should update on observer events when filtering by type', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    function Page() {
      const [filterType, setFilterType] = React.useState<'all' | 'active'>(
        'all',
      )
      const active = useIsFetching({ queryKey: key, type: 'active' })
      const inactive = useIsFetching({ queryKey: key, type: 'inactive' })
      const dynamic = useIsFetching({ queryKey: key, type: filterType })

      return (
        <div>
          <div>active: {active}</div>
          <div>inactive: {inactive}</div>
          <div>dynamic: {dynamic}</div>
          <button onClick={() => setFilterType('active')}>switch</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()
    expect(rendered.getByText('dynamic: 1')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /switch/i }))
    expect(rendered.getByText('dynamic: 0')).toBeInTheDocument()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })
    let unsubscribe: () => void = () => {}
    act(() => {
      unsubscribe = observer.subscribe(() => {})
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('active: 1')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 0')).toBeInTheDocument()
    expect(rendered.getByText('dynamic: 1')).toBeInTheDocument()

    act(() => {
      observer.setOptions({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
        enabled: false,
      })
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()

    act(() => {
      observer.setOptions({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'data'),
        enabled: true,
      })
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('active: 1')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 0')).toBeInTheDocument()

    act(() => {
      unsubscribe()
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('active: 0')).toBeInTheDocument()
    expect(rendered.getByText('inactive: 1')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for type filters with callback-based enabled', async () => {
    const queryClient = new QueryClient()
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
      const active = useIsFetching({ queryKey: key, type: 'active' })

      return <div>active: {active}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)
    expect(rendered.getByText('active: 0')).toBeInTheDocument()

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    let unsubscribeIdle: () => void = () => {}
    act(() => {
      unsubscribeIdle = idleObserver.subscribe(() => {})
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('active: 1')).toBeInTheDocument()

    act(() => {
      unsubscribeIdle()
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('active: 0')).toBeInTheDocument()

    unsubscribeFetching()
    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on observer events when filtering by stale', async () => {
    const queryClient = new QueryClient()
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
      const stale = useIsFetching({ queryKey: key, stale: true })
      const fresh = useIsFetching({ queryKey: key, stale: false })

      return (
        <div>
          <div>stale: {stale}</div>
          <div>fresh: {fresh}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('stale: 0')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 1')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(52)
    expect(rendered.getByText('stale: 1')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 0')).toBeInTheDocument()

    act(() => {
      observer.setOptions({
        queryKey: key,
        queryFn: () => sleep(100).then(() => 'updated'),
        staleTime: 200,
      })
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('stale: 0')).toBeInTheDocument()
    expect(rendered.getByText('fresh: 1')).toBeInTheDocument()

    unsubscribe()
    await vi.advanceTimersByTimeAsync(50)
    await refetchPromise
  })

  it('should update on observer events when filtering by predicate', async () => {
    const queryClient = new QueryClient()
    const key = createKey()

    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    function Page() {
      const observed = useIsFetching({
        queryKey: key,
        predicate: (query) => query.getObserversCount() > 0,
      })

      return <div>observed: {observed}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      enabled: false,
    })
    let unsubscribe: () => void = () => {}
    act(() => {
      unsubscribe = observer.subscribe(() => {})
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('observed: 1')).toBeInTheDocument()

    act(() => {
      unsubscribe()
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })

  it('should update on idle-query observer events for cross-query predicates', async () => {
    const queryClient = new QueryClient()
    const key = createKey()
    const idleKey = createKey()

    queryClient.setQueryData(idleKey, 'idle')
    const idleQuery = queryClient.getQueryCache().find({ queryKey: idleKey })!
    const fetchPromise = queryClient.query({
      queryKey: key,
      queryFn: () => sleep(100).then(() => 'data'),
    })

    function Page() {
      const observed = useIsFetching({
        queryKey: key,
        predicate: () => idleQuery.getObserversCount() > 0,
      })

      return <div>observed: {observed}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    const idleObserver = new QueryObserver(queryClient, {
      queryKey: idleKey,
      enabled: false,
    })
    let unsubscribeIdle: () => void = () => {}
    act(() => {
      unsubscribeIdle = idleObserver.subscribe(() => {})
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('observed: 1')).toBeInTheDocument()

    act(() => {
      unsubscribeIdle()
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('observed: 0')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(100)
    await fetchPromise
  })
})
