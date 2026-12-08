import {
  cancelQueries,
  clearQueryClient,
  countFetchingQueries,
  query as fetchQueryData,
  findCachedQuery,
  getQueryCache,
  getQueryData,
  getQueryState,
  invalidateQueries,
  isFetched,
  isFetching as isFetchingOption,
  isLoadingError,
  isPaused,
  isPending as isPendingOption,
  isRefetching,
  isSuccess,
  placeholderData,
  refetchInterval,
  refetchQueries,
  removeQueries,
  resetQueries,
  select as selectData,
  setQueryData,
} from '@tanstack/query-core'
import {
  createKey,
  mockVisibilityState,
  sleep,
} from '@tanstack/query-test-utils'
import { act, fireEvent, render, renderHook } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  IsRestoringProvider,
  QueryCache,
  QueryClient,
  defaultQueryFn,
  dehydrate,
  focusManager,
  hydrate,
  keepPreviousData,
  noop,
  queryOptions,
  setQueryDefaults,
  skipToken,
  throwOnError,
  useQuery,
} from '..'
import { resultForComparison } from './helpers/result'
import {
  Blink,
  mockOnlineManagerIsOnline,
  renderWithClient,
  setActTimeout,
} from './utils'
import type { Mock } from 'vitest'
import type {
  DefinedUseQueryResult,
  Query,
  QueryFunction,
  UseQueryResult,
} from '..'

