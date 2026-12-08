import { createKey, sleep } from '@tanstack/query-test-utils'
import { fireEvent, render } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryCache,
  QueryClient,
  getQueryCache,
  queryOptions,
  setQueryData,
  useIsFetching,
  useQuery,
} from '..'
import { renderWithClient, setActTimeout } from './utils'
import type { Query } from '..'

describe('useIsFetching', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should read the fetching count once for a burst of cache events', async () => {
    const queryClient = new QueryClient()
    const key = createKey()
    setQueryData(queryClient, key, -1)
    const readCache = vi.spyOn(getQueryCache(queryClient), 'getAll')

    function Indicator() {
      return <div>{useIsFetching()}</div>
    }

    renderWithClient(queryClient, <Indicator />)
    readCache.mockClear()

    for (let index = 0; index < 47; index++) {
      setQueryData(queryClient, key, index)
    }
    await vi.advanceTimersByTimeAsync(0)

    expect(readCache).toHaveBeenCalledTimes(1)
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

      useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(50).then(() => 'test'),
          enabled: ready,
        }),
      )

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
      useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => sleep(100).then(() => 'data1'),
        }),
      )

      return null
    }

    function SecondQuery() {
      useQuery(
        queryOptions({
          queryKey: key2,
          queryFn: () => sleep(100).then(() => 'data2'),
        }),
      )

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
      useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => sleep(10).then(() => 'test1'),
        }),
      )

      return null
    }

    function Two() {
      useQuery(
        queryOptions({
          queryKey: key2,
          queryFn: () => sleep(20).then(() => 'test2'),
        }),
      )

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
      useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        }),
      )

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
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        }),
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
})