describe('useQuery', () => {
  let queryCache: QueryCache
  let queryClient: QueryClient

  beforeEach(() => {
    queryCache = new QueryCache()
    queryClient = new QueryClient({
      queryCache,
    })
    vi.useFakeTimers()
  })

  afterEach(() => {
    clearQueryClient(queryClient)
    vi.useRealTimers()
  })

  it('should read updated cache data on an unrelated render when unsubscribed', () => {
    const key = createKey()
    setQueryData(queryClient, key, { value: 1 })
    const queryFn = vi.fn<() => Promise<{ value: number }>>(() =>
      Promise.resolve({ value: 3 }),
    )

    function Page({ label }: { label: string }) {
      const { data } = useQuery(
        queryOptions({ queryKey: key, queryFn, subscribed: false }),
      )
      return (
        <div>
          {label}: {data?.value}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page label="first" />)
    rendered.getByText('first: 1')
    act(() => setQueryData(queryClient, key, { value: 2 }))
    rendered.getByText('first: 1')

    rendered.rerender(<Page label="second" />)
    rendered.getByText('second: 2')
    expect(queryFn).not.toHaveBeenCalled()
  })

  it('should preserve selected data from the first render of a cached key through commit', () => {
    const key = createKey()
    setQueryData(queryClient, [key, 1], { value: 1 })
    setQueryData(queryClient, [key, 2], { value: 2 })
    const select = (data: { value: number }) => ({ selected: data.value })
    const results: Array<{ selected: number } | undefined> = []

    function Page({ id }: { id: number }) {
      const { data } = useQuery(
        queryOptions({
          queryKey: [key, id],
          queryFn: () => Promise.resolve({ value: id }),
          staleTime: Infinity,
          select: selectData(select),
        }),
      )
      results.push(data)
      return <div>{data?.selected}</div>
    }

    const rendered = renderWithClient(queryClient, <Page id={1} />)
    results.length = 0
    rendered.rerender(<Page id={2} />)
    expect(results[0]).toStrictEqual({ selected: 2 })
    const firstResult = results[0]
    rendered.rerender(<Page id={2} />)
    expect(results.every((result) => result === firstResult)).toBe(true)
  })

  it('should run a data effect once when changing a memoized todo filter', async () => {
    const key = createKey()
    const todos = [
      { id: 1, title: 'Buy milk', completed: false },
      { id: 2, title: 'Walk the dog', completed: true },
    ]
    setQueryData(queryClient, key, todos)
    const onDataChange =
      vi.fn<
        (
          data:
            | Array<{ id: number; title: string; completed: boolean }>
            | undefined,
        ) => void
      >()

    function Page() {
      const [completed, setCompleted] = React.useState(false)
      const { data } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => Promise.resolve(todos),
          staleTime: Infinity,
          select: selectData(
            React.useCallback(
              (items: typeof todos) =>
                items.filter((todo) => todo.completed === completed),
              [completed],
            ),
          ),
        }),
      )

      React.useEffect(() => {
        onDataChange(data)
      }, [data])

      return (
        <>
          <button onClick={() => setCompleted(true)}>Show completed</button>
          <div>{data?.map((todo) => todo.title).join(', ')}</div>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)
    rendered.getByText('Buy milk')
    expect(onDataChange).toHaveBeenCalledExactlyOnceWith([todos[0]])
    onDataChange.mockClear()

    fireEvent.click(rendered.getByRole('button', { name: 'Show completed' }))
    await vi.advanceTimersByTimeAsync(1)

    rendered.getByText('Walk the dog')
    expect(onDataChange).toHaveBeenCalledExactlyOnceWith([todos[1]])
  })

  it.each([false, true])(
    'should stay idle after a cancelled retry delay (StrictMode: %s)',
    async (strict) => {
      const key = createKey()
      const view = renderHook(
        () =>
          useQuery(
            queryOptions({
              queryKey: key,
              queryFn: () => Promise.reject(new Error('synthetic failure')),
              retry: 1,
              retryDelay: 100,
            }),
            queryClient,
          ),
        { wrapper: strict ? React.StrictMode : undefined },
      )
      try {
        await act(() => vi.advanceTimersByTimeAsync(0))
        await act(() => cancelQueries(queryClient, { queryKey: key }))
        await act(() => vi.advanceTimersByTimeAsync(1))
        expect(view.result.current.fetchStatus).toBe('idle')
        focusManager.setFocused(false)
        await act(() => vi.advanceTimersByTimeAsync(100))
        expect(view.result.current.fetchStatus).toBe('idle')
      } finally {
        view.unmount()
        focusManager.setFocused(undefined)
      }
    },
  )

  // See https://github.com/tannerlinsley/react-query/issues/105
  it('should allow to set default data value', async () => {
    const key = createKey()

    function Page() {
      const { data = 'default' } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        }),
      )

      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('default')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('test')).toBeInTheDocument()
  })

  it('should return the correct states for a successful query', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions<string, Error>({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        }),
      )

      states.push(state)

      if (isPendingOption(state)) {
        return <span>pending</span>
      }

      if (isLoadingError(state)) {
        return <span>{state.error.message}</span>
      }

      return <span>{state.data}</span>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('test')

    expect(states).toHaveLength(2)

    expect(resultForComparison(states[0])).toStrictEqual({
      data: undefined,
      dataUpdatedAt: 0,
      error: null,
      errorUpdatedAt: 0,
      failureCount: 0,
      failureReason: null,
      errorUpdateCount: 0,
      isError: false,
      isFetched: false,
      isFetchedAfterMount: false,
      isFetching: true,
      isPaused: false,
      isPending: true,
      isLoading: true,
      isLoadingError: false,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: true,
      isSuccess: false,
      isEnabled: true,
      refetch: expect.any(Function),
      status: 'pending',
      fetchStatus: 'fetching',
    })

    expect(resultForComparison(states[1])).toStrictEqual({
      data: 'test',
      dataUpdatedAt: expect.any(Number),
      error: null,
      errorUpdatedAt: 0,
      failureCount: 0,
      failureReason: null,
      errorUpdateCount: 0,
      isError: false,
      isFetched: true,
      isFetchedAfterMount: true,
      isFetching: false,
      isPaused: false,
      isPending: false,
      isLoading: false,
      isLoadingError: false,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: true,
      isSuccess: true,
      isEnabled: true,
      refetch: expect.any(Function),
      status: 'success',
      fetchStatus: 'idle',
    })
  })

  it('should return the correct states for an unsuccessful query', async () => {
    const key = createKey()

    const states: Array<UseQueryResult> = []
    let index = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => Promise.reject(new Error(`rejected #${++index}`)),

          retry: 1,
          retryDelay: 1,
        }),
      )

      states.push(state)

      return (
        <div>
          <h1>Status: {state.status}</h1>
          <div>Failure Count: {state.failureCount}</div>
          <div>Failure Reason: {state.failureReason?.message}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(2)
    rendered.getByText('Status: error')

    expect(resultForComparison(states[0])).toStrictEqual({
      data: undefined,
      dataUpdatedAt: 0,
      error: null,
      errorUpdatedAt: 0,
      failureCount: 0,
      failureReason: null,
      errorUpdateCount: 0,
      isError: false,
      isFetched: false,
      isFetchedAfterMount: false,
      isFetching: true,
      isPaused: false,
      isPending: true,
      isLoading: true,
      isLoadingError: false,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: true,
      isSuccess: false,
      isEnabled: true,
      refetch: expect.any(Function),
      status: 'pending',
      fetchStatus: 'fetching',
    })

    expect(resultForComparison(states[1])).toStrictEqual({
      data: undefined,
      dataUpdatedAt: 0,
      error: null,
      errorUpdatedAt: 0,
      failureCount: 1,
      failureReason: new Error('rejected #1'),
      errorUpdateCount: 0,
      isError: false,
      isFetched: false,
      isFetchedAfterMount: false,
      isFetching: true,
      isPaused: false,
      isPending: true,
      isLoading: true,
      isLoadingError: false,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: true,
      isSuccess: false,
      isEnabled: true,
      refetch: expect.any(Function),
      status: 'pending',
      fetchStatus: 'fetching',
    })

    expect(resultForComparison(states[2])).toStrictEqual({
      data: undefined,
      dataUpdatedAt: 0,
      error: new Error('rejected #2'),
      errorUpdatedAt: expect.any(Number),
      failureCount: 2,
      failureReason: new Error('rejected #2'),
      errorUpdateCount: 1,
      isError: true,
      isFetched: true,
      isFetchedAfterMount: true,
      isFetching: false,
      isPaused: false,
      isPending: false,
      isLoading: false,
      isLoadingError: true,
      isPlaceholderData: false,
      isRefetchError: false,
      isRefetching: false,
      isStale: true,
      isSuccess: false,
      isEnabled: true,
      refetch: expect.any(Function),
      status: 'error',
      fetchStatus: 'idle',
    })
  })

  it('should set isFetchedAfterMount to true after a query has been fetched', async () => {
    const key = createKey()

    await fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: () => 'prefetched',
    }).catch(noop)

    function Page() {
      const result = useQuery(
        queryOptions({ queryKey: key, queryFn: () => 'new data' }),
      )

      return (
        <>
          <div>data: {result.data}</div>
          <div>isFetched: {isFetched(result) ? 'true' : 'false'}</div>
          <div>
            isFetchedAfterMount: {result.isFetchedAfterMount ? 'true' : 'false'}
          </div>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('data: prefetched')).toBeInTheDocument()
    expect(rendered.getByText('isFetched: true')).toBeInTheDocument()
    expect(rendered.getByText('isFetchedAfterMount: false')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: new data')).toBeInTheDocument()
    expect(rendered.getByText('isFetched: true')).toBeInTheDocument()
    expect(rendered.getByText('isFetchedAfterMount: true')).toBeInTheDocument()
  })

  it('should not cancel an ongoing fetch when refetch is called with cancelRefetch=false if we have data already', async () => {
    const key = createKey()
    let fetchCount = 0

    function Page() {
      const { refetch } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            fetchCount++
            await sleep(10)
            return 'data'
          },
          enabled: false,
          initialData: 'initialData',
        }),
      )

      React.useEffect(() => {
        setActTimeout(() => {
          refetch()
        }, 5)
        setActTimeout(() => {
          refetch({ cancelRefetch: false })
        }, 5)
      }, [refetch])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(15)
    // first refetch only, second refetch is ignored
    expect(fetchCount).toBe(1)
  })

  it('should cancel an ongoing fetch when refetch is called (cancelRefetch=true) if we have data already', async () => {
    const key = createKey()
    let fetchCount = 0

    function Page() {
      const { refetch } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            fetchCount++
            await sleep(10)
            return 'data'
          },
          enabled: false,
          initialData: 'initialData',
        }),
      )

      React.useEffect(() => {
        setActTimeout(() => {
          refetch()
        }, 5)
        setActTimeout(() => {
          refetch()
        }, 5)
      }, [refetch])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(15)
    // first refetch (gets cancelled) and second refetch
    expect(fetchCount).toBe(2)
  })

  it('should not cancel an ongoing fetch when refetch is called (cancelRefetch=true) if we do not have data yet', async () => {
    const key = createKey()
    let fetchCount = 0

    function Page() {
      const { refetch } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            fetchCount++
            await sleep(10)
            return 'data'
          },
          enabled: false,
        }),
      )

      React.useEffect(() => {
        setActTimeout(() => {
          refetch()
        }, 5)
        setActTimeout(() => {
          refetch()
        }, 5)
      }, [refetch])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(15)
    // first refetch will not get cancelled, second one gets skipped
    expect(fetchCount).toBe(1)
  })

  it('should use the default query function for the query key', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    setQueryDefaults(queryClient, key, { queryFn: () => 'data' })

    function Page() {
      const state = useQuery(
        queryOptions<string>({ queryKey: key, queryFn: defaultQueryFn }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: undefined })
    expect(states[1]).toMatchObject({ data: 'data' })
  })

  it('should pick up a query when re-mounting with gcTime 0', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const [toggle, setToggle] = React.useState(false)

      return (
        <div>
          <button onClick={() => setToggle(true)}>toggle</button>
          {toggle ? (
            <Component key="2" value="2" />
          ) : (
            <Component key="1" value="1" />
          )}
        </div>
      )
    }

    function Component({ value }: { value: string }) {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'data: ' + value),

          gcTime: 0,
          notifyOnChangeProps: 'all',
        }),
      )
      states.push(state)
      return (
        <div>
          <div>{state.data}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: /toggle/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 2')

    expect(states).toHaveLength(4)
    // First load
    expect(resultForComparison(states[0])).toMatchObject({
      isPending: true,
      isSuccess: false,
      isFetching: true,
    })
    // First success
    expect(resultForComparison(states[1])).toMatchObject({
      isPending: false,
      isSuccess: true,
      isFetching: false,
    })
    // Switch, goes to fetching
    expect(resultForComparison(states[2])).toMatchObject({
      isPending: false,
      isSuccess: true,
      isFetching: true,
    })
    // Second success
    expect(resultForComparison(states[3])).toMatchObject({
      isPending: false,
      isSuccess: true,
      isFetching: false,
    })
  })

  it('should not get into an infinite loop when removing a query with gcTime 0 and rerendering', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const [_state, setState] = React.useState({})

      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(5).then(() => 'data'),

          gcTime: 0,
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      return (
        <>
          <div>{state.data}</div>

          <button
            onClick={() => {
              removeQueries(queryClient, { queryKey: key })
              setState({})
            }}
          >
            remove
          </button>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('data')

    fireEvent.click(rendered.getByRole('button', { name: 'remove' }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('data')

    expect(states).toHaveLength(4)
    // First load
    expect(resultForComparison(states[0])).toMatchObject({
      isPending: true,
      isSuccess: false,
      data: undefined,
    })
    // First success
    expect(resultForComparison(states[1])).toMatchObject({
      isPending: false,
      isSuccess: true,
      data: 'data',
    })
    // Remove
    expect(resultForComparison(states[2])).toMatchObject({
      isPending: true,
      isSuccess: false,
      data: undefined,
    })
    // Second success
    expect(resultForComparison(states[3])).toMatchObject({
      isPending: false,
      isSuccess: true,
      data: 'data',
    })
  })

  it('should fetch when refetchOnMount is false and nothing has been fetched yet', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'test',
          refetchOnMount: false,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: undefined })
    expect(states[1]).toMatchObject({ data: 'test' })
  })

  it('should not fetch when refetchOnMount is false and data has been fetched already', () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    setQueryData(queryClient, key, 'prefetched')

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'test',
          refetchOnMount: false,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    expect(states).toHaveLength(1)
    expect(states[0]).toMatchObject({ data: 'prefetched' })
  })

  it('should be able to select a part of the data with select', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => ({ name: 'test' }),
          select: selectData((data) => data.name),
        }),
      )
      states.push(state)

      return <div>{state.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('test')

    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: undefined })
    expect(states[1]).toMatchObject({ data: 'test' })
  })

  it('should be able to select a part of the data with select in object syntax', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => ({ name: 'test' }),
          select: selectData((data) => data.name),
        }),
      )
      states.push(state)

      return <div>{state.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('test')

    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: undefined })
    expect(states[1]).toMatchObject({ data: 'test' })
  })

  it('should throw an error when a selector throws', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []
    const error = new Error('Select Error')

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => ({ name: 'test' }),
          select: selectData(() => {
            throw error
          }),
        }),
      )
      states.push(state)

      return <div>{state.status}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('error')

    expect(states).toHaveLength(2)

    expect(states[0]).toMatchObject({ status: 'pending', data: undefined })
    expect(states[1]).toMatchObject({ status: 'error', error })
  })

  it('should not re-run a stable select when it re-renders if selector throws an error', async () => {
    const key = createKey()
    const error = new Error('Select Error')
    let runs = 0

    function Page() {
      const [, rerender] = React.useReducer(() => ({}), {})
      const state = useQuery(
        queryOptions<string, Error>({
          queryKey: key,
          queryFn: () => (runs === 0 ? 'test' : 'test2'),

          select: selectData(
            React.useCallback(() => {
              runs++
              throw error
            }, []),
          ),
        }),
      )
      return (
        <div>
          <div>error: {state.error?.message}</div>
          <button onClick={rerender}>rerender</button>
          <button onClick={() => state.refetch()}>refetch</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('error: Select Error')
    expect(runs).toBe(1)

    fireEvent.click(rendered.getByRole('button', { name: 'rerender' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(runs).toBe(1)

    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(runs).toBe(2)
  })

  it('should track properties and only re-render when a tracked property changes', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return 'test' + count
            }),
        }),
      )

      states.push(state)

      return (
        <div>
          <h1>{state.data ?? null}</h1>
          <button onClick={() => state.refetch()}>refetch</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('test1')

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('test2')

    expect(states).toHaveLength(3)
    expect(states[0]).toMatchObject({ data: undefined })
    expect(states[1]).toMatchObject({ data: 'test1' })
    expect(states[2]).toMatchObject({ data: 'test2' })
  })

  it('should always re-render if we are tracking props but not using any', async () => {
    const key = createKey()
    let renderCount = 0
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({ queryKey: key, queryFn: () => 'test' }),
      )

      states.push(state)

      React.useEffect(() => {
        renderCount++
      }, [state])

      return (
        <div>
          <h1>hello</h1>
        </div>
      )
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(renderCount).toBe(2)
    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: undefined })
    expect(states[1]).toMatchObject({ data: 'test' })
  })

  it('should be able to remove a query', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const [_state, setState] = React.useState({})
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => ++count,
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      return (
        <div>
          <button onClick={() => removeQueries(queryClient, { queryKey: key })}>
            remove
          </button>
          <button onClick={() => setState({})}>rerender</button>
          data: {state.data ?? 'null'}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: /remove/i }))
    await vi.advanceTimersByTimeAsync(0)
    fireEvent.click(rendered.getByRole('button', { name: /rerender/i }))
    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data: 2')

    expect(states).toHaveLength(4)
    // Initial
    expect(states[0]).toMatchObject({ status: 'pending', data: undefined })
    // Fetched
    expect(states[1]).toMatchObject({ status: 'success', data: 1 })
    // Remove + Hook state update, batched
    expect(states[2]).toMatchObject({ status: 'pending', data: undefined })
    // Fetched
    expect(states[3]).toMatchObject({ status: 'success', data: 2 })
  })

  it('should create a new query when refetching a removed query', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => ++count),
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      const { refetch } = state

      return (
        <div>
          <button onClick={() => removeQueries(queryClient, { queryKey: key })}>
            remove
          </button>
          <button onClick={() => refetch()}>refetch</button>
          data: {state.data ?? 'null'}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: /remove/i }))
    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 2')

    expect(states).toHaveLength(4)
    // Initial
    expect(states[0]).toMatchObject({ data: undefined, dataUpdatedAt: 0 })
    // Fetched
    expect(states[1]).toMatchObject({ data: 1 })
    // Switch
    expect(states[2]).toMatchObject({ data: undefined, dataUpdatedAt: 0 })
    // Fetched
    expect(states[3]).toMatchObject({ data: 2 })
  })

  it('should share equal data structures between query results', async () => {
    const key = createKey()

    const result1 = [
      { id: '1', done: false },
      { id: '2', done: false },
    ]

    const result2 = [
      { id: '1', done: false },
      { id: '2', done: true },
    ]

    const states: Array<UseQueryResult<typeof result1>> = []

    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count === 1 ? result1 : result2
            }),
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      const { refetch } = state

      return (
        <div>
          <button onClick={() => refetch()}>refetch</button>
          data: {String(state.data?.[1]?.done)}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: false')

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: true')

    expect(states).toHaveLength(4)

    const todos = states[2]?.data
    const todo1 = todos?.[0]
    const todo2 = todos?.[1]

    const newTodos = states[3]?.data
    const newTodo1 = newTodos?.[0]
    const newTodo2 = newTodos?.[1]

    expect(todos).toStrictEqual(result1)
    expect(newTodos).toStrictEqual(result2)
    expect(newTodos).not.toBe(todos)
    expect(newTodo1).toBe(todo1)
    expect(newTodo2).not.toBe(todo2)

    return null
  })

  it('should use query function from hook when the existing query does not have a query function', async () => {
    const key = createKey()

    setQueryData(queryClient, key, 'set')

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'fetched'),

          initialData: 'initial',
          staleTime: Infinity,
        }),
      )

      return (
        <div>
          <div>isFetching: {isFetchingOption(result)}</div>
          <button
            onClick={() => refetchQueries(queryClient, { queryKey: key })}
          >
            refetch
          </button>
          data: {result.data}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: set')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: fetched')).toBeInTheDocument()
  })

  it('should update query stale state and refetch when invalidated with invalidateQueries', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count
            }),
          staleTime: Infinity,
        }),
      )

      return (
        <div>
          <button
            onClick={() => invalidateQueries(queryClient, { queryKey: key })}
          >
            invalidate
          </button>
          data: {state.data}, isStale: {String(state.isStale)}, isFetching:{' '}
          {String(isFetchingOption(state))}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText('data: 1, isStale: false, isFetching: false'),
    ).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('data: 1, isStale: true, isFetching: true'),
    ).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText('data: 2, isStale: false, isFetching: false'),
    ).toBeInTheDocument()
  })

  it('should not update disabled query when refetching with refetchQueries', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count
            }),
          enabled: false,
        }),
      )

      states.push(state)

      React.useEffect(() => {
        setActTimeout(() => {
          refetchQueries(queryClient, { queryKey: key })
        }, 20)
      }, [])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(31)
    expect(states).toHaveLength(1)
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: false,
      isSuccess: false,
      isStale: false,
    })
  })

  it('should not refetch disabled query when invalidated with invalidateQueries', () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count
            }),
          enabled: false,
        }),
      )

      states.push(state)

      React.useEffect(() => {
        setActTimeout(() => {
          invalidateQueries(queryClient, { queryKey: key })
        }, 10)
      }, [])

      return null
    }

    renderWithClient(queryClient, <Page />)

    expect(states).toHaveLength(1)
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: false,
      isSuccess: false,
      isStale: false,
    })
  })

  it('should not fetch when switching to a disabled query', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(5).then(() => count),
          enabled: count === 0,
        }),
      )

      states.push(state)

      return (
        <div>
          <button onClick={() => setCount(1)}>increment</button>
          <div>data: {state.data ?? 'undefined'}</div>
          <div>count: {count}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: /increment/i }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('count: 1')
    rendered.getByText('data: undefined')

    expect(states).toHaveLength(3)

    // Fetch query
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
      isSuccess: false,
    })
    // Fetched query
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
    })
    // Switch to disabled query
    expect(resultForComparison(states[2])).toMatchObject({
      data: undefined,
      isFetching: false,
      isSuccess: false,
    })
  })

  it('should keep the previous data when placeholderData is set', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => count),
          placeholderData: placeholderData(keepPreviousData),
        }),
      )

      states.push(state)

      return (
        <div>
          <div>data: {state.data}</div>
          <button onClick={() => setCount(1)}>setCount</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    // Initial
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
      isSuccess: false,
      isPlaceholderData: false,
    })
    // Fetched
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state
    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // New data
    expect(resultForComparison(states[3])).toMatchObject({
      data: 1,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  it('should keep the previous data when placeholderData is set and select fn transform is used', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => ({ count })),
          select: selectData((data) => {
            return data.count
          }),
          placeholderData: placeholderData(keepPreviousData),
        }),
      )

      states.push(state)

      return (
        <div>
          <div>data: {state.data}</div>
          <button onClick={() => setCount(1)}>setCount</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    // Initial
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
      isSuccess: false,
      isPlaceholderData: false,
    })
    // Fetched
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state
    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // New data
    expect(resultForComparison(states[3])).toMatchObject({
      data: 1,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  it('should keep the previous queryKey (from prevQuery) between multiple pending queries when placeholderData is set and select fn transform is used', async () => {
    const keys: Array<ReadonlyArray<unknown> | null> = []
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => ({ count })),
          select: selectData((data) => {
            return data.count
          }),
          placeholderData: [
            placeholderData,
            (prevData, prevQuery) => {
              if (prevQuery) {
                keys.push(prevQuery.queryKey)
              }
              return prevData
            },
          ],
        }),
      )

      states.push(state)

      return (
        <div>
          <div>data: {state.data}</div>
          <button onClick={() => setCount((prev) => prev + 1)}>setCount</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 3')

    const allPreviousKeysAreTheFirstQueryKey = keys.every(
      (k) => JSON.stringify(k) === JSON.stringify([key, 0]),
    )

    expect(allPreviousKeysAreTheFirstQueryKey).toBe(true)
  })

  it('should show placeholderData between multiple pending queries when select fn transform is used', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => ({ count })),
          select: selectData((data) => {
            return data.count
          }),
          placeholderData: placeholderData(keepPreviousData),
        }),
      )

      states.push(state)

      return (
        <div>
          <div>data: {state.data}</div>
          <button onClick={() => setCount((prev) => prev + 1)}>setCount</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 3')
    // Initial
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
      isSuccess: false,
      isPlaceholderData: false,
    })
    // Fetched
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state -> count = 1
    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // Set state -> count = 2
    expect(resultForComparison(states[3])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // Set state -> count = 3
    expect(resultForComparison(states[4])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // New data
    expect(resultForComparison(states[5])).toMatchObject({
      data: 3,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  it('should transition to error state when placeholderData is set', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page({ count }: { count: number }) {
      const state = useQuery(
        queryOptions<number, Error>({
          queryKey: [key, count],
          queryFn: () =>
            sleep(10).then(() => {
              if (count === 2) {
                throw new Error('Error test')
              }
              return Promise.resolve(count)
            }),
          retry: false,
          placeholderData: placeholderData(keepPreviousData),
        }),
      )

      states.push(state)

      return (
        <div>
          <h1>data: {state.data}</h1>
          <h2>error: {state.error?.message}</h2>
          <p>placeholder data: {state.isPlaceholderData}</p>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page count={0} />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    rendered.rerender(<Page count={1} />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    rendered.rerender(<Page count={2} />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('error: Error test')

    expect(states).toHaveLength(6)
    // Initial
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
      status: 'pending',
      error: null,
      isPlaceholderData: false,
    })
    // Fetched
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      status: 'success',
      error: null,
      isPlaceholderData: false,
    })
    // rerender Page 1
    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: true,
      status: 'success',
      error: null,
      isPlaceholderData: true,
    })
    // New data
    expect(resultForComparison(states[3])).toMatchObject({
      data: 1,
      isFetching: false,
      status: 'success',
      error: null,
      isPlaceholderData: false,
    })
    // rerender Page 2
    expect(resultForComparison(states[4])).toMatchObject({
      data: 1,
      isFetching: true,
      status: 'success',
      error: null,
      isPlaceholderData: true,
    })
    // Error
    expect(resultForComparison(states[5])).toMatchObject({
      data: undefined,
      isFetching: false,
      status: 'error',
      isPlaceholderData: false,
    })
    expect(states[5]!.error).toHaveProperty('message', 'Error test')
  })

  it('should not show initial data from next query if placeholderData is set', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => count),
          initialData: 99,
          placeholderData: placeholderData(keepPreviousData),
        }),
      )

      states.push(state)

      return (
        <div>
          <h1>
            data: {state.data}, count: {count}, isFetching:{' '}
            {String(isFetchingOption(state))}
          </h1>
          <button onClick={() => setCount(1)}>inc</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0, count: 0, isFetching: false')

    fireEvent.click(rendered.getByRole('button', { name: 'inc' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1, count: 1, isFetching: false')

    expect(states).toHaveLength(4)

    // Initial
    expect(resultForComparison(states[0])).toMatchObject({
      data: 99,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Fetched
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state
    expect(resultForComparison(states[2])).toMatchObject({
      data: 99,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // New data
    expect(resultForComparison(states[3])).toMatchObject({
      data: 1,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  it('should keep the previous data on disabled query when placeholderData is set', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => count),
          enabled: false,
          placeholderData: placeholderData(keepPreviousData),
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      return (
        <div>
          <button onClick={() => state.refetch()}>refetch</button>
          <button onClick={() => setCount(1)}>setCount</button>
          <div>data: {state.data ?? 'undefined'}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('data: undefined')

    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    expect(states).toHaveLength(6)

    // Disabled query
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: false,
      isSuccess: false,
      isPlaceholderData: false,
    })
    // Fetching query
    expect(resultForComparison(states[1])).toMatchObject({
      data: undefined,
      isFetching: true,
      isSuccess: false,
      isPlaceholderData: false,
    })
    // Fetched query
    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state
    expect(resultForComparison(states[3])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // Fetching new query
    expect(resultForComparison(states[4])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // Fetched new query
    expect(resultForComparison(states[5])).toMatchObject({
      data: 1,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  it('should keep the previous data on disabled query when placeholderData is set and switching query key multiple times', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    setQueryData(queryClient, [key, 10], 10)

    await vi.advanceTimersByTimeAsync(10)

    function Page() {
      const [count, setCount] = React.useState(10)

      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => count),
          enabled: false,
          placeholderData: placeholderData(keepPreviousData),
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      const { refetch } = state

      React.useEffect(() => {
        setActTimeout(() => {
          setCount(11)
        }, 20)
        setActTimeout(() => {
          setCount(12)
        }, 30)
        setActTimeout(() => {
          refetch()
        }, 40)
      }, [refetch])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(51)
    expect(states).toHaveLength(5)

    // Disabled query
    expect(resultForComparison(states[0])).toMatchObject({
      data: 10,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state
    expect(resultForComparison(states[1])).toMatchObject({
      data: 10,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // State update
    expect(resultForComparison(states[2])).toMatchObject({
      data: 10,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // Refetch
    expect(resultForComparison(states[3])).toMatchObject({
      data: 10,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // Refetch done
    expect(resultForComparison(states[4])).toMatchObject({
      data: 12,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  it('should use the correct query function when components use different configurations', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []

    function FirstComponent() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 1),
          notifyOnChangeProps: 'all',
        }),
      )
      const refetch = state.refetch

      states.push(state)

      return (
        <div>
          <button onClick={() => refetch()}>refetch</button>
          data: {state.data}
        </div>
      )
    }

    function SecondComponent() {
      useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 2,
          notifyOnChangeProps: 'all',
        }),
      )
      return null
    }

    function Page() {
      return (
        <>
          <FirstComponent />
          <SecondComponent />
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(4)

    expect(states[0]).toMatchObject({
      data: undefined,
    })
    expect(states[1]).toMatchObject({
      data: 1,
    })
    expect(states[2]).toMatchObject({
      data: 1,
    })
    // This state should be 1 instead of 2
    expect(states[3]).toMatchObject({
      data: 1,
    })
  })

  it('should be able to set different stale times for a query', async () => {
    const key = createKey()
    const states1: Array<UseQueryResult<string>> = []
    const states2: Array<UseQueryResult<string>> = []

    void fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => 'prefetch'),
    }).catch(noop)

    await vi.advanceTimersByTimeAsync(20)

    function FirstComponent() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'one'),

          staleTime: 100,
        }),
      )
      states1.push(state)
      return null
    }

    function SecondComponent() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'two'),

          staleTime: 10,
        }),
      )
      states2.push(state)
      return null
    }

    function Page() {
      return (
        <>
          <FirstComponent />
          <SecondComponent />
        </>
      )
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(200)
    expect(states1).toHaveLength(4)
    expect(states2).toHaveLength(3)

    expect(states1).toMatchObject([
      // First render
      {
        data: 'prefetch',
        isStale: false,
      },
      // Second useQuery started fetching
      {
        data: 'prefetch',
        isStale: false,
      },
      // Second useQuery data came in
      {
        data: 'two',
        isStale: false,
      },
      // Data became stale after 100ms
      {
        data: 'two',
        isStale: true,
      },
    ])

    expect(states2).toMatchObject([
      // First render, data is stale and starts fetching
      {
        data: 'prefetch',
        isStale: true,
      },
      // Second useQuery data came in
      {
        data: 'two',
        isStale: false,
      },
      // Data became stale after 5ms
      {
        data: 'two',
        isStale: true,
      },
    ])
  })

  it('should re-render when a query becomes stale', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'test',
          staleTime: 50,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(100)
    expect(states).toHaveLength(3)
    expect(states[0]).toMatchObject({ isStale: true })
    expect(states[1]).toMatchObject({ isStale: false })
    expect(states[2]).toMatchObject({ isStale: true })
  })

  it('should re-render disabled observers when other observers trigger a query (#8741)', async () => {
    const key = createKey()

    const useUserInfoQuery = ({
      id,
      enabled,
    }: {
      id: number | null
      enabled: boolean
    }) => {
      return useQuery(
        queryOptions({
          queryKey: [key, id],
          queryFn: () => sleep(10).then(() => ({ id, name: 'John' })),
          enabled: !!id && enabled,
        }),
      )
    }

    const Page = () => {
      const [id, setId] = React.useState<number | null>(null)

      const searchQuery = useUserInfoQuery({ id, enabled: false })

      return (
        <>
          <div>User fetching status is {searchQuery.fetchStatus}</div>
          <UserInfo id={id} />
          <button onClick={() => setId(42)}>
            Set ID and trigger user load
          </button>
        </>
      )
    }

    function UserInfo({ id }: { id: number | null }) {
      const searchQuery = useUserInfoQuery({ id, enabled: true })

      return <div>UserInfo data is {JSON.stringify(searchQuery.data)} </div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('User fetching status is idle')

    fireEvent.click(rendered.getByRole('button', { name: /set id/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('User fetching status is fetching'),
    ).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText('UserInfo data is {"id":42,"name":"John"}'),
    ).toBeInTheDocument()

    expect(
      rendered.getByText('User fetching status is idle'),
    ).toBeInTheDocument()
  })

  describe('notifyOnChangeProps', () => {
    it('should not re-render when it should only re-render only data change and the selected data did not change', async () => {
      const key = createKey()
      const states: Array<UseQueryResult<string>> = []

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: () => ({ name: 'test' }),
            select: selectData((data) => data.name),
          }),
        )

        states.push(state)

        return (
          <div>
            <div>{state.data}</div>
            <button onClick={() => state.refetch()}>refetch</button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('test')

      fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('test')

      expect(states[0]).toMatchObject({ data: undefined })
      expect(states[1]).toMatchObject({ data: 'test' })

      // make sure no additional renders happen
      await vi.advanceTimersByTimeAsync(50)
      expect(states).toHaveLength(2)
    })

    it('should not re-render when it should only re-render on data changes and the data did not change', async () => {
      const key = createKey()
      const states: Array<UseQueryResult<string>> = []

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: () => sleep(5).then(() => 'test'),
          }),
        )

        states.push(state)

        return (
          <>
            <button
              onClick={async () => {
                await state.refetch()
              }}
            >
              refetch
            </button>

            <div>{state.data}</div>
          </>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(6)
      rendered.getByText('test')

      fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))

      // sleep is required to make sure no additional renders happen after click
      await vi.advanceTimersByTimeAsync(20)
      expect(states).toHaveLength(2)
      expect(resultForComparison(states[0])).toMatchObject({
        data: undefined,
        status: 'pending',
        isFetching: true,
      })
      expect(resultForComparison(states[1])).toMatchObject({
        data: 'test',
        status: 'success',
        isFetching: false,
      })
    })

    it('fetches without re-rendering when notifyOnChangeProps is none', async () => {
      const key = createKey()
      let renders = 0

      function Page() {
        renders++
        const { data } = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: () => sleep(5).then(() => 'data'),
            notifyOnChangeProps: 'none',
          }),
        )
        return <div>{data ?? 'pending'}</div>
      }

      const rendered = renderWithClient(queryClient, <Page />)
      const initialRenders = renders

      await vi.advanceTimersByTimeAsync(10)

      expect(getQueryData(queryClient, key)).toBe('data')
      expect(rendered.getByText('pending')).toBeInTheDocument()
      expect(renders).toBe(initialRenders)
    })
  })

  // See https://github.com/tannerlinsley/react-query/issues/137
  it('should not override initial data in dependent queries', () => {
    const key1 = createKey()
    const key2 = createKey()

    function Page() {
      const first = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => 'data',
          enabled: false,
          initialData: 'init',
        }),
      )

      const second = useQuery(
        queryOptions({
          queryKey: key2,
          queryFn: () => 'data',
          enabled: false,
          initialData: 'init',
        }),
      )

      return (
        <div>
          <h2>First Data: {first.data}</h2>
          <h2>Second Data: {second.data}</h2>
          <div>First Status: {first.status}</div>
          <div>Second Status: {second.status}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('First Data: init')).toBeInTheDocument()
    expect(rendered.getByText('Second Data: init')).toBeInTheDocument()
    expect(rendered.getByText('First Status: success')).toBeInTheDocument()
    expect(rendered.getByText('Second Status: success')).toBeInTheDocument()
  })

  it('should update query options', () => {
    const key = createKey()

    const queryFn = () => sleep(10).then(() => 'data1')

    function Page() {
      useQuery(queryOptions({ queryKey: key, queryFn, retryDelay: 10 }))
      useQuery(queryOptions({ queryKey: key, queryFn, retryDelay: 20 }))
      return null
    }

    renderWithClient(queryClient, <Page />)

    expect(
      findCachedQuery(queryCache, { queryKey: key })!.options.retryDelay,
    ).toBe(20)
  })

  it('should batch re-renders', async () => {
    const key = createKey()

    let renders = 0

    const queryFn = () => sleep(15).then(() => 'data')

    function Page() {
      const query1 = useQuery(queryOptions({ queryKey: key, queryFn }))
      const query2 = useQuery(queryOptions({ queryKey: key, queryFn }))
      renders++

      return (
        <div>
          {query1.data} {query2.data}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(16)
    rendered.getByText('data data')

    // Should be 2 instead of 3
    expect(renders).toBe(2)
  })

  it('should render latest data even if react has discarded certain renders', async () => {
    const key = createKey()

    function Page() {
      const [_newState, setNewState] = React.useState('state')
      const state = useQuery(
        queryOptions({ queryKey: key, queryFn: () => 'data' }),
      )
      React.useEffect(() => {
        setActTimeout(() => {
          setQueryData(queryClient, key, 'new')
          // Update with same state to make react discard the next render
          setNewState('state')
        }, 10)
      }, [])
      return <div>{state.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('new')).toBeInTheDocument()
  })

  // See https://github.com/tannerlinsley/react-query/issues/170
  it('should start with status pending, fetchStatus idle if enabled is false', async () => {
    const key1 = createKey()
    const key2 = createKey()

    function Page() {
      const first = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => sleep(10).then(() => 'data'),
          enabled: false,
        }),
      )
      const second = useQuery(
        queryOptions({
          queryKey: key2,
          queryFn: () => sleep(10).then(() => 'data'),
        }),
      )

      return (
        <div>
          <div>
            First Status: {first.status}, {first.fetchStatus}
          </div>
          <div>
            Second Status: {second.status}, {second.fetchStatus}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    // use "act" to wait for state update and prevent console warning

    expect(
      rendered.getByText('First Status: pending, idle'),
    ).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('Second Status: pending, fetching'),
    ).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(
      rendered.getByText('Second Status: success, idle'),
    ).toBeInTheDocument()
  })

  // See https://github.com/tannerlinsley/react-query/issues/144
  it('should be in "pending" state by default', () => {
    const key = createKey()

    function Page() {
      const { status } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'test'),
        }),
      )

      return <div>status: {status}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('status: pending')).toBeInTheDocument()
  })

  it('should not refetch query on focus when `enabled` is set to `false`', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')

    function Page() {
      const { data = 'default' } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          enabled: false,
        }),
      )

      return (
        <div>
          <h1>{data}</h1>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('default')

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    expect(queryFn).not.toHaveBeenCalled()
  })

  it('should not refetch stale query on focus when `refetchOnWindowFocus` is set to `false`', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => count++,
          staleTime: 0,
          refetchOnWindowFocus: false,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(10)

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
    })
  })

  it('should not refetch stale query on focus when `refetchOnWindowFocus` is set to a function that returns `false`', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => count++,
          staleTime: 0,
          refetchOnWindowFocus: () => false,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(10)

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
    })
  })

  it('should not refetch fresh query on focus when `refetchOnWindowFocus` is set to `true`', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => count++,
          staleTime: Infinity,
          refetchOnWindowFocus: true,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(10)

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(10)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
    })
  })

  it('should refetch fresh query on focus when `refetchOnWindowFocus` is set to `always`', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => count++),

          staleTime: Infinity,
          refetchOnWindowFocus: 'always',
        }),
      )
      states.push(state)
      return (
        <div>
          <div>
            data: {state.data}, isFetching: {String(isFetchingOption(state))}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: 0, isFetching: false')).toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: 1, isFetching: false')).toBeInTheDocument()
  })

  it('should calculate focus behavior for `refetchOnWindowFocus` depending on function', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => count++),

          staleTime: 0,
          retry: 0,
          refetchOnWindowFocus: (query) => (query.state.data || 0) < 1,
        }),
      )
      states.push(state)
      return <div>data: {String(state.data)}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
    })

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    // refetch should happen
    expect(states).toHaveLength(4)

    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: true,
    })
    expect(resultForComparison(states[3])).toMatchObject({
      data: 1,
      isFetching: false,
    })

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(20)

    // no more refetch now
    expect(states).toHaveLength(4)
  })

  it('should refetch fresh query when refetchOnMount is set to always', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    await fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: () => 'prefetched',
    }).catch(noop)

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          refetchOnMount: 'always',
          staleTime: Infinity,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: 'prefetched',
      isStale: false,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'data',
      isStale: false,
      isFetching: false,
    })
  })

  it('should refetch stale query when refetchOnMount is set to true', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    await fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: () => 'prefetched',
    }).catch(noop)

    await vi.advanceTimersByTimeAsync(0)

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          refetchOnMount: true,
          staleTime: 0,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: 'prefetched',
      isStale: true,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'data',
      isStale: true,
      isFetching: false,
    })
  })

  it('should set status to error if queryFn throws', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const { status, error } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => {
            return Promise.reject(new Error('Error test'))
          },
          retry: false,
        }),
      )

      return (
        <div>
          <h1>{status}</h1>
          <h2>{error?.message}</h2>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error')).toBeInTheDocument()
    expect(rendered.getByText('Error test')).toBeInTheDocument()
  })

  it.each([
    { notifyOnChangeProps: undefined, expected: 'error boundary' },
    { notifyOnChangeProps: 'none', expected: 'Error test' },
  ] as const)(
    'shows $expected with notifyOnChangeProps set to $notifyOnChangeProps',
    async ({ notifyOnChangeProps, expected }) => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const shouldThrow = vi.fn<() => boolean>(() => true)
      const queryFn = () => Promise.reject(new Error('Error test'))
      setQueryDefaults(queryClient, key, {
        throwOnError: [throwOnError, shouldThrow],
      })
      await expect(
        fetchQueryData(queryClient, { queryKey: key, queryFn, retry: false }),
      ).rejects.toThrow('Error test')

      function Page() {
        const { error } = useQuery(
          queryOptions({
            queryKey: key,
            queryFn,
            enabled: false,
            notifyOnChangeProps,
          }),
        )
        return <div>{error?.message}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
          <Page />
        </ErrorBoundary>,
      )

      expect(rendered.getByText(expected)).toBeInTheDocument()
      expect(shouldThrow.mock.calls.length === 0).toBe(
        notifyOnChangeProps === 'none',
      )
    },
  )

  it('should throw error if queryFn rejects with a falsy error and throwOnError is in use', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const { status } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => Promise.reject(),
          retry: false,
          throwOnError: [throwOnError, true],
        }),
      )

      return <h1>{status}</h1>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should update with data if we observe no properties and throwOnError', async () => {
    const key = createKey()

    let result: UseQueryResult<string> | undefined

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => Promise.resolve('data'),
          throwOnError: [throwOnError, true],
        }),
      )

      React.useEffect(() => {
        result = query
      })

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(countFetchingQueries(queryClient)).toBe(0)

    expect(result?.data).toBe('data')
  })

  it('should set status to error instead of throwing when error should not be thrown', async () => {
    const key = createKey()

    function Page() {
      const { status, error } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => Promise.reject(new Error('Local Error')),

          retry: false,
          throwOnError: [throwOnError, (err) => err.message !== 'Local Error'],
        }),
      )

      return (
        <div>
          <h1>{status}</h1>
          <h2>{error?.message}</h2>
        </div>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error')).toBeInTheDocument()
    expect(rendered.getByText('Local Error')).toBeInTheDocument()
  })

  it('should throw error instead of setting status when error should be thrown', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    const key = createKey()

    function Page() {
      const { status, error } = useQuery(
        queryOptions<unknown, Error>({
          queryKey: key,
          queryFn: () => Promise.reject(new Error('Remote Error')),

          retry: false,
          throwOnError: [throwOnError, (err) => err.message !== 'Local Error'],
        }),
      )

      return (
        <div>
          <h1>{status}</h1>
          <h2>{error?.message ?? ''}</h2>
        </div>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            <div>error boundary</div>
            <div>{error?.message}</div>
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('Remote Error')).toBeInTheDocument()
  })

  it('should continue retries when observers unmount and remount while waiting for a retry (#3031)', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            count++
            await sleep(10)
            return Promise.reject(new Error('some error'))
          },

          retry: 2,
          retryDelay: 100,
        }),
      )

      return (
        <div>
          <div>error: {result.error?.message ?? 'null'}</div>
          <div>failureCount: {result.failureCount}</div>
          <div>failureReason: {result.failureReason?.message}</div>
        </div>
      )
    }

    function App() {
      const [show, toggle] = React.useReducer((x) => !x, true)

      return (
        <div>
          <button onClick={toggle}>{show ? 'hide' : 'show'}</button>
          {show && <Page />}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('failureCount: 1')).toBeInTheDocument()
    expect(rendered.getByText('failureReason: some error')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(90)
    fireEvent.click(rendered.getByRole('button', { name: /hide/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByRole('button', { name: /show/i })).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /show/i }))
    await vi.advanceTimersByTimeAsync(11)
    await vi.advanceTimersByTimeAsync(110)
    await vi.advanceTimersByTimeAsync(110)
    expect(rendered.getByText('error: some error')).toBeInTheDocument()

    expect(count).toBe(4)
  })

  it('should restart when observers unmount and remount while waiting for a retry when query was cancelled in between (#3031)', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            count++
            await sleep(10)
            return Promise.reject(new Error('some error'))
          },

          retry: 2,
          retryDelay: 100,
        }),
      )

      return (
        <div>
          <div>error: {result.error?.message ?? 'null'}</div>
          <div>failureCount: {result.failureCount}</div>
          <div>failureReason: {result.failureReason?.message}</div>
        </div>
      )
    }

    function App() {
      const [show, toggle] = React.useReducer((x) => !x, true)

      return (
        <div>
          <button onClick={toggle}>{show ? 'hide' : 'show'}</button>
          <button onClick={() => cancelQueries(queryClient, { queryKey: key })}>
            cancel
          </button>
          {show && <Page />}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('failureCount: 1')).toBeInTheDocument()
    expect(rendered.getByText('failureReason: some error')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /hide/i }))
    fireEvent.click(rendered.getByRole('button', { name: /cancel/i }))
    expect(rendered.getByRole('button', { name: /show/i })).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(1)
    fireEvent.click(rendered.getByRole('button', { name: /show/i }))
    await vi.advanceTimersByTimeAsync(11)
    await vi.advanceTimersByTimeAsync(110)
    await vi.advanceTimersByTimeAsync(110)
    expect(rendered.getByText('error: some error')).toBeInTheDocument()

    // initial fetch (1), which will be cancelled, followed by new mount(2) + 2 retries = 4
    expect(count).toBe(4)
  })

  it('should always fetch if refetchOnMount is set to always', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    await fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: () => 'prefetched',
    }).catch(noop)

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          refetchOnMount: 'always',
          staleTime: 50,
        }),
      )
      states.push(state)
      return (
        <div>
          <div>data: {state.data ?? 'null'}</div>
          <div>isFetching: {isFetchingOption(state)}</div>
          <div>isStale: {state.isStale}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data: data')
    await vi.advanceTimersByTimeAsync(52)
    expect(states).toHaveLength(3)

    expect(resultForComparison(states[0])).toMatchObject({
      data: 'prefetched',
      isStale: false,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'data',
      isStale: false,
      isFetching: false,
    })
    expect(resultForComparison(states[2])).toMatchObject({
      data: 'data',
      isStale: true,
      isFetching: false,
    })
  })

  it('should fetch if initial data is set', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          initialData: 'initial',
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)

    expect(resultForComparison(states[0])).toMatchObject({
      data: 'initial',
      isStale: true,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'data',
      isStale: true,
      isFetching: false,
    })
  })

  it('should not fetch if initial data is set with a stale time', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          staleTime: 50,
          initialData: 'initial',
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(52)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: 'initial',
      isStale: false,
      isFetching: false,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'initial',
      isStale: true,
      isFetching: false,
    })
  })

  it('should fetch if initial data updated at is older than stale time', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<string>> = []

    const oneSecondAgo = Date.now() - 1000

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          staleTime: 50,
          initialData: 'initial',
          initialDataUpdatedAt: oneSecondAgo,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(52)
    expect(states).toHaveLength(3)
    expect(resultForComparison(states[0])).toMatchObject({
      data: 'initial',
      isStale: true,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'data',
      isStale: false,
      isFetching: false,
    })
    expect(resultForComparison(states[2])).toMatchObject({
      data: 'data',
      isStale: true,
      isFetching: false,
    })
  })

  it('should fetch if "initial data updated at" is exactly 0', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          staleTime: 10 * 1000, // 10 seconds
          initialData: 'initial',
          initialDataUpdatedAt: 0,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: 'initial',
      isStale: true,
      isFetching: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'data',
      isStale: false,
      isFetching: false,
    })
  })

  it('should keep initial data when the query key changes', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<{ count: number }>> = []

    function Page() {
      const [count, setCount] = React.useState(0)
      const state = useQuery(
        queryOptions({
          queryKey: [key, count],
          queryFn: () => ({ count: 10 }),
          staleTime: Infinity,
          initialData: () => ({ count }),
        }),
      )
      states.push(state)

      React.useEffect(() => {
        setActTimeout(() => {
          setCount(1)
        }, 10)
      }, [])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(2)
    // Initial
    expect(states[0]).toMatchObject({ data: { count: 0 } })
    // Set state
    expect(states[1]).toMatchObject({ data: { count: 1 } })
  })

  it('should keep initialData visible alongside the error when a refetch fails', async () => {
    const key = createKey()
    const states: Array<DefinedUseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => Promise.reject(new Error('Some error'))),
          initialData: 'initial',
          retry: false,
        }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states[0])).toMatchObject({
      data: 'initial',
      isError: false,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 'initial',
      isError: true,
    })
  })

  it('should retry specified number of times', async () => {
    const key = createKey()

    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>()
    queryFn.mockRejectedValue(new Error('Error test Barrett'))

    function Page() {
      const { status, failureCount, failureReason } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          retry: 1,
          retryDelay: 1,
        }),
      )

      return (
        <div>
          <h1>{status}</h1>
          <h2>Failed {failureCount} times</h2>
          <h2>Failed because {failureReason?.message}</h2>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('pending')
    await vi.advanceTimersByTimeAsync(2)
    rendered.getByText('error')

    // query should fail `retry + 1` times, since first time isn't a "retry"
    rendered.getByText('Failed 2 times')
    rendered.getByText('Failed because Error test Barrett')

    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should not retry if retry function `false`', async () => {
    const key = createKey()

    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>()

    queryFn.mockRejectedValueOnce(new Error('Error test Tanner'))

    queryFn.mockRejectedValue(new Error('NoRetry'))

    function Page() {
      const { status, failureCount, failureReason, error } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          retryDelay: 1,
          retry: (_failureCount, err) => err.message !== 'NoRetry',
        }),
      )

      return (
        <div>
          <h1>{status}</h1>
          <h2>Failed {failureCount} times</h2>
          <h2>Failed because {failureReason?.message}</h2>
          <h2>{error?.message}</h2>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('pending')
    await vi.advanceTimersByTimeAsync(2)
    rendered.getByText('error')

    rendered.getByText('Failed 2 times')
    rendered.getByText('Failed because NoRetry')

    rendered.getByText('NoRetry')

    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should extract retryDelay from error', async () => {
    const key = createKey()

    type DelayError = { delay: number }

    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>()
    queryFn.mockRejectedValue({ delay: 50 })

    function Page() {
      const { status, failureCount, failureReason } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          retry: 1,
          retryDelay: (_, error: DelayError) => error.delay,
        }),
      )

      return (
        <div>
          <h1>{status}</h1>
          <h2>Failed {failureCount} times</h2>
          <h2>Failed because DelayError: {failureReason?.delay}ms</h2>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(queryFn).toHaveBeenCalledTimes(1)

    rendered.getByText('Failed because DelayError: 50ms')
    await vi.advanceTimersByTimeAsync(51)
    rendered.getByText('Failed 2 times')

    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  // See https://github.com/tannerlinsley/react-query/issues/160
  it('should continue retry after focus regain', async () => {
    const key = createKey()

    // make page unfocused
    const visibilityMock = mockVisibilityState('hidden')

    let count = 0

    function Page() {
      const query = useQuery(
        queryOptions<unknown, string>({
          queryKey: key,
          queryFn: () => {
            count++
            return Promise.reject<unknown>(`fetching error ${count}`)
          },
          retry: 3,
          retryDelay: 1,
        }),
      )

      return (
        <div>
          <div>error {String(query.error)}</div>
          <div>status {query.status}</div>
          <div>failureCount {query.failureCount}</div>
          <div>failureReason {query.failureReason}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    // The query should display the first error result
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('failureCount 1')).toBeInTheDocument()
    expect(
      rendered.getByText('failureReason fetching error 1'),
    ).toBeInTheDocument()
    expect(rendered.getByText('status pending')).toBeInTheDocument()
    expect(rendered.getByText('error null')).toBeInTheDocument()

    // Check if the query really paused
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('failureCount 1')).toBeInTheDocument()
    expect(
      rendered.getByText('failureReason fetching error 1'),
    ).toBeInTheDocument()

    act(() => {
      // reset visibilityState to original value
      visibilityMock.mockRestore()
      window.dispatchEvent(new Event('visibilitychange'))
    })

    // Wait for the final result
    await vi.advanceTimersByTimeAsync(4)
    expect(rendered.getByText('failureCount 4')).toBeInTheDocument()
    expect(
      rendered.getByText('failureReason fetching error 4'),
    ).toBeInTheDocument()
    expect(rendered.getByText('status error')).toBeInTheDocument()
    expect(rendered.getByText('error fetching error 4')).toBeInTheDocument()

    // Check if the query really stopped
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('failureCount 4')).toBeInTheDocument()
    expect(
      rendered.getByText('failureReason fetching error 4'),
    ).toBeInTheDocument()
  })

  it('should fetch on mount when a query was already created with setQueryData', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    setQueryData(queryClient, key, 'prefetched')

    function Page() {
      const state = useQuery(
        queryOptions({ queryKey: key, queryFn: () => 'data' }),
      )
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(2)
    expect(resultForComparison(states)).toMatchObject([
      {
        data: 'prefetched',
        isFetching: true,
        isStale: true,
      },
      {
        data: 'data',
        isFetching: false,
        isStale: true,
      },
    ])
  })

  it('should refetch after focus regain', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    // make page unfocused
    const visibilityMock = mockVisibilityState('hidden')

    // set data in cache to check if the hook query fn is actually called
    setQueryData(queryClient, key, 'prefetched')

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'data'),
        }),
      )
      states.push(state)
      return (
        <div>
          {state.data}, {state.isStale}, {isFetchingOption(state)}
        </div>
      )
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(2)

    act(() => {
      // reset visibilityState to original value
      visibilityMock.mockRestore()
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(4)

    expect(resultForComparison(states)).toMatchObject([
      {
        data: 'prefetched',
        isFetching: true,
        isStale: true,
      },
      {
        data: 'data',
        isFetching: false,
        isStale: true,
      },
      {
        data: 'data',
        isFetching: true,
        isStale: true,
      },
      {
        data: 'data',
        isFetching: false,
        isStale: true,
      },
    ])
  })

  // See https://github.com/tannerlinsley/react-query/issues/195
  it('should refetch if stale after a prefetch', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    const queryFn = vi.fn<(...args: Array<unknown>) => string>()
    queryFn.mockReturnValue('data')

    const prefetchQueryFn = vi.fn<(...args: Array<unknown>) => string>()
    prefetchQueryFn.mockReturnValue('not yet...')

    await fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: prefetchQueryFn,
      staleTime: 10,
    }).catch(noop)

    await vi.advanceTimersByTimeAsync(10)

    function Page() {
      const state = useQuery(queryOptions({ queryKey: key, queryFn }))
      states.push(state)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(2)

    expect(prefetchQueryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should not refetch if not stale after a prefetch', async () => {
    const key = createKey()

    const queryFn = vi.fn<(...args: Array<unknown>) => string>()
    queryFn.mockReturnValue('data')

    const prefetchQueryFn = vi.fn<(...args: Array<unknown>) => Promise<string>>(
      () => sleep(10).then(() => 'not yet...'),
    )

    void fetchQueryData(queryClient, {
      queryKey: key,
      queryFn: prefetchQueryFn,
      staleTime: 1000,
    }).catch(noop)

    await vi.advanceTimersByTimeAsync(0)

    function Page() {
      useQuery(queryOptions({ queryKey: key, queryFn, staleTime: 1000 }))
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(prefetchQueryFn).toHaveBeenCalledTimes(1)
    expect(queryFn).toHaveBeenCalledTimes(0)
  })

  // See https://github.com/tannerlinsley/react-query/issues/190
  it('should reset failureCount on successful fetch', async () => {
    const key = createKey()

    let counter = 0

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => {
            if (counter < 2) {
              counter++
              return Promise.reject(new Error('error'))
            } else {
              return Promise.resolve('data')
            }
          },
          retryDelay: 10,
        }),
      )

      return (
        <div>
          <div>failureCount {query.failureCount}</div>
          <div>failureReason {query.failureReason?.message ?? 'null'}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('failureCount 2')).toBeInTheDocument()
    expect(rendered.getByText('failureReason error')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('failureCount 0')).toBeInTheDocument()
    expect(rendered.getByText('failureReason null')).toBeInTheDocument()
  })

  // See https://github.com/tannerlinsley/react-query/issues/199
  it('should use prefetched data for dependent query', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const [enabled, setEnabled] = React.useState(false)
      const [isPrefetched, setIsPrefetched] = React.useState(false)

      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            count++
            await sleep(10)
            return count
          },

          enabled,
        }),
      )

      React.useEffect(() => {
        async function prefetch() {
          await fetchQueryData(queryClient, {
            queryKey: key,
            queryFn: () => Promise.resolve('prefetched data'),
          }).catch(noop)
          act(() => setIsPrefetched(true))
        }

        prefetch()
      }, [])

      return (
        <div>
          {isPrefetched && <div>isPrefetched</div>}
          <button onClick={() => setEnabled(true)}>setKey</button>
          <div>data: {query.data}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('isPrefetched')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('setKey'))
    expect(rendered.getByText('data: prefetched data')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: 1')).toBeInTheDocument()
    expect(count).toBe(1)
  })

  it('should support dependent queries via the enable config option', async () => {
    const key = createKey()

    function Page() {
      const [shouldFetch, setShouldFetch] = React.useState(false)

      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'data'),
          enabled: shouldFetch,
        }),
      )

      return (
        <div>
          <div>FetchStatus: {query.fetchStatus}</div>
          <h2>Data: {query.data || 'no data'}</h2>
          {shouldFetch ? null : (
            <button onClick={() => setShouldFetch(true)}>fetch</button>
          )}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('FetchStatus: idle')).toBeInTheDocument()
    expect(rendered.getByText('Data: no data')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('fetch'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('FetchStatus: fetching')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('FetchStatus: idle')).toBeInTheDocument()
    expect(rendered.getByText('Data: data')).toBeInTheDocument()
  })

  it('should mark query as fetching, when using initialData', async () => {
    const key = createKey()
    const results: Array<DefinedUseQueryResult<string>> = []

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => 'serverData'),
          initialData: 'initialData',
        }),
      )
      results.push(result)
      return <div>data: {result.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('data: initialData')
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: serverData')

    expect(results).toHaveLength(2)
    expect(resultForComparison(results[0])).toMatchObject({
      data: 'initialData',
      isFetching: true,
    })
    expect(resultForComparison(results[1])).toMatchObject({
      data: 'serverData',
      isFetching: false,
    })
  })

  it('should initialize state properly, when initialData is falsy', async () => {
    const key = createKey()
    const results: Array<DefinedUseQueryResult<number>> = []

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 1,
          initialData: 0,
        }),
      )
      results.push(result)
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(results).toHaveLength(2)
    expect(resultForComparison(results[0])).toMatchObject({
      data: 0,
      isFetching: true,
    })
    expect(resultForComparison(results[1])).toMatchObject({
      data: 1,
      isFetching: false,
    })
  })

  it('should show the correct data when switching keys with initialData, placeholderData & staleTime', async () => {
    const key = createKey()

    const ALL_TODOS = [
      { name: 'todo A', priority: 'high' },
      { name: 'todo B', priority: 'medium' },
    ]

    const initialTodos = ALL_TODOS

    function Page() {
      const [filter, setFilter] = React.useState('')
      const { data: todos } = useQuery(
        queryOptions({
          queryKey: [...key, filter],
          queryFn: () => {
            return Promise.resolve(
              ALL_TODOS.filter((todo) =>
                filter ? todo.priority === filter : true,
              ),
            )
          },
          initialData() {
            return filter === '' ? initialTodos : undefined
          },
          placeholderData: placeholderData(keepPreviousData),
          staleTime: 5000,
        }),
      )

      return (
        <div>
          Current Todos, filter: {filter || 'all'}
          <hr />
          <button onClick={() => setFilter('')}>All</button>
          <button onClick={() => setFilter('high')}>High</button>
          <ul>
            {(todos ?? []).map((todo) => (
              <li key={todo.name}>
                {todo.name} - {todo.priority}
              </li>
            ))}
          </ul>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('Current Todos, filter: all')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /high/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('Current Todos, filter: high'),
    ).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /all/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('todo B - medium')).toBeInTheDocument()
  })

  // // See https://github.com/tannerlinsley/react-query/issues/214
  it('should persist data when enabled is changed to false', async () => {
    const key = createKey()
    const results: Array<DefinedUseQueryResult<string>> = []

    function Page() {
      const [shouldFetch, setShouldFetch] = React.useState(true)

      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'fetched data',
          enabled: shouldFetch,
          initialData: shouldFetch ? 'initial' : 'initial falsy',
        }),
      )

      results.push(result)

      return (
        <div>
          <div>{result.data}</div>
          <div>{shouldFetch ? 'enabled' : 'disabled'}</div>
          <button
            onClick={() => {
              setShouldFetch(false)
            }}
          >
            enable
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('fetched data')).toBeInTheDocument()
    expect(rendered.getByText('enabled')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /enable/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('fetched data')).toBeInTheDocument()
    expect(rendered.getByText('disabled')).toBeInTheDocument()

    expect(results).toHaveLength(3)
    expect(results[0]).toMatchObject({ data: 'initial', isStale: true })
    expect(results[1]).toMatchObject({ data: 'fetched data', isStale: true })
    // disabled observers are not stale
    expect(results[2]).toMatchObject({ data: 'fetched data', isStale: false })
  })

  it('should support enabled:false in query object syntax', () => {
    const key = createKey()
    const queryFn = vi.fn<(...args: Array<unknown>) => string>()
    queryFn.mockReturnValue('data')

    function Page() {
      const { fetchStatus } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          enabled: false,
        }),
      )
      return <div>fetchStatus: {fetchStatus}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(queryFn).not.toHaveBeenCalled()
    expect(findCachedQuery(queryCache, { queryKey: key })).toBeDefined()
    expect(rendered.getByText('fetchStatus: idle')).toBeInTheDocument()
  })

  // See https://github.com/tannerlinsley/react-query/issues/360
  it('should init to status:pending, fetchStatus:idle when enabled is false', async () => {
    const key = createKey()

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'data',
          enabled: false,
        }),
      )

      return (
        <div>
          <div>
            status: {query.status}, {query.fetchStatus}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('status: pending, idle')).toBeInTheDocument()
  })

  it('should not schedule garbage collection, if gcTimeout is set to `Infinity`', async () => {
    const key = createKey()

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'fetched data',
          gcTime: Infinity,
        }),
      )
      return <div>{query.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('fetched data')
    const setTimeoutSpy = vi.spyOn(globalThis.window, 'setTimeout')

    rendered.unmount()

    expect(setTimeoutSpy).not.toHaveBeenCalled()
  })

  it('should schedule garbage collection, if gcTimeout is not set to infinity', async () => {
    const key = createKey()

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => 'fetched data',
          gcTime: 10 * 60 * 1000, // 10 Minutes
        }),
      )
      return <div>{query.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('fetched data')

    const setTimeoutSpy = vi.spyOn(globalThis.window, 'setTimeout')

    rendered.unmount()

    expect(setTimeoutSpy).toHaveBeenLastCalledWith(
      expect.any(Function),
      10 * 60 * 1000,
    )
  })

  it('should not cause memo churn when data does not change', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')
    const memoFn = vi.fn<() => void>()

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(
              () =>
                queryFn() || {
                  data: {
                    nested: true,
                  },
                },
            ),
        }),
      )

      React.useMemo(() => {
        memoFn()
        return result.data
      }, [result.data])

      return (
        <div>
          <div>status {result.status}</div>
          <div>isFetching {isFetchingOption(result) ? 'true' : 'false'}</div>
          <button onClick={() => result.refetch()}>refetch</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('status pending')
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('status success')

    fireEvent.click(rendered.getByText('refetch'))
    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('isFetching true')
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('isFetching false')
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(memoFn).toHaveBeenCalledTimes(2)
  })

  it('should update data upon interval changes', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const [int, setInt] = React.useState(200)
      const { data } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => count++,
          refetchInterval: refetchInterval(int),
        }),
      )

      React.useEffect(() => {
        if (data === 2) {
          setInt(0)
        }
      }, [data])

      return <div>count: {data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    // mount
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('count: 0')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(201)
    expect(rendered.getByText('count: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(201)
    expect(rendered.getByText('count: 2')).toBeInTheDocument()
  })

  it('should refetch in an interval depending on function result', async () => {
    const key = createKey()
    let count = 0
    const states: Array<UseQueryResult<number>> = []

    function Page() {
      const queryInfo = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => count++),
          refetchInterval: ({ state: { data = 0 } }) =>
            refetchInterval(data < 2 ? 10 : false),
        }),
      )

      states.push(queryInfo)

      return (
        <div>
          <h1>count: {queryInfo.data}</h1>
          <h2>status: {queryInfo.status}</h2>
          <h2>data: {queryInfo.data}</h2>
          <h2>refetch: {isRefetching(queryInfo)}</h2>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(51)
    rendered.getByText('count: 2')

    expect(states).toHaveLength(6)

    expect(resultForComparison(states)).toMatchObject([
      {
        status: 'pending',
        isFetching: true,
        data: undefined,
      },
      {
        status: 'success',
        isFetching: false,
        data: 0,
      },
      {
        status: 'success',
        isFetching: true,
        data: 0,
      },
      {
        status: 'success',
        isFetching: false,
        data: 1,
      },
      {
        status: 'success',
        isFetching: true,
        data: 1,
      },
      {
        status: 'success',
        isFetching: false,
        data: 2,
      },
    ])
  })

  it('should not interval fetch with a refetchInterval of 0', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => number>(() => 1)

    function Page() {
      const queryInfo = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          refetchInterval: refetchInterval(0),
        }),
      )

      return <div>count: {queryInfo.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('count: 1')
    await vi.advanceTimersByTimeAsync(10) // extra sleep to make sure we're not re-fetching
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should accept an empty string as query key', async () => {
    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: [''],
          queryFn: (ctx) => ctx.queryKey,
        }),
      )
      return <>{JSON.stringify(result.data)}</>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('')).toBeInTheDocument()
  })

  it('should accept an object as query key', async () => {
    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: [{ a: 'a' }],
          queryFn: (ctx) => ctx.queryKey,
        }),
      )
      return <>{JSON.stringify(result.data)}</>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('[{"a":"a"}]')).toBeInTheDocument()
  })

  it('should refetch if any query instance becomes enabled', async () => {
    const key = createKey()

    const queryFn = vi
      .fn<(...args: Array<unknown>) => string>()
      .mockReturnValue('data')

    function Disabled() {
      useQuery(queryOptions({ queryKey: key, queryFn, enabled: false }))
      return null
    }

    function Page() {
      const [enabled, setEnabled] = React.useState(false)
      const result = useQuery(queryOptions({ queryKey: key, queryFn, enabled }))
      return (
        <>
          <Disabled />
          <div>{result.data}</div>
          <button onClick={() => setEnabled(true)}>enable</button>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(queryFn).toHaveBeenCalledTimes(0)

    fireEvent.click(rendered.getByText('enable'))
    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data')
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should use placeholder data while the query loads', async () => {
    const key1 = createKey()

    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => 'data',
          placeholderData: placeholderData('placeholder'),
        }),
      )

      states.push(state)

      return (
        <div>
          <h2>Data: {state.data}</h2>
          <div>Status: {state.status}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('Data: data')

    expect(resultForComparison(states)).toMatchObject([
      {
        isSuccess: true,
        isPlaceholderData: true,
        data: 'placeholder',
      },
      {
        isSuccess: true,
        isPlaceholderData: false,
        data: 'data',
      },
    ])
  })

  it('should use placeholder data even for disabled queries', async () => {
    const key1 = createKey()

    const states: Array<{ state: UseQueryResult<string>; count: number }> = []

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => 'data',
          placeholderData: placeholderData('placeholder'),
          enabled: count === 0,
        }),
      )

      states.push({ state, count })

      React.useEffect(() => {
        setCount(1)
      }, [])

      return (
        <div>
          <h2>Data: {state.data}</h2>
          <div>Status: {state.status}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('Data: data')

    expect(
      states.map(({ count, state }) => ({
        count,
        data: state.data,
        isPlaceholderData: state.isPlaceholderData,
        isSuccess: isSuccess(state),
      })),
    ).toStrictEqual([
      {
        count: 0,
        data: 'placeholder',
        isPlaceholderData: true,
        isSuccess: true,
      },
      {
        count: 1,
        data: 'placeholder',
        isPlaceholderData: true,
        isSuccess: true,
      },
      { count: 1, data: 'data', isPlaceholderData: false, isSuccess: true },
    ])
  })

  it('should run placeholder data through select', async () => {
    const key1 = createKey()

    const states: Array<UseQueryResult<string>> = []

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => 1,
          placeholderData: placeholderData(23),
          select: selectData((data) => String(data * 2)),
        }),
      )

      states.push(state)

      return (
        <div>
          <h2>Data: {state.data}</h2>
          <div>Status: {state.status}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('Data: 2')

    expect(resultForComparison(states)).toMatchObject([
      {
        isSuccess: true,
        isPlaceholderData: true,
        data: '46',
      },
      {
        isSuccess: true,
        isPlaceholderData: false,
        data: '2',
      },
    ])
  })

  it('should run placeholder data function result through select', async () => {
    const key1 = createKey()

    const states: Array<UseQueryResult<string>> = []
    let placeholderFunctionRunCount = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => 1,
          placeholderData: placeholderData(() => {
            placeholderFunctionRunCount++
            return 23
          }),
          select: selectData((data) => String(data * 2)),
        }),
      )

      states.push(state)

      return (
        <div>
          <h2>Data: {state.data}</h2>
          <div>Status: {state.status}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('Data: 2')

    rendered.rerender(<Page />)

    expect(resultForComparison(states)).toMatchObject([
      {
        isSuccess: true,
        isPlaceholderData: true,
        data: '46',
      },
      {
        isSuccess: true,
        isPlaceholderData: false,
        data: '2',
      },
      {
        isSuccess: true,
        isPlaceholderData: false,
        data: '2',
      },
    ])

    expect(placeholderFunctionRunCount).toBe(1)
  })

  it('should only run select when dependencies change if memoized', async () => {
    const key1 = createKey()

    let selectRun = 0

    function Page() {
      const [count, inc] = React.useReducer((prev) => prev + 1, 2)

      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => sleep(10).then(() => 0),
          select: selectData(
            React.useCallback(
              (data: number) => {
                selectRun++
                return `selected ${data + count}`
              },
              [count],
            ),
          ),
          placeholderData: placeholderData(99),
        }),
      )

      return (
        <div>
          <h2>Data: {state.data}</h2>
          <button onClick={inc}>inc: {count}</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('Data: selected 101') // 99 + 2
    expect(selectRun).toBe(1)
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('Data: selected 2') // 0 + 2
    expect(selectRun).toBe(2)

    fireEvent.click(rendered.getByRole('button', { name: /inc/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('Data: selected 3') // 0 + 3
    expect(selectRun).toBe(3)
  })

  it('should always return the correct state from select', async () => {
    const key1 = createKey()

    function Page() {
      const [count, inc] = React.useReducer((prev) => prev + 1, 2)
      const [forceValue, forceUpdate] = React.useReducer((prev) => prev + 1, 1)

      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => sleep(10).then(() => 0),

          select: selectData(
            React.useCallback(
              (data: number) => {
                return `selected ${data + count}`
              },
              [count],
            ),
          ),
          placeholderData: placeholderData(99),
        }),
      )

      return (
        <div>
          <h2>Data: {state.data}</h2>
          <h2>forceValue: {forceValue}</h2>
          <button onClick={inc}>inc: {count}</button>
          <button onClick={forceUpdate}>forceUpdate</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('Data: selected 101')).toBeInTheDocument() // 99 + 2
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('Data: selected 2')).toBeInTheDocument() // 0 + 2

    fireEvent.click(rendered.getByRole('button', { name: /inc/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('Data: selected 3')).toBeInTheDocument() // 0 + 3

    fireEvent.click(rendered.getByRole('button', { name: /forceUpdate/i }))
    expect(rendered.getByText('forceValue: 2')).toBeInTheDocument()
    // data should still be 3 after an independent re-render
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('Data: selected 3')).toBeInTheDocument()
  })

  it('should structurally share data in select', async () => {
    const key1 = createKey()
    const states: Array<Array<number>> = []

    function Page() {
      const [forceValue, forceUpdate] = React.useReducer((prev) => prev + 1, 1)

      const state = useQuery(
        queryOptions({
          queryKey: key1,
          queryFn: () => sleep(10).then(() => [1, 2]),

          select: selectData((res) => res.map((x) => x + 1)),
        }),
      )

      React.useEffect(() => {
        if (state.data) {
          states.push(state.data)
        }
      }, [state.data])

      return (
        <div>
          <h2>Data: {JSON.stringify(state.data)}</h2>
          <h2>forceValue: {forceValue}</h2>
          <button onClick={forceUpdate}>forceUpdate</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('Data: [2,3]')
    expect(states).toHaveLength(1)

    fireEvent.click(rendered.getByRole('button', { name: /forceUpdate/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('forceValue: 2')
    rendered.getByText('Data: [2,3]')

    // effect should not be triggered again due to structural sharing
    expect(states).toHaveLength(1)
  })

  it('should cancel the query function when there are no more subscriptions', async () => {
    const key = createKey()
    let cancelFn: Mock = vi.fn<(event: Event) => void>()

    const queryFn = ({ signal }: { signal?: AbortSignal }) => {
      const promise = new Promise<string>((resolve, reject) => {
        cancelFn = vi.fn<() => void>(() => reject('Cancelled'))
        signal?.addEventListener('abort', cancelFn)
        sleep(20).then(() => resolve('OK'))
      })

      return promise
    }

    function Page() {
      const state = useQuery(queryOptions({ queryKey: key, queryFn }))
      return (
        <div>
          <h1>Status: {state.status}</h1>
        </div>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <Blink duration={5}>
        <Page />
      </Blink>,
    )

    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('off')

    expect(cancelFn).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'abort' }),
    )
  })

  it('should cancel the query if the signal was consumed and there are no more subscriptions', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    const queryFn: QueryFunction<string, [typeof key, number]> = async (
      ctx,
    ) => {
      const [, limit] = ctx.queryKey
      const value = limit % 2 && ctx.signal ? 'abort' : `data ${limit}`
      await sleep(25)
      return value
    }

    function Page(props: { limit: number }) {
      const state = useQuery(
        queryOptions({ queryKey: [key, props.limit], queryFn }),
      )
      states[props.limit] = state
      return (
        <div>
          <h1>Status: {state.status}</h1>
          <h1>data: {state.data}</h1>
        </div>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <Blink duration={5}>
        <Page limit={0} />
        <Page limit={1} />
        <Page limit={2} />
        <Page limit={3} />
      </Blink>,
    )

    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('off')
    await vi.advanceTimersByTimeAsync(20)
    expect(states).toHaveLength(4)

    expect(
      findCachedQuery(queryCache, { queryKey: [key, 0] })?.state,
    ).toMatchObject({
      data: 'data 0',
      status: 'success',
      dataUpdateCount: 1,
    })

    expect(
      findCachedQuery(queryCache, { queryKey: [key, 1] })?.state,
    ).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'idle',
    })

    expect(
      findCachedQuery(queryCache, { queryKey: [key, 2] })?.state,
    ).toMatchObject({
      data: 'data 2',
      status: 'success',
      dataUpdateCount: 1,
    })

    expect(
      findCachedQuery(queryCache, { queryKey: [key, 3] })?.state,
    ).toMatchObject({
      data: undefined,
      status: 'pending',
      fetchStatus: 'idle',
    })
  })

  it('should refetch when quickly switching to a failed query', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string>> = []

    const queryFn = () => sleep(50).then(() => 'OK')

    function Page() {
      const [id, setId] = React.useState(1)
      const [hasChanged, setHasChanged] = React.useState(false)

      const state = useQuery(queryOptions({ queryKey: [key, id], queryFn }))

      states.push(state)

      React.useEffect(() => {
        setId((prevId) => (prevId === 1 ? 2 : 1))
        setHasChanged(true)
      }, [hasChanged])

      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(51)
    expect(states).toHaveLength(4)
    // Load query 1
    expect(states[0]).toMatchObject({
      status: 'pending',
      error: null,
    })
    // Load query 2
    expect(states[1]).toMatchObject({
      status: 'pending',
      error: null,
    })
    // Load query 1
    expect(states[2]).toMatchObject({
      status: 'pending',
      error: null,
    })
    // Loaded query 1
    expect(states[3]).toMatchObject({
      status: 'success',
      error: null,
    })
  })

  it('should update query state and refetch when reset with resetQueries', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count
            }),
          staleTime: Infinity,
        }),
      )

      states.push(state)

      return (
        <div>
          <button onClick={() => resetQueries(queryClient, { queryKey: key })}>
            reset
          </button>
          <div>data: {state.data ?? 'null'}</div>
          <div>isFetching: {isFetchingOption(state)}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: /reset/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(states).toHaveLength(4)
    rendered.getByText('data: 2')

    expect(count).toBe(2)

    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isPending: true,
      isFetching: true,
      isSuccess: false,
      isStale: true,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: 1,
      isPending: false,
      isFetching: false,
      isSuccess: true,
      isStale: false,
    })
    expect(resultForComparison(states[2])).toMatchObject({
      data: undefined,
      isPending: true,
      isFetching: true,
      isSuccess: false,
      isStale: true,
    })
    expect(resultForComparison(states[3])).toMatchObject({
      data: 2,
      isPending: false,
      isFetching: false,
      isSuccess: true,
      isStale: false,
    })
  })

  it('should update query state and not refetch when resetting a disabled query with resetQueries', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              return count
            }),
          staleTime: Infinity,
          enabled: false,
          notifyOnChangeProps: 'all',
        }),
      )

      states.push(state)

      const { refetch } = state

      return (
        <div>
          <button onClick={() => refetch()}>refetch</button>
          <button onClick={() => resetQueries(queryClient, { queryKey: key })}>
            reset
          </button>
          <div>data: {state.data ?? 'null'}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    rendered.getByText('data: null')

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: /reset/i }))
    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data: null')
    expect(states).toHaveLength(4)

    expect(count).toBe(1)

    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isPending: true,
      isFetching: false,
      isSuccess: false,
      isStale: false,
    })
    expect(resultForComparison(states[1])).toMatchObject({
      data: undefined,
      isPending: true,
      isFetching: true,
      isSuccess: false,
      isStale: false,
    })
    expect(resultForComparison(states[2])).toMatchObject({
      data: 1,
      isPending: false,
      isFetching: false,
      isSuccess: true,
      isStale: false,
    })
    expect(resultForComparison(states[3])).toMatchObject({
      data: undefined,
      isPending: true,
      isFetching: false,
      isSuccess: false,
      isStale: false,
    })
  })

  it('should only call the query hash function once each render', async () => {
    const key = createKey()

    let hashes = 0
    let renders = 0

    function hashFn(queryKey: ReadonlyArray<unknown>) {
      hashes++
      return JSON.stringify(queryKey)
    }

    queryClient = new QueryClient({
      queryCache: new QueryCache({ queryKey: { hashFn } }),
    })

    function Page() {
      React.useEffect(() => {
        renders++
      })

      useQuery(queryOptions({ queryKey: key, queryFn: () => 'test' }))
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(renders).toBe(hashes)
  })

  it('should hash query keys that contain bigints given a supported query hash function', async () => {
    const key = [createKey(), 1n]

    function hashFn(queryKey: ReadonlyArray<unknown>) {
      return JSON.stringify(queryKey, (_, value) => {
        if (typeof value === 'bigint') return value.toString()
        return value
      })
    }

    queryClient = new QueryClient({
      queryCache: new QueryCache({ queryKey: { hashFn } }),
    })

    function Page() {
      useQuery(queryOptions({ queryKey: key, queryFn: () => 'test' }))
      return null
    }

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)

    const query = getQueryCache(queryClient).get(hashFn(key))
    expect(query?.state.data).toBe('test')
  })

  it('should refetch when changed enabled to true in error state', async () => {
    const key = createKey()
    const queryFn = vi.fn<(...args: Array<unknown>) => unknown>(() =>
      sleep(10).then(() => Promise.reject(new Error('Suspense Error Bingo'))),
    )

    function Page({ enabled }: { enabled: boolean }) {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          enabled,
          retry: false,
          retryOnMount: () => false,
          refetchOnMount: false,
          refetchOnWindowFocus: false,
        }),
      )
      const { error } = result
      const isPending = isPendingOption(result)

      if (isPending) {
        return <div>status: pending</div>
      }
      if (error instanceof Error) {
        return <div>error</div>
      }
      return <div>rendered</div>
    }

    function App() {
      const [enabled, toggle] = React.useReducer((x) => !x, true)

      return (
        <div>
          <Page enabled={enabled} />
          <button aria-label="retry" onClick={toggle}>
            retry {enabled}
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    // initial state check
    rendered.getByText('status: pending')

    // // render error state component
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('error')
    expect(queryFn).toHaveBeenCalledTimes(1)

    // change to enabled to false
    fireEvent.click(rendered.getByLabelText('retry'))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('error')
    expect(queryFn).toHaveBeenCalledTimes(1)

    // // change to enabled to true
    fireEvent.click(rendered.getByLabelText('retry'))
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should refetch when query key changed when previous status is error', async () => {
    function Page({ id }: { id: number }) {
      const result = useQuery(
        queryOptions({
          queryKey: [id],
          queryFn: () =>
            sleep(10).then(() => {
              if (id % 2 === 1) {
                return Promise.reject(new Error('Error'))
              } else {
                return 'data'
              }
            }),
          retry: false,
          retryOnMount: () => false,
          refetchOnMount: false,
          refetchOnWindowFocus: false,
        }),
      )
      const { error } = result
      const isPending = isPendingOption(result)

      if (isPending) {
        return <div>status: pending</div>
      }
      if (error instanceof Error) {
        return <div>error</div>
      }
      return <div>rendered</div>
    }

    function App() {
      const [id, changeId] = React.useReducer((x) => x + 1, 1)

      return (
        <div>
          <Page id={id} />
          <button aria-label="change" onClick={changeId}>
            change {id}
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    // initial state check
    expect(rendered.getByText('status: pending')).toBeInTheDocument()

    // render error state component
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('error')).toBeInTheDocument()

    // change to unmount query
    fireEvent.click(rendered.getByLabelText('change'))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    // change to mount new query
    fireEvent.click(rendered.getByLabelText('change'))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('error')).toBeInTheDocument()
  })

  it('should refetch when query key changed when switching between erroneous queries', async () => {
    function Page({ id }: { id: boolean }) {
      const result = useQuery(
        queryOptions({
          queryKey: [id],
          queryFn: () =>
            sleep(10).then(() => Promise.reject<unknown>(new Error('Error'))),
          retry: false,
          retryOnMount: () => false,
          refetchOnMount: false,
          refetchOnWindowFocus: false,
        }),
      )
      const { error } = result
      const isFetching = isFetchingOption(result)

      if (isFetching) {
        return <div>status: fetching</div>
      }
      if (error instanceof Error) {
        return <div>error</div>
      }
      return <div>rendered</div>
    }

    function App() {
      const [value, toggle] = React.useReducer((x) => !x, true)

      return (
        <div>
          <Page id={value} />
          <button aria-label="change" onClick={toggle}>
            change {value}
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    // initial state check
    expect(rendered.getByText('status: fetching')).toBeInTheDocument()

    // render error state component
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('error')).toBeInTheDocument()

    // change to mount second query
    fireEvent.click(rendered.getByLabelText('change'))
    expect(rendered.getByText('status: fetching')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('error')).toBeInTheDocument()

    // change to mount first query again
    fireEvent.click(rendered.getByLabelText('change'))
    expect(rendered.getByText('status: fetching')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('error')).toBeInTheDocument()
  })

  it('should have no error in pending state when refetching after error occurred', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number>> = []
    const error = new Error('oops')

    let count = 0

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (count === 0) {
                count++
                throw error
              }
              return 5
            }),
          retry: false,
        }),
      )

      states.push(state)

      if (isPendingOption(state)) {
        return <div>status: pending</div>
      }
      if (state.error instanceof Error) {
        return (
          <div>
            <div>error</div>
            <button onClick={() => state.refetch()}>refetch</button>
          </div>
        )
      }
      return <div>data: {state.data}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('error')

    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 5')

    expect(states).toHaveLength(4)

    expect(states[0]).toMatchObject({
      status: 'pending',
      data: undefined,
      error: null,
    })

    expect(states[1]).toMatchObject({
      status: 'error',
      data: undefined,
      error,
    })

    expect(states[2]).toMatchObject({
      status: 'pending',
      data: undefined,
      error: null,
    })

    expect(states[3]).toMatchObject({
      status: 'success',
      data: 5,
      error: null,
    })
  })

  describe('networkMode online', () => {
    it('should not start fetching online queries if you are offline', async () => {
      const onlineMock = mockOnlineManagerIsOnline(false)

      const key = createKey()
      const states: Array<any> = []

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: () => sleep(10).then(() => 'data'),
          }),
        )

        React.useEffect(() => {
          states.push(state.fetchStatus)
        })

        return (
          <div>
            <div>
              status: {state.status}, isPaused: {String(isPaused(state))}
            </div>
            <div>data: {state.data}</div>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText('status: pending, isPaused: true')

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: success, isPaused: false')
      expect(rendered.getByText('data: data')).toBeInTheDocument()

      expect(states).toStrictEqual(['paused', 'fetching', 'idle'])
    })

    it('should not refetch online queries if you are offline', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions<string, string>({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus},
              failureCount: {state.failureCount}
            </div>
            <div>failureReason: {state.failureReason ?? 'null'}</div>
            <div>data: {state.data}</div>
            <button
              onClick={() => invalidateQueries(queryClient, { queryKey: key })}
            >
              invalidate
            </button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('data: data1')

      const onlineMock = mockOnlineManagerIsOnline(false)

      fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText(
        'status: success, fetchStatus: paused, failureCount: 0',
      )
      rendered.getByText('failureReason: null')

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText(
        'status: success, fetchStatus: fetching, failureCount: 0',
      )
      rendered.getByText('failureReason: null')
      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: success, fetchStatus: idle, failureCount: 0')
      rendered.getByText('failureReason: null')

      expect(rendered.getByText('data: data2')).toBeInTheDocument()
    })

    it('should not refetch online queries if you are offline and refocus', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
            <button
              onClick={() => invalidateQueries(queryClient, { queryKey: key })}
            >
              invalidate
            </button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('data: data1')

      mockOnlineManagerIsOnline(false)
      fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('status: success, fetchStatus: paused')

      window.dispatchEvent(new Event('visibilitychange'))

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.queryByText('data: data2')).not.toBeInTheDocument()
      expect(count).toBe(1)
    })

    it('should not refetch online queries while already paused', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
            <button
              onClick={() => invalidateQueries(queryClient, { queryKey: key })}
            >
              invalidate
            </button>
          </div>
        )
      }

      mockOnlineManagerIsOnline(false)

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('status: pending, fetchStatus: paused')

      fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
      await vi.advanceTimersByTimeAsync(11)
      // invalidation should not trigger a refetch
      rendered.getByText('status: pending, fetchStatus: paused')

      expect(count).toBe(0)
    })

    it('should not refetch online queries while already paused if data is in the cache', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
            initialData: 'initial',
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
            <button
              onClick={() => invalidateQueries(queryClient, { queryKey: key })}
            >
              invalidate
            </button>
          </div>
        )
      }

      mockOnlineManagerIsOnline(false)

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText('status: success, fetchStatus: paused')
      expect(rendered.getByText('data: initial')).toBeInTheDocument()

      fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
      await vi.advanceTimersByTimeAsync(11)

      // invalidation should not trigger a refetch
      rendered.getByText('status: success, fetchStatus: paused')

      expect(count).toBe(0)
    })

    it('should not get online queries stuck in fetching state when pausing multiple times', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
            initialData: 'initial',
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
            <button
              onClick={() => invalidateQueries(queryClient, { queryKey: key })}
            >
              invalidate
            </button>
          </div>
        )
      }

      const onlineMock = mockOnlineManagerIsOnline(false)

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText('status: success, fetchStatus: paused')
      expect(rendered.getByText('data: initial')).toBeInTheDocument()

      // triggers one pause
      fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: success, fetchStatus: paused')

      // triggers a second pause
      act(() => {
        window.dispatchEvent(new Event('visibilitychange'))
      })

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: success, fetchStatus: idle')
      expect(rendered.getByText('data: data1')).toBeInTheDocument()

      expect(count).toBe(1)
    })

    it('should pause retries of online queries if you are offline', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions<unknown, Error>({
            queryKey: key,
            queryFn: async (): Promise<unknown> => {
              count++
              await sleep(10)
              throw new Error('failed' + count)
            },
            retry: 2,
            retryDelay: 10,
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus},
              failureCount: {state.failureCount}
            </div>
            <div>failureReason: {state.failureReason?.message ?? 'null'}</div>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText(/status: pending, fetchStatus: fetching/i)

      const onlineMock = mockOnlineManagerIsOnline(false)

      await vi.advanceTimersByTimeAsync(31)
      rendered.getByText(
        'status: pending, fetchStatus: paused, failureCount: 1',
      )
      rendered.getByText('failureReason: failed1')

      expect(count).toBe(1)

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(31)
      rendered.getByText('status: error, fetchStatus: idle, failureCount: 3')
      rendered.getByText('failureReason: failed3')

      expect(count).toBe(3)
    })

    it('should not fetch online queries if paused initial load and we go online after unmount', async () => {
      const key = createKey()
      let count = 0

      function Component() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async ({ signal: _signal }) => {
              count++
              await sleep(10)
              return `signal${count}`
            },
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
          </div>
        )
      }

      function Page() {
        const [show, setShow] = React.useState(true)

        return (
          <div>
            {show && <Component />}
            <button onClick={() => setShow(false)}>hide</button>
          </div>
        )
      }

      const onlineMock = mockOnlineManagerIsOnline(false)

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText('status: pending, fetchStatus: paused')

      fireEvent.click(rendered.getByRole('button', { name: /hide/i }))

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(11)
      expect(getQueryState(queryClient, key)).toMatchObject({
        fetchStatus: 'idle',
        status: 'pending',
      })

      expect(count).toBe(0)
    })

    it('should re-fetch online queries if paused and we go online even if already unmounted (because not cancelled)', async () => {
      const key = createKey()
      let count = 0

      setQueryData(queryClient, key, 'initial')

      function Component() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
          </div>
        )
      }

      function Page() {
        const [show, setShow] = React.useState(true)

        return (
          <div>
            {show && <Component />}
            <button onClick={() => setShow(false)}>hide</button>
          </div>
        )
      }

      const onlineMock = mockOnlineManagerIsOnline(false)

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText('status: success, fetchStatus: paused')

      fireEvent.click(rendered.getByRole('button', { name: /hide/i }))

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(11)
      expect(getQueryState(queryClient, key)).toMatchObject({
        fetchStatus: 'idle',
        status: 'success',
      })

      // give it a bit more time to make sure queryFn is not called again
      expect(count).toBe(1)
    })

    it('should not fetch online queries if paused and we go online when cancelled and no refetchOnReconnect', async () => {
      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data' + count
            },
            refetchOnReconnect: false,
          }),
        )

        return (
          <div>
            <button
              onClick={() => cancelQueries(queryClient, { queryKey: key })}
            >
              cancel
            </button>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
          </div>
        )
      }

      const onlineMock = mockOnlineManagerIsOnline(false)

      const rendered = renderWithClient(queryClient, <Page />)

      rendered.getByText('status: pending, fetchStatus: paused')

      fireEvent.click(rendered.getByRole('button', { name: /cancel/i }))
      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: pending, fetchStatus: idle')

      expect(count).toBe(0)

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: pending, fetchStatus: idle')

      expect(count).toBe(0)
    })

    it('should fetch online queries if paused and we go online even if already unmounted when refetch was not cancelled', async () => {
      const key = createKey()
      let count = 0

      function Component() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: () => {
              count++
              return Promise.resolve(`data${count}`)
            },
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus}
            </div>
            <div>data: {state.data}</div>
          </div>
        )
      }

      function Page() {
        const [show, setShow] = React.useState(true)

        return (
          <div>
            {show && <Component />}
            <button onClick={() => setShow(false)}>hide</button>
            <button
              onClick={() => invalidateQueries(queryClient, { queryKey: key })}
            >
              invalidate
            </button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: success, fetchStatus: idle')

      const onlineMock = mockOnlineManagerIsOnline(false)

      fireEvent.click(rendered.getByRole('button', { name: /invalidate/i }))
      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('status: success, fetchStatus: paused')

      fireEvent.click(rendered.getByRole('button', { name: /hide/i }))

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(11)
      expect(getQueryState(queryClient, key)).toMatchObject({
        fetchStatus: 'idle',
        status: 'success',
      })

      expect(count).toBe(2)
    })
  })

  describe('networkMode always', () => {
    it('should start fetching always queries even if you are offline', async () => {
      mockOnlineManagerIsOnline(false)

      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async () => {
              count++
              await sleep(10)
              return 'data ' + count
            },
            networkMode: 'always',
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, isPaused: {String(isPaused(state))}
            </div>
            <div>data: {state.data}</div>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(11)
      rendered.getByText('status: success, isPaused: false')
      expect(rendered.getByText('data: data 1')).toBeInTheDocument()
    })

    it('should not pause retries of always queries', async () => {
      mockOnlineManagerIsOnline(false)

      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: async (): Promise<unknown> => {
              count++
              await sleep(10)
              throw new Error('error ' + count)
            },
            networkMode: 'always',
            retry: 1,
            retryDelay: 5,
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, isPaused: {String(isPaused(state))}
            </div>
            <div>
              error: {state.error instanceof Error && state.error.message}
            </div>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(26)
      rendered.getByText('status: error, isPaused: false')
      expect(rendered.getByText('error: error 2')).toBeInTheDocument()

      expect(count).toBe(2)
    })
  })

  describe('networkMode offlineFirst', () => {
    it('should start fetching offlineFirst queries if you are offline, but pause retries', async () => {
      const onlineMock = mockOnlineManagerIsOnline(false)

      const key = createKey()
      let count = 0

      function Page() {
        const state = useQuery(
          queryOptions<unknown, Error>({
            queryKey: key,
            queryFn: async (): Promise<unknown> => {
              count++
              await sleep(10)
              throw new Error('failed' + count)
            },
            retry: 2,
            retryDelay: 1,
            networkMode: 'offlineFirst',
          }),
        )

        return (
          <div>
            <div>
              status: {state.status}, fetchStatus: {state.fetchStatus},
              failureCount: {state.failureCount}
            </div>
            <div>failureReason: {state.failureReason?.message ?? 'null'}</div>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(12)
      rendered.getByText(
        'status: pending, fetchStatus: paused, failureCount: 1',
      )
      rendered.getByText('failureReason: failed1')

      expect(count).toBe(1)

      onlineMock.mockReturnValue(true)
      getQueryCache(queryClient).onOnline()

      await vi.advanceTimersByTimeAsync(22)
      rendered.getByText('status: error, fetchStatus: idle, failureCount: 3')
      rendered.getByText('failureReason: failed3')

      expect(count).toBe(3)
    })
  })

  describe('subscribed', () => {
    it('should be able to toggle subscribed', async () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        Promise.resolve('data'),
      )

      function Page() {
        const [subscribed, setSubscribed] = React.useState(true)
        const { data } = useQuery(
          queryOptions({
            queryKey: key,
            queryFn,
            subscribed,
          }),
        )
        return (
          <div>
            <span>data: {data}</span>
            <button onClick={() => setSubscribed(!subscribed)}>toggle</button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('data: data')

      expect(
        findCachedQuery(getQueryCache(queryClient), { queryKey: key })!
          .observers,
      ).toHaveLength(1)

      fireEvent.click(rendered.getByRole('button', { name: 'toggle' }))
      expect(
        findCachedQuery(getQueryCache(queryClient), { queryKey: key })!
          .observers,
      ).toHaveLength(0)

      expect(queryFn).toHaveBeenCalledTimes(1)

      fireEvent.click(rendered.getByRole('button', { name: 'toggle' }))

      // background refetch when we re-subscribe
      await vi.advanceTimersByTimeAsync(0)
      expect(queryFn).toHaveBeenCalledTimes(2)
      expect(
        findCachedQuery(getQueryCache(queryClient), { queryKey: key })!
          .observers,
      ).toHaveLength(1)
    })

    it('should not optimistically show fetching when unsubscribed', async () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        Promise.resolve('data'),
      )

      function Page() {
        const [subscribed, setSubscribed] = React.useState(true)
        const query = useQuery(
          queryOptions({
            queryKey: key,
            queryFn,
            subscribed,
          }),
        )

        return (
          <div>
            <span>isFetching: {String(isFetchingOption(query))}</span>
            <span>fetchStatus: {query.fetchStatus}</span>
            <button onClick={() => setSubscribed(false)}>unsubscribe</button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('isFetching: false')
      rendered.getByText('fetchStatus: idle')

      fireEvent.click(rendered.getByRole('button', { name: 'unsubscribe' }))
      expect(queryFn).toHaveBeenCalledTimes(1)
      expect(
        findCachedQuery(getQueryCache(queryClient), { queryKey: key })!
          .observers,
      ).toHaveLength(0)
      rendered.getByText('isFetching: false')
      rendered.getByText('fetchStatus: idle')
    })

    it('should not be attached to the query when subscribed is false', async () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        Promise.resolve('data'),
      )

      function Page() {
        const { data } = useQuery(
          queryOptions({
            queryKey: key,
            queryFn,
            subscribed: false,
          }),
        )
        return (
          <div>
            <span>data: {data}</span>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('data:')

      expect(
        findCachedQuery(getQueryCache(queryClient), { queryKey: key })!
          .observers,
      ).toHaveLength(0)

      expect(queryFn).toHaveBeenCalledTimes(0)
    })

    it('should not re-render when data is added to the cache when subscribed is false', async () => {
      const key = createKey()
      let renders = 0

      function Page() {
        const { data } = useQuery(
          queryOptions({
            queryKey: key,
            queryFn: () => Promise.resolve('data'),
            subscribed: false,
          }),
        )
        renders++
        return (
          <div>
            <span>{data ? 'has data' + data : 'no data'}</span>
            <button
              onClick={() => setQueryData<string>(queryClient, key, 'new data')}
            >
              set data
            </button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <Page />)

      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('no data')

      fireEvent.click(rendered.getByRole('button', { name: 'set data' }))
      await vi.advanceTimersByTimeAsync(0)
      rendered.getByText('no data')

      expect(renders).toBe(1)
    })
  })

  it('should have status=error on mount when a query has failed', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<unknown>> = []
    const error = new Error('oops')

    const queryFn = (): Promise<unknown> => {
      return Promise.reject(error)
    }

    function Page() {
      const state = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          retry: false,
          retryOnMount: () => false,
        }),
      )

      states.push(state)

      return <></>
    }

    await fetchQueryData(queryClient, { queryKey: key, queryFn }).catch(noop)
    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(states).toHaveLength(1)

    expect(states[0]).toMatchObject({
      status: 'error',
      error,
    })
  })

  it('should respect updatedAt in setQueryData', async () => {
    const key = createKey()

    function Page() {
      const state = useQuery(
        queryOptions({ queryKey: key, queryFn: () => 'data' }),
      )
      return (
        <div>
          <div>data: {state.data}</div>
          <div>dataUpdatedAt: {state.dataUpdatedAt}</div>
          <button
            onClick={() => {
              setQueryData(queryClient, key, 'newData', {
                updatedAt: 100,
              })
            }}
          >
            setQueryData
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data: data')

    fireEvent.click(rendered.getByRole('button', { name: /setQueryData/i }))
    await vi.advanceTimersByTimeAsync(0)
    rendered.getByText('data: newData')
    expect(rendered.getByText('dataUpdatedAt: 100')).toBeInTheDocument()
  })

  it('should increase errorUpdateCount on each fetch failure', async () => {
    const key = createKey()
    const error = new Error('oops')

    function Page() {
      const { refetch, errorUpdateCount } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: (): Promise<unknown> => {
            return Promise.reject(error)
          },
          retry: false,
        }),
      )
      return (
        <div>
          <button onClick={() => refetch()}>refetch</button>
          <span>data: {errorUpdateCount}</span>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    const fetchBtn = rendered.getByRole('button', { name: 'refetch' })
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    fireEvent.click(fetchBtn)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: 2')).toBeInTheDocument()

    fireEvent.click(fetchBtn)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: 3')).toBeInTheDocument()
  })

  it('should use provided custom queryClient', async () => {
    const key = createKey()
    const queryFn = async () => {
      return Promise.resolve('custom client')
    }

    function Page() {
      const { data } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
        }),
        queryClient,
      )

      return <div>data: {data}</div>
    }

    const rendered = render(<Page></Page>)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: custom client')).toBeInTheDocument()
  })

  it('should be notified of updates between create and subscribe', async () => {
    const key = createKey()

    function Page() {
      const { data, status } = useQuery(
        queryOptions({
          enabled: false,
          queryKey: key,
          queryFn: () => sleep(10).then(() => 5),
        }),
      )

      const mountedRef = React.useRef<boolean>(null)
      // this simulates a synchronous update between the time the query is created
      // and the time it is subscribed to that could be missed otherwise
      if (mountedRef.current === null) {
        mountedRef.current = true
        setQueryData(queryClient, key, 1)
      }

      return (
        <div>
          <span>status: {status}</span>
          <span>data: {data}</span>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('status: success')).toBeInTheDocument()
    expect(rendered.getByText('data: 1')).toBeInTheDocument()
  })

  it('should reuse same data object reference when queryKey changes back to some cached data', async () => {
    const key = createKey()
    const spy = vi.fn<(data: unknown) => void>()

    async function fetchNumber(id: number) {
      await sleep(5)
      return { numbers: { current: { id } } }
    }

    function Test() {
      const [id, setId] = React.useState(1)

      const { data } = useQuery(
        queryOptions({
          select: selectData(selector),
          queryKey: [key, 'user', id],
          queryFn: () => fetchNumber(id),
        }),
      )

      React.useEffect(() => {
        spy(data)
      }, [data])

      return (
        <div>
          <button name="1" onClick={() => setId(1)}>
            1
          </button>
          <button name="2" onClick={() => setId(2)}>
            2
          </button>
          <span>Rendered Id: {data?.id}</span>
        </div>
      )
    }

    function selector(data: any) {
      return data.numbers.current
    }

    const rendered = renderWithClient(queryClient, <Test />)

    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 1')
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    fireEvent.click(rendered.getByRole('button', { name: /2/ }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 2')
    expect(spy).toHaveBeenCalledTimes(2) // called with undefined because id changed

    spy.mockClear()
    fireEvent.click(rendered.getByRole('button', { name: /1/ }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 1')
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    fireEvent.click(rendered.getByRole('button', { name: /2/ }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 2')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('should reuse same data object reference when queryKey changes and placeholderData is present', async () => {
    const key = createKey()
    const spy = vi.fn<(data: unknown) => void>()

    async function fetchNumber(id: number) {
      await sleep(5)
      return { numbers: { current: { id } } }
    }

    function Test() {
      const [id, setId] = React.useState(1)

      const { data } = useQuery(
        queryOptions({
          select: selectData(selector),
          queryKey: [key, 'user', id],
          queryFn: () => fetchNumber(id),
          placeholderData: placeholderData({
            numbers: { current: { id: 99 } },
          }),
        }),
      )

      React.useEffect(() => {
        spy(data)
      }, [data])

      return (
        <div>
          <button name="1" onClick={() => setId(1)}>
            1
          </button>
          <button name="2" onClick={() => setId(2)}>
            2
          </button>
          <span>Rendered Id: {data?.id}</span>
        </div>
      )
    }

    function selector(data: any) {
      return data.numbers.current
    }

    const rendered = renderWithClient(queryClient, <Test />)

    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    rendered.getByText('Rendered Id: 99')
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 1')
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    fireEvent.click(rendered.getByRole('button', { name: /2/ }))
    rendered.getByText('Rendered Id: 99')
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 2')
    expect(spy).toHaveBeenCalledTimes(2) // called with undefined because id changed

    spy.mockClear()
    fireEvent.click(rendered.getByRole('button', { name: /1/ }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 1')
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    fireEvent.click(rendered.getByRole('button', { name: /2/ }))
    await vi.advanceTimersByTimeAsync(6)
    rendered.getByText('Rendered Id: 2')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('should not cause an infinite render loop when using unstable callback ref', async () => {
    const key = createKey()

    function Test() {
      const [_ref, setRef] = React.useState<HTMLDivElement | null>()

      const { data } = useQuery(
        queryOptions({
          queryKey: [key],
          queryFn: () => sleep(5).then(() => 'Works'),
        }),
      )

      return <div ref={(value) => setRef(value)}>{data}</div>
    }

    const rendered = renderWithClient(queryClient, <Test />)

    await vi.advanceTimersByTimeAsync(6)
    expect(rendered.getByText('Works')).toBeInTheDocument()
  })

  it('should keep the previous data when placeholderData is set and cache is used', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<number | undefined>> = []
    const steps = [0, 1, 0, 2]

    function Page() {
      const [count, setCount] = React.useState(0)

      const state = useQuery(
        queryOptions({
          staleTime: Infinity,
          queryKey: [key, steps[count]],
          queryFn: () => sleep(10).then(() => steps[count]),
          placeholderData: placeholderData(keepPreviousData),
        }),
      )

      states.push(state)

      return (
        <div>
          <div>data: {state.data}</div>
          <button onClick={() => setCount((c) => c + 1)}>setCount</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 1')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 0')

    fireEvent.click(rendered.getByRole('button', { name: 'setCount' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: 2')

    // Initial
    expect(resultForComparison(states[0])).toMatchObject({
      data: undefined,
      isFetching: true,
      isSuccess: false,
      isPlaceholderData: false,
    })
    // Fetched
    expect(resultForComparison(states[1])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state
    expect(resultForComparison(states[2])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // New data
    expect(resultForComparison(states[3])).toMatchObject({
      data: 1,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state with existing data
    expect(resultForComparison(states[4])).toMatchObject({
      data: 0,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
    // Set state where the placeholder value should come from cache request
    expect(resultForComparison(states[5])).toMatchObject({
      data: 0,
      isFetching: true,
      isSuccess: true,
      isPlaceholderData: true,
    })
    // New data
    expect(resultForComparison(states[6])).toMatchObject({
      data: 2,
      isFetching: false,
      isSuccess: true,
      isPlaceholderData: false,
    })
  })

  // For Project without TS, when migrating from v4 to v5, make sure invalid calls due to bad parameters are tracked.
  it('should throw in case of bad arguments to enhance DevX', () => {
    // Mock console error to avoid noise when test is run
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    const key = createKey()
    const queryFn = () => 'data'

    function Page() {
      // Invalid call on purpose
      // @ts-expect-error
      useQuery(key, { queryFn })
      return <div>Does not matter</div>
    }

    expect(() => render(<Page />)).toThrow('Bad argument type')
  })

  it('should respect skipToken and refetch when skipToken is taken away', async () => {
    const key = createKey()

    function Page({ enabled }: { enabled: boolean }) {
      const { data, status } = useQuery(
        queryOptions({
          queryKey: [key],
          queryFn: enabled
            ? () => sleep(10).then(() => Promise.resolve('data'))
            : skipToken,
          retry: false,
          retryOnMount: () => false,
          refetchOnMount: false,
          refetchOnWindowFocus: false,
        }),
      )

      return (
        <div>
          <div>status: {status}</div>
          <div>data: {String(data)}</div>
        </div>
      )
    }

    function App() {
      const [enabled, toggle] = React.useReducer((x) => !x, false)

      return (
        <div>
          <Page enabled={enabled} />
          <button onClick={toggle}>enable</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('status: pending')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: 'enable' }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('status: success')).toBeInTheDocument()
    expect(rendered.getByText('data: data')).toBeInTheDocument()
  })

  it('should allow enabled: true and queryFn: skipToken', () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    function App() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: skipToken,
          enabled: true,
        }),
      )

      return (
        <div>
          <div>
            status: {query.status}, fetchStatus: {query.fetchStatus}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    rendered.getByText('status: pending, fetchStatus: idle')

    // no warnings expected about skipToken / missing queryFn
    expect(consoleErrorMock).toHaveBeenCalledTimes(0)
  })

  it('should return correct optimistic result when fetching after error', async () => {
    const key = createKey()
    const error = new Error('oh no')

    const results: Array<UseQueryResult<string>> = []

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: () => sleep(10).then(() => Promise.reject(error)),
          retry: false,
          notifyOnChangeProps: 'all',
        }),
      )

      results.push(query)

      return (
        <div>
          <div>
            status: {query.status}, {query.fetchStatus}
          </div>
          <div>error: {query.error?.message}</div>
        </div>
      )
    }

    function App() {
      const [enabled, setEnabled] = React.useState(true)

      return (
        <div>
          <button onClick={() => setEnabled(!enabled)}>toggle</button>
          {enabled && <Page />}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('status: error, idle')

    fireEvent.click(rendered.getByRole('button', { name: 'toggle' }))
    fireEvent.click(rendered.getByRole('button', { name: 'toggle' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('status: error, idle')

    expect(results).toHaveLength(4)

    // initial fetch
    expect(resultForComparison(results[0])).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      error: null,
      errorUpdatedAt: 0,
      errorUpdateCount: 0,
      isLoading: true,
      failureCount: 0,
      failureReason: null,
    })

    // error state
    expect(resultForComparison(results[1])).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
      error,
      errorUpdateCount: 1,
      isLoading: false,
      failureCount: 1,
      failureReason: error,
    })
    expect(results[1]?.errorUpdatedAt).toBeGreaterThan(0)

    // refetch, optimistic state, no errors anymore
    expect(resultForComparison(results[2])).toMatchObject({
      status: 'pending',
      fetchStatus: 'fetching',
      error: null,
      errorUpdateCount: 1,
      isLoading: true,
      failureCount: 0,
      failureReason: null,
    })
    expect(results[2]?.errorUpdatedAt).toBeGreaterThan(0)

    // final state
    expect(resultForComparison(results[3])).toMatchObject({
      status: 'error',
      fetchStatus: 'idle',
      error: error,
      errorUpdateCount: 2,
      isLoading: false,
      failureCount: 1,
      failureReason: error,
    })
    expect(results[3]?.errorUpdatedAt).toBeGreaterThan(0)
  })

  it('should pick up an initialPromise', async () => {
    const key = createKey()

    const serverQueryClient = new QueryClient({
      defaultOptions: { dehydrate: { shouldDehydrateQuery: () => true } },
    })

    void fetchQueryData(serverQueryClient, {
      queryKey: key,
      queryFn: () => sleep(10).then(() => Promise.resolve('server')),
    }).catch(noop)

    const dehydrated = dehydrate(serverQueryClient)

    let count = 0

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            count++
            await sleep(10)
            return Promise.resolve('client')
          },
        }),
      )

      return (
        <div>
          <div>data: {query.data}</div>
          <button onClick={() => query.refetch()}>refetch</button>
        </div>
      )
    }

    const clientQueryClient = new QueryClient()
    hydrate(clientQueryClient, dehydrated)

    const rendered = renderWithClient(clientQueryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: server')
    expect(count).toBe(0)

    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('data: client')
    expect(count).toBe(1)
  })

  it('should retry failed initialPromise on the client', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    const serverQueryClient = new QueryClient({
      defaultOptions: {
        dehydrate: { shouldDehydrateQuery: () => true },
      },
    })

    void fetchQueryData(serverQueryClient, {
      queryKey: key,
      queryFn: () =>
        sleep(10).then(() => Promise.reject(new Error('server error'))),
    }).catch(noop)

    const dehydrated = dehydrate(serverQueryClient)

    let count = 0

    function Page() {
      const query = useQuery(
        queryOptions({
          queryKey: key,
          queryFn: async () => {
            count++
            await sleep(10)
            return Promise.resolve('client')
          },
        }),
      )

      return (
        <div>
          <div>failure: {query.failureReason?.message}</div>
          <div>data: {query.data}</div>
        </div>
      )
    }

    const clientQueryClient = new QueryClient({
      defaultOptions: { hydrate: { queries: { retry: 1, retryDelay: 10 } } },
    })
    hydrate(clientQueryClient, dehydrated)

    const rendered = renderWithClient(clientQueryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    rendered.getByText('failure: redacted')
    await vi.advanceTimersByTimeAsync(21)
    rendered.getByText('data: client')
    expect(count).toBe(1)

    const query = findCachedQuery(getQueryCache(clientQueryClient), {
      queryKey: key,
    })

    expect(consoleErrorMock).toHaveBeenCalledTimes(1)
    expect(consoleErrorMock).toHaveBeenCalledWith(
      `A query that was dehydrated as pending ended up rejecting. [${query?.queryHash}]: Error: server error; The error will be redacted in production builds`,
    )
  })

  it('should console.error when no default query function is configured', () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    const key = createKey()

    function Example() {
      useQuery(queryOptions({ queryKey: key, queryFn: defaultQueryFn }))
      return <></>
    }

    renderWithClient(queryClient, <Example />)

    expect(consoleErrorMock).toHaveBeenCalledTimes(1)
    expect(consoleErrorMock).toHaveBeenCalledWith(
      `[${findCachedQuery(getQueryCache(queryClient), { queryKey: key })?.queryHash}]: No query function was provided or configured in the query defaults. More info here: https://tanstack.com/query/latest/docs/framework/react/guides/default-query-function`,
    )
  })

  it('should retry on mount when throwOnError returns false', async () => {
    const key = createKey()
    let fetchCount = 0
    const queryFn = vi.fn<() => Promise<never>>().mockImplementation(() => {
      fetchCount++
      console.log(`Fetching... (attempt ${fetchCount})`)
      return Promise.reject(new Error('Simulated 500 error'))
    })

    function Component() {
      const { status, error } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          throwOnError: [throwOnError, () => false],
          retryOnMount: () => true,
          staleTime: Infinity,
          retry: false,
        }),
      )

      return (
        <div>
          <div data-testid="status">{status}</div>
          {error && <div data-testid="error">{error.message}</div>}
        </div>
      )
    }

    const rendered1 = renderWithClient(queryClient, <Component />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered1.getByTestId('status')).toHaveTextContent('error')
    expect(rendered1.getByTestId('error')).toHaveTextContent(
      'Simulated 500 error',
    )
    expect(fetchCount).toBe(1)
    rendered1.unmount()

    const initialFetchCount = fetchCount

    const rendered2 = renderWithClient(queryClient, <Component />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered2.getByTestId('status')).toHaveTextContent('error')

    expect(fetchCount).toBe(initialFetchCount + 1)
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should retry on mount when throwOnError returns false for a falsy error', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<never>>(() => Promise.reject())

    function Component() {
      const { status } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          throwOnError: [throwOnError, () => false],
          retryOnMount: () => true,
          staleTime: Infinity,
          retry: false,
        }),
      )

      return <div data-testid="status">{status}</div>
    }

    const rendered1 = renderWithClient(queryClient, <Component />)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered1.getByTestId('status')).toHaveTextContent('error')
    expect(queryFn).toHaveBeenCalledTimes(1)
    rendered1.unmount()

    const rendered2 = renderWithClient(queryClient, <Component />)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered2.getByTestId('status')).toHaveTextContent('error')
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should not retry on mount when throwOnError function returns true', async () => {
    const key = createKey()
    let fetchCount = 0
    const queryFn = vi.fn<() => Promise<never>>().mockImplementation(() => {
      fetchCount++
      console.log(`Fetching... (attempt ${fetchCount})`)
      return Promise.reject(new Error('Simulated 500 error'))
    })

    function Component() {
      const { status, error } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          throwOnError: [throwOnError, () => true],
          retryOnMount: () => true,
          staleTime: Infinity,
          retry: false,
        }),
      )

      return (
        <div>
          <div data-testid="status">{status}</div>
          {error && <div data-testid="error">{error.message}</div>}
        </div>
      )
    }

    const rendered1 = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            <div data-testid="status">error</div>
            <div data-testid="error">{error?.message}</div>
          </div>
        )}
      >
        <Component />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered1.getByTestId('status')).toHaveTextContent('error')
    expect(rendered1.getByTestId('error')).toHaveTextContent(
      'Simulated 500 error',
    )
    expect(fetchCount).toBe(1)

    rendered1.unmount()

    const initialFetchCount = fetchCount

    const rendered2 = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            <div data-testid="status">error</div>
            <div data-testid="error">{error?.message}</div>
          </div>
        )}
      >
        <Component />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered2.getByTestId('status')).toHaveTextContent('error')

    // Should not retry because throwOnError returns true
    expect(fetchCount).toBe(initialFetchCount)
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should handle throwOnError function based on actual error state', async () => {
    const key = createKey()
    let fetchCount = 0
    const queryFn = vi.fn<() => Promise<never>>().mockImplementation(() => {
      fetchCount++
      console.log(`Fetching... (attempt ${fetchCount})`)
      return Promise.reject(new Error('Simulated 500 error'))
    })

    function Component() {
      const { status, error } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          throwOnError: [throwOnError, (err) => err.message.includes('404')],
          retryOnMount: true,
          staleTime: Infinity,
          retry: false,
        }),
      )

      return (
        <div>
          <div data-testid="status">{status}</div>
          {error && <div data-testid="error">{error.message}</div>}
        </div>
      )
    }

    const rendered1 = renderWithClient(queryClient, <Component />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered1.getByTestId('status')).toHaveTextContent('error')
    expect(rendered1.getByTestId('error')).toHaveTextContent(
      'Simulated 500 error',
    )
    expect(fetchCount).toBe(1)

    rendered1.unmount()

    const initialFetchCount = fetchCount

    const rendered2 = renderWithClient(queryClient, <Component />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered2.getByTestId('status')).toHaveTextContent('error')

    // Should retry because throwOnError returns false (500 error doesn't include '404')
    expect(fetchCount).toBe(initialFetchCount + 1)
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('should pass the query to retryOnMount callback', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error('oops'))
    const retryOnMount = vi.fn<(query: Query) => boolean>(
      (query) => query.state.status !== 'error',
    )

    function Page() {
      const { status } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          retry: false,
          retryOnMount,
        }),
      )

      return <div>{status}</div>
    }

    const rendered1 = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered1.getByText('error')).toBeInTheDocument()
    rendered1.unmount()

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(retryOnMount).toHaveBeenCalledWith(
      findCachedQuery(getQueryCache(queryClient), { queryKey: key }),
    )
    const query = retryOnMount.mock.calls.at(-1)![0]
    expect(query.state.status).toBe('error')
    expect(query.state.data).toBeUndefined()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should not call retryOnMount callback when the query has data', async () => {
    const key = createKey()
    let count = 0
    const retryOnMount = vi.fn<() => boolean>(() => false)
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockImplementation(async () => {
        await sleep(10)
        count++
        if (count === 1) {
          return 'data'
        }
        throw new Error('oops')
      })

    function Page() {
      const { data, error, refetch } = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
          retry: false,
          staleTime: 0,
          refetchOnMount: true,
          retryOnMount,
        }),
      )

      return (
        <div>
          <div>{data ?? 'no data'}</div>
          <div>{error instanceof Error ? error.message : 'no error'}</div>
          <button onClick={() => refetch()}>refetch</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data')).toBeInTheDocument()
    expect(rendered.getByText('oops')).toBeInTheDocument()

    rendered.unmount()

    renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(retryOnMount).not.toHaveBeenCalled()
    expect(queryFn).toHaveBeenCalledTimes(3)
  })

  it('should not fetch for the duration of the restoring period when isRestoring is true', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    function Page() {
      const result = useQuery(
        queryOptions({
          queryKey: key,
          queryFn,
        }),
      )

      return (
        <div>
          <div data-testid="status">{result.status}</div>
          <div data-testid="fetchStatus">{result.fetchStatus}</div>
          <div data-testid="data">{result.data ?? 'undefined'}</div>
        </div>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <IsRestoringProvider value={true}>
        <Page />
      </IsRestoringProvider>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByTestId('status')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data')).toHaveTextContent('undefined')
    expect(queryFn).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByTestId('status')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data')).toHaveTextContent('undefined')
    expect(queryFn).toHaveBeenCalledTimes(0)
  })

  it('should not fetch the previous key when a hidden Activity with a changed key is revealed', async () => {
    const key = createKey()
    const queryFn = vi.fn<(filter: string) => Promise<string>>((filter) =>
      sleep(10).then(() => filter),
    )

    function Page({ filter }: { filter: string }) {
      const { data } = useQuery(
        queryOptions({
          queryKey: [...key, filter],
          queryFn: () => queryFn(filter),
        }),
      )

      return <div>data: {data}</div>
    }

    const rendered = renderWithClient(
      queryClient,
      <React.Activity mode="visible">
        <Page filter="a" />
      </React.Activity>,
    )

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: a')).toBeInTheDocument()

    rendered.rerender(
      <React.Activity mode="hidden">
        <Page filter="b" />
      </React.Activity>,
    )
    await vi.advanceTimersByTimeAsync(11)

    rendered.rerender(
      <React.Activity mode="visible">
        <Page filter="b" />
      </React.Activity>,
    )
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: b')).toBeInTheDocument()

    expect(queryFn.mock.calls).toStrictEqual([['a'], ['b']])
  })

  it('should not loop when a query with select and keepPreviousData is disabled', async () => {
    const key = createKey()

    function Page() {
      const [id, setId] = React.useState('a')
      const { data } = useQuery(
        queryOptions({
          queryKey: [...key, id],
          queryFn: () => [id],
          enabled: id !== '',
          placeholderData: placeholderData(keepPreviousData),
          select: selectData((items) => items.find((item) => item === id)),
        }),
      )

      return (
        <button onClick={() => setId('')}>{`picked: ${data ?? 'none'}`}</button>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('picked: a')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('picked: none')).toBeInTheDocument()
  })

  it('should settle as placeholder data when select maps keepPreviousData to undefined', async () => {
    const key = createKey()
    const states: Array<UseQueryResult<string | undefined>> = []

    function Page() {
      const [id, setId] = React.useState('a')
      const state = useQuery(
        queryOptions({
          queryKey: [...key, id],
          queryFn: () => [id],
          enabled: id !== '',
          placeholderData: placeholderData(keepPreviousData),
          select: selectData((items) => items.find((item) => item === id)),
        }),
      )
      states.push(state)

      return (
        <button onClick={() => setId('')}>{`status: ${state.status}`}</button>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('status: success')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button'))
    await vi.advanceTimersByTimeAsync(0)
    expect(states.at(-1)).toMatchObject({
      status: 'success',
      isPlaceholderData: true,
      data: undefined,
    })
  })
})
