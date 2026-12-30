import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryClient,
  clear,
  getQueryData,
  resetQueries,
  setQueryData,
  skipToken,
  useSuspenseQueries,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { act, fireEvent, render } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { renderWithClient, renderWithSuspense } from './utils'
import type {
  UseSuspenseQueryOptions,
  UseSuspenseQueryResult,
} from '@tanstack/react-query'

describe('useSuspenseQueries', () => {
  let queryClient: QueryClient
  const onSuspend = vi.fn<() => void>()
  const onQueriesResolution = vi.fn<(result: unknown) => void>()

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    clear(queryClient)
    onSuspend.mockClear()
    onQueriesResolution.mockClear()
    vi.useRealTimers()
  })

  function SuspenseFallback() {
    React.useEffect(() => {
      onSuspend()
    }, [])

    return <div>loading</div>
  }

  it('should suspend on mount', async () => {
    function Page() {
      const queriesResults = useSuspenseQueries(
        {
          queries: [1, 2].map((id) => ({
            queryKey: [id],
            queryFn: () => sleep(1000).then(() => id),
          })),
          combine: (results) => results.map((r) => r.data),
        },
        queryClient,
      )

      React.useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    await act(() => {
      render(
        <React.Suspense fallback={<SuspenseFallback />}>
          <Page />
        </React.Suspense>,
      )
    })

    expect(onSuspend).toHaveBeenCalledTimes(1)
  })

  it('should resolve queries', async () => {
    function Page() {
      const queriesResults = useSuspenseQueries(
        {
          queries: [1, 2].map((id) => ({
            queryKey: [id],
            queryFn: () => sleep(1000).then(() => id),
          })),
          combine: (results) => results.map((r) => r.data),
        },
        queryClient,
      )

      return <div>data: {queriesResults.join(',')}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <SuspenseFallback />,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1000))

    expect(rendered.getByText('data: 1,2')).toBeInTheDocument()
  })

  it('should start all suspense queries before suspending', async () => {
    const queryFn1 = vi.fn<() => Promise<number>>(() =>
      sleep(100).then(() => 1),
    )
    const queryFn2 = vi.fn<() => Promise<number>>(() =>
      sleep(200).then(() => 2),
    )

    function Page() {
      const results = useSuspenseQueries({
        queries: [
          { queryKey: [1], queryFn: queryFn1 },
          { queryKey: [2], queryFn: queryFn2 },
        ],
      })

      return <div>data: {results.map((result) => result.data).join(',')}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    expect(queryFn1).toHaveBeenCalledTimes(1)
    expect(queryFn2).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(rendered.getByText('loading')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(rendered.getByText('data: 1,2')).toBeInTheDocument()
  })

  describe('when a mounted list changes in a transition', () => {
    function renderList(initialIds: Array<string>) {
      const key = createKey()
      const seen: Array<unknown> = []
      let setIds: (ids: Array<string>) => void
      for (const id of initialIds) {
        setQueryData(queryClient, [key, id], id)
      }

      function Page() {
        const [ids, setState] = React.useState(initialIds)
        setIds = setState
        const data = useSuspenseQueries({
          queries: ids.map((id) => ({
            queryKey: [key, id],
            queryFn: () => sleep(id === 'slow' ? 100 : 10).then(() => id),
          })),
        }).map((result) => result.data)
        seen.push(...data)
        return <div>data: {data.map(String).join()}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <React.Suspense fallback={<SuspenseFallback />}>
          <Page />
        </React.Suspense>,
      )
      const changeIds = (ids: Array<string>) =>
        act(async () => React.startTransition(() => setIds(ids)))
      return { rendered, seen, changeIds }
    }

    it('should wait for the new query every time', async () => {
      const { rendered, seen, changeIds } = renderList(['a'])

      await changeIds(['b'])
      await act(() => vi.advanceTimersByTimeAsync(10))
      expect(rendered.getByText('data: b')).toBeInTheDocument()

      await changeIds(['c'])
      await act(() => vi.advanceTimersByTimeAsync(10))
      expect(rendered.getByText('data: c')).toBeInTheDocument()
      expect(seen).not.toContain(undefined)
    })

    it('should not wait for a query that is removed again', async () => {
      const { rendered, changeIds } = renderList(['a'])

      await changeIds(['b', 'slow'])
      await changeIds(['b'])
      await act(() => vi.advanceTimersByTimeAsync(10))

      expect(rendered.getByText('data: b')).toBeInTheDocument()
    })
  })

  it('should not suspend on queries that other components have loaded', async () => {
    const key = createKey()
    const getQuery = (id: string) => ({
      queryKey: [key, id],
      queryFn: () => sleep(10).then(() => id),
    })

    function One({ id }: { id: string }) {
      return <div>{useSuspenseQuery(getQuery(id)).data}</div>
    }

    function Both() {
      const results = useSuspenseQueries({
        queries: [getQuery('a'), getQuery('b')],
      })
      return <div>{results.map((result) => result.data).join()}</div>
    }

    function App() {
      const [show, setShow] = React.useState(false)
      return (
        <>
          <button onClick={() => setShow(true)}>show</button>
          <React.Suspense fallback="loading">
            <One id="a" />
          </React.Suspense>
          <React.Suspense fallback="loading">
            <One id="b" />
          </React.Suspense>
          <React.Suspense fallback={<SuspenseFallback />}>
            {show && <Both />}
          </React.Suspense>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)
    await act(() => vi.advanceTimersByTimeAsync(10))
    await act(async () => {
      fireEvent.click(rendered.getByRole('button', { name: 'show' }))
    })

    expect(rendered.getByText('a,b')).toBeInTheDocument()
    expect(onSuspend).not.toHaveBeenCalled()
  })

  it('should not suspend on mount if query has been already fetched', () => {
    const key = createKey()
    const queryFn = () => sleep(1000).then(() => 1)

    setQueryData(queryClient, key, queryFn)

    function Page() {
      const queriesResults = useSuspenseQueries(
        {
          queries: [{ queryKey: key, queryFn }],
          combine: (results) => results.map((r) => r.data),
        },
        queryClient,
      )

      React.useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    render(
      <React.Suspense fallback={<SuspenseFallback />}>
        <Page />
      </React.Suspense>,
    )

    expect(onSuspend).not.toHaveBeenCalled()
  })

  it('should not break suspense when queries change without resolving', async () => {
    const initQueries = [1, 2].map((id) => ({
      queryKey: [id],
      queryFn: () => sleep(1000).then(() => id),
    }))
    const nextQueries = [3, 4, 5, 6].map((id) => ({
      queryKey: [id],
      queryFn: () => sleep(1000).then(() => id),
    }))

    function Page({
      queries,
    }: {
      queries: Array<UseSuspenseQueryOptions<number>>
    }) {
      const queriesResults = useSuspenseQueries(
        {
          queries,
          combine: (results) => results.map((r) => r.data),
        },
        queryClient,
      )

      return <div>data: {queriesResults.join(',')}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page queries={initQueries} />,
      <SuspenseFallback />,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()

    await act(() => {
      rendered.rerender(
        <React.Suspense fallback={<SuspenseFallback />}>
          <Page queries={nextQueries} />
        </React.Suspense>,
      )
    })

    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(onSuspend).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('data: 3,4,5,6')).toBeInTheDocument()
  })

  it('should suspend only once per queries change', async () => {
    const initQueries = [1, 2].map((id) => ({
      queryKey: [id],
      queryFn: () => sleep(1000).then(() => id),
    }))
    const nextQueries = [3, 4, 5, 6].map((id) => ({
      queryKey: [id],
      queryFn: () => sleep(1000).then(() => id),
    }))

    function Page({
      queries,
    }: {
      queries: Array<UseSuspenseQueryOptions<number>>
    }) {
      const queriesResults = useSuspenseQueries(
        {
          queries,
          combine: (results) => results.map((r) => r.data),
        },
        queryClient,
      )

      return <div>data: {queriesResults.join(',')}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page queries={initQueries} />,
      <SuspenseFallback />,
    )

    await act(() => vi.advanceTimersByTimeAsync(1000))

    expect(rendered.getByText('data: 1,2')).toBeInTheDocument()

    await act(() => {
      rendered.rerender(
        <React.Suspense fallback={<SuspenseFallback />}>
          <Page queries={nextQueries} />
        </React.Suspense>,
      )
    })

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(onSuspend).toHaveBeenCalledTimes(2)
    expect(rendered.getByText('data: 3,4,5,6')).toBeInTheDocument()
  })

  it('should only call combine after resolving', async () => {
    const spy =
      vi.fn<
        (
          result: Array<UseSuspenseQueryResult<{ value: number }, Error>>,
        ) => void
      >()
    const key = createKey()

    function Page() {
      const data = useSuspenseQueries({
        queries: [1, 2, 3].map((value) => ({
          queryKey: [...key, { value }],
          queryFn: () => sleep(value * 10).then(() => ({ value: value * 10 })),
        })),
        combine: (result) => {
          spy(result)
          return 'data'
        },
      })

      return <h1>{data}</h1>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()

    expect(spy).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(30))
    expect(rendered.getByText('data')).toBeInTheDocument()

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith([
      expect.objectContaining({ data: { value: 10 } }),
      expect.objectContaining({ data: { value: 20 } }),
      expect.objectContaining({ data: { value: 30 } }),
    ])
  })

  it('should not call combine while reset queries are pending again', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()
    let shouldError = false

    function Page() {
      const data = useSuspenseQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () =>
              sleep(10).then(() => {
                if (shouldError) {
                  throw new Error('Suspense Error Bingo')
                }

                return 'data'
              }),
            retry: false,
          },
        ],
        combine: (result) => result.map((query) => query.data.toUpperCase()),
      })

      return (
        <div>
          <button
            onClick={() => void resetQueries(queryClient, { queryKey: key })}
          >
            reset
          </button>
          <div>data: {data.join(',')}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: DATA')).toBeInTheDocument()

    shouldError = true

    await act(async () => {
      fireEvent.click(rendered.getByText('reset'))
      await vi.advanceTimersByTimeAsync(0)
    })

    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()

    expect(consoleErrorMock.mock.calls[0]?.[1]).toStrictEqual(
      new Error('Suspense Error Bingo'),
    )
  })

  it('should handle duplicate query keys without infinite loops', async () => {
    const key = createKey()
    const localDuration = 10
    let renderCount = 0

    function getUserData() {
      return {
        queryKey: key,
        queryFn: () =>
          sleep(localDuration).then(() => ({ name: 'John Doe', age: 50 })),
      }
    }

    function getName() {
      return {
        ...getUserData(),
        select: (data: any) => data.name,
      }
    }

    function getAge() {
      return {
        ...getUserData(),
        select: (data: any) => data.age,
      }
    }

    function App() {
      renderCount++
      const [{ data }, { data: data2 }] = useSuspenseQueries({
        queries: [getName(), getAge()],
      })

      React.useEffect(() => {
        onQueriesResolution({ data, data2 })
      }, [data, data2])

      return (
        <div>
          <h1>Data</h1>
          {JSON.stringify({ data }, null, 2)}
          {JSON.stringify({ data2 }, null, 2)}
        </div>
      )
    }

    await renderWithSuspense(queryClient, <App />, <SuspenseFallback />)

    await act(() => vi.advanceTimersByTimeAsync(localDuration))
    expect(onSuspend).toHaveBeenCalledTimes(1)
    expect(onQueriesResolution).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(onQueriesResolution).toHaveBeenCalledTimes(1)
    expect(onQueriesResolution).toHaveBeenLastCalledWith({
      data: 'John Doe',
      data2: 50,
    })

    // With the infinite loop bug, renderCount would be very high (e.g. > 100)
    // Without bug, it should be small (initial suspend + resolution = 2-3)
    expect(renderCount).toBeLessThan(10)
  })

  it('should suspend all queries in parallel', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const results: Array<string> = []

    function Fallback() {
      results.push('loading')
      return <div>loading</div>
    }

    function Page() {
      const result = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () =>
              sleep(10).then(() => {
                results.push('1')
                return '1'
              }),
          },
          {
            queryKey: key2,
            queryFn: () =>
              sleep(20).then(() => {
                results.push('2')
                return '2'
              }),
          },
        ],
      })

      return (
        <div>
          <h1>data: {result.map((item) => item.data ?? 'null').join(',')}</h1>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <Fallback />,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(20))
    expect(rendered.getByText('data: 1,2')).toBeInTheDocument()

    expect(results).toStrictEqual(['loading', '1', '2'])
  })

  it('should not unmount before all promises fetched', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const results: Array<string> = []
    const refs: Array<number> = []

    function Fallback() {
      results.push('loading')
      return <div>loading</div>
    }

    function Page() {
      const ref = React.useRef(Math.random())
      const result = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () =>
              sleep(10).then(() => {
                refs.push(ref.current)
                results.push('1')
                return '1'
              }),
          },
          {
            queryKey: key2,
            queryFn: () =>
              sleep(20).then(() => {
                refs.push(ref.current)
                results.push('2')
                return '2'
              }),
          },
        ],
      })

      return (
        <div>
          <h1>data: {result.map((item) => item.data ?? 'null').join(',')}</h1>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <Fallback />,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(20))
    expect(rendered.getByText('data: 1,2')).toBeInTheDocument()

    expect(refs).toHaveLength(2)
    expect(refs[0]).toBe(refs[1])
  })

  // this addresses the following issue:
  // https://github.com/TanStack/query/issues/6344
  it('should suspend on offline when query changes, and data should not be undefined', async () => {
    function Page() {
      const [id, setId] = React.useState(0)

      const { data } = useSuspenseQuery({
        queryKey: [id],
        queryFn: () => sleep(10).then(() => `Data ${id}`),
      })

      // defensive guard here
      if (data === undefined) {
        throw new Error('data cannot be undefined')
      }

      return (
        <>
          <div>{data}</div>
          <button onClick={() => setId(id + 1)}>fetch</button>
        </>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('Data 0')).toBeInTheDocument()

    // go offline
    document.dispatchEvent(new CustomEvent('offline'))

    await act(() => {
      fireEvent.click(rendered.getByText('fetch'))
    })
    expect(rendered.getByText('Data 0')).toBeInTheDocument()

    // go back online
    document.dispatchEvent(new CustomEvent('online'))

    await act(() => {
      fireEvent.click(rendered.getByText('fetch'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    // query should resume
    expect(rendered.getByText('Data 1')).toBeInTheDocument()
  })

  it('should throw error when a queryFn rejects with a falsy error', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const [query] = useSuspenseQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => sleep(10).then(() => Promise.reject()),
            retry: false,
          },
        ],
      })

      return <div>data: {String(query.data)}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should throw error when queryKey changes and new query fails', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const [fail, setFail] = React.useState(false)
      const { data } = useSuspenseQuery({
        queryKey: [key, fail],
        queryFn: () =>
          sleep(10).then(() => {
            if (fail) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retry: 0,
      })

      return (
        <div>
          <button onClick={() => setFail(true)}>trigger fail</button>
          <div>rendered: {data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered: data')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('trigger fail'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()

    expect(consoleErrorMock.mock.calls[0]?.[1]).toStrictEqual(
      new Error('Suspense Error Bingo'),
    )
  })

  it('keeps the current selection active while a query change is suspended', async () => {
    const key = createKey()
    const extraKey = createKey()
    setQueryData(queryClient, key, 'First')

    function Page() {
      const [expanded, setExpanded] = React.useState(false)
      const combined = useSuspenseQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => Promise.resolve('First'),
            staleTime: Infinity,
            select: (data: string) =>
              expanded ? data.toUpperCase() : data.toLowerCase(),
          },
          ...(expanded
            ? [
                {
                  queryKey: extraKey,
                  queryFn: () => sleep(50).then(() => 'extra'),
                },
              ]
            : []),
        ],
        combine: (results) => results.map((result) => result.data).join('|'),
      })
      return (
        <button onClick={() => React.startTransition(() => setExpanded(true))}>
          {combined}
        </button>
      )
    }

    const rendered = renderWithClient(
      queryClient,
      <React.StrictMode>
        <React.Suspense fallback="loading">
          <Page />
        </React.Suspense>
      </React.StrictMode>,
    )
    fireEvent.click(rendered.getByRole('button'))
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(rendered.getByText('first')).toBeInTheDocument()
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: extraKey })!
        .getObserversCount(),
    ).toBe(0)

    act(() => {
      setQueryData(queryClient, key, 'Second')
    })
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(rendered.getByText('second')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(rendered.getByText('SECOND|extra')).toBeInTheDocument()
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: extraKey })!
        .getObserversCount(),
    ).toBe(1)
  })

  it('should keep previous data when wrapped in a transition', async () => {
    const key = createKey()

    function Page() {
      const [count, setCount] = React.useState(0)
      const [isPending, startTransition] = React.useTransition()
      const { data } = useSuspenseQuery({
        queryKey: [key, count],
        queryFn: () => sleep(10).then(() => 'data' + count),
      })

      return (
        <div>
          <button onClick={() => startTransition(() => setCount(count + 1))}>
            inc
          </button>

          <div>{isPending ? 'pending' : data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data0')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('inc'))
    })
    expect(rendered.getByText('pending')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data1')).toBeInTheDocument()
  })

  it('should not request old data inside transitions (issue #6486)', async () => {
    const key = createKey()
    let queryFnCount = 0

    function App() {
      const [count, setCount] = React.useState(0)

      return (
        <div>
          <button
            onClick={() => React.startTransition(() => setCount(count + 1))}
          >
            inc
          </button>
          <React.Suspense fallback="loading">
            <Page count={count} />
          </React.Suspense>
        </div>
      )
    }

    function Page({ count }: { count: number }) {
      const { data } = useSuspenseQuery({
        queryKey: [key, count],
        queryFn: () =>
          sleep(10).then(() => {
            queryFnCount++
            return 'data' + count
          }),
      })

      return (
        <div>
          <div>{String(data)}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,

      <App />,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data0')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('inc'))
    })
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data1')).toBeInTheDocument()

    expect(queryFnCount).toBe(2)
  })

  it('should use queryClient placeholderData config', async () => {
    const key = createKey()
    const queryClientWithPlaceholder = new QueryClient({
      defaultOptions: {
        queries: {
          placeholderData: 'placeholder',
        },
      },
    })
    const queryFn1 = vi.fn<(count: number) => Promise<string>>(
      (count: number) => sleep(10).then(() => 'data1-' + count),
    )
    const queryFn2 = vi.fn<(count: number) => Promise<string>>(
      (count: number) => sleep(10).then(() => 'data2-' + count),
    )

    function Page() {
      const [count, setCount] = React.useState(0)
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: [...key, 1, count],
            queryFn: () => queryFn1(count),
          },
          {
            queryKey: [...key, 2, count],
            queryFn: () => queryFn2(count),
          },
        ],
      })

      return (
        <div>
          <button
            onClick={() =>
              React.startTransition(() => setCount((value) => value + 1))
            }
          >
            inc
          </button>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
          <div>
            placeholder: {String(result1.isPlaceholderData)},
            {String(result2.isPlaceholderData)}
          </div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClientWithPlaceholder,
      <Page />,
    )

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data1: placeholder')).toBeInTheDocument()
    expect(rendered.getByText('data2: placeholder')).toBeInTheDocument()
    expect(rendered.getByText('placeholder: true,true')).toBeInTheDocument()
    expect(queryFn1).toHaveBeenCalledTimes(1)
    expect(queryFn2).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data1: data1-0')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2-0')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('inc'))
    })
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data1: placeholder')).toBeInTheDocument()
    expect(rendered.getByText('data2: placeholder')).toBeInTheDocument()
    expect(queryFn1).toHaveBeenCalledTimes(2)
    expect(queryFn2).toHaveBeenCalledTimes(2)

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data1: data1-1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2-1')).toBeInTheDocument()
    expect(rendered.getByText('placeholder: false,false')).toBeInTheDocument()
  })

  it('should start placeholder and pending queries before suspending', async () => {
    const key = createKey()
    const placeholderQueryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data1'),
    )
    const pendingQueryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data2'),
    )
    const fallback = vi.fn<() => React.JSX.Element>(() => <div>loading</div>)

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: [...key, 1],
            queryFn: placeholderQueryFn,
            placeholderData: 'placeholder',
          },
          { queryKey: [...key, 2], queryFn: pendingQueryFn },
        ],
      })

      return (
        <div>
          {result1.data},{result2.data}
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      React.createElement(fallback),
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    expect(fallback).toHaveBeenCalledTimes(1)
    expect(placeholderQueryFn).toHaveBeenCalledTimes(1)
    expect(pendingQueryFn).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data1,data2')).toBeInTheDocument()
    expect(fallback).toHaveBeenCalledTimes(1)
    expect(placeholderQueryFn).toHaveBeenCalledTimes(1)
    expect(pendingQueryFn).toHaveBeenCalledTimes(1)
  })

  it('should use placeholderData with useDeferredValue', async () => {
    const key = createKey()
    const queryFn = vi.fn<(count: number) => Promise<string>>((count: number) =>
      sleep(10).then(() => 'data' + count),
    )

    function Page() {
      const [count, setCount] = React.useState(0)
      const deferredCount = React.useDeferredValue(count)
      const [result] = useSuspenseQueries({
        queries: [
          {
            queryKey: [...key, deferredCount],
            queryFn: () => queryFn(deferredCount),
            placeholderData: 'placeholder',
          },
        ],
      })

      return (
        <div>
          <button onClick={() => setCount((value) => value + 1)}>inc</button>
          <div>data: {result.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('data: placeholder')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: data0')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('inc'))
    })

    expect(rendered.getByText('data: placeholder')).toBeInTheDocument()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(2)

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: data1')).toBeInTheDocument()
  })

  it('should show error boundary even with gcTime:0 (#7853)', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    let count = 0

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => {
            count++
            throw new Error('Query failed')
          }),
        gcTime: 0,
        retry: false,
      })

      return null
    }

    function App() {
      return (
        <React.Suspense fallback="loading">
          <ErrorBoundary
            fallbackRender={() => {
              return <div>There was an error!</div>
            }}
          >
            <Page />
          </ErrorBoundary>
        </React.Suspense>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('There was an error!')).toBeInTheDocument()

    expect(count).toBe(1)
  })

  describe('gc (with fake timers)', () => {
    beforeAll(() => {
      vi.useFakeTimers()
    })

    afterAll(() => {
      vi.useRealTimers()
    })

    it('should gc when unmounted while fetching with low gcTime (#8159)', async () => {
      const key = createKey()

      function Page() {
        return (
          <React.Suspense fallback="loading">
            <Component />
          </React.Suspense>
        )
      }

      function Component() {
        const { data } = useSuspenseQuery({
          queryKey: key,
          queryFn: () => sleep(3000).then(() => 'data'),
          gcTime: 1000,
        })

        return <div>{data}</div>
      }

      function Page2() {
        return <div>page2</div>
      }

      function App() {
        const [show, setShow] = React.useState(true)

        return (
          <div>
            {show ? <Page /> : <Page2 />}
            <button onClick={() => setShow(false)}>hide</button>
          </div>
        )
      }

      const rendered = await renderWithSuspense(queryClient, <App />)

      expect(rendered.getByText('loading')).toBeInTheDocument()

      await act(() => {
        fireEvent.click(rendered.getByText('hide'))
      })
      expect(rendered.getByText('page2')).toBeInTheDocument()
      // wait for query to be resolved
      await vi.advanceTimersByTimeAsync(3000)
      expect(getQueryData(queryClient, key)).toBe('data')
      // wait for gc
      await vi.advanceTimersByTimeAsync(1000)
      expect(getQueryData(queryClient, key)).toBeUndefined()
    })
  })

  it('should log an error when skipToken is passed as queryFn', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {})
    const key = createKey()

    function Page() {
      useSuspenseQueries({
        queries: [
          {
            queryKey: key,
            // @ts-expect-error
            queryFn: Math.random() >= 0 ? skipToken : () => Promise.resolve(5),
          },
        ],
      })

      return null
    }

    function App() {
      return (
        <React.Suspense fallback="loading">
          <Page />
        </React.Suspense>
      )
    }

    await renderWithSuspense(queryClient, <App />)

    expect(consoleErrorMock).toHaveBeenCalledWith(
      'skipToken is not allowed for useSuspenseQueries',
    )
  })

  it('should log an error when skipToken is used in development environment', async () => {
    const envCopy = process.env.NODE_ENV
    process.env.NODE_ENV = 'development'

    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      useSuspenseQueries({
        queries: [
          {
            queryKey: key,
            queryFn: skipToken as any,
          },
        ],
      })

      return null
    }

    await renderWithSuspense(queryClient, <Page />)

    expect(consoleErrorMock).toHaveBeenCalledWith(
      'skipToken is not allowed for useSuspenseQueries',
    )
    process.env.NODE_ENV = envCopy
  })

  it('should not log an error when skipToken is used in production environment', async () => {
    const envCopy = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'

    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      useSuspenseQueries({
        queries: [
          {
            queryKey: key,
            queryFn: skipToken as any,
          },
        ],
      })

      return null
    }

    await renderWithSuspense(queryClient, <Page />)

    expect(consoleErrorMock).not.toHaveBeenCalled()
    process.env.NODE_ENV = envCopy
  })

  it('should only suspend queries that are pending when the slower query already has data', async () => {
    const key1 = createKey()
    const key2 = createKey()

    setQueryData(queryClient, key1, 'cached')

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(2000).then(() => 'data1'),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(1000).then(() => 'data2'),
          },
        ],
      })

      return (
        <div>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()

    // key2 resolves: suspend lifts, key1 shows cached data, key2 shows fresh data
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(rendered.getByText('data1: cached')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()

    // key1 stale timer fires, triggering background refetch
    await vi.advanceTimersByTimeAsync(1000)

    // key1 background refetch completes: key1 updates to fresh data
    await vi.advanceTimersByTimeAsync(2000)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()
  })

  it('should only suspend queries that are pending when the faster query already has data', async () => {
    const key1 = createKey()
    const key2 = createKey()

    setQueryData(queryClient, key2, 'cached')

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(2000).then(() => 'data1'),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(1000).then(() => 'data2'),
          },
        ],
      })

      return (
        <div>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()

    // key1 resolves: suspend lifts, key1 shows fresh data, key2 shows cached data
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached')).toBeInTheDocument()

    // key2 stale timer fires, triggering background refetch
    await vi.advanceTimersByTimeAsync(1000)

    // key2 background refetch completes: key2 updates to fresh data
    await vi.advanceTimersByTimeAsync(1000)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()
  })

  it('should not suspend and not refetch when all queries have fresh cached data', async () => {
    const key1 = createKey()
    const key2 = createKey()

    setQueryData(queryClient, key1, 'cached1')
    setQueryData(queryClient, key2, 'cached2')

    const queryFn1 = vi.fn<() => Promise<string>>(() =>
      sleep(20).then(() => 'data1'),
    )
    const queryFn2 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data2'),
    )

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: queryFn1,
          },
          {
            queryKey: key2,
            queryFn: queryFn2,
          },
        ],
      })

      return (
        <div>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    // No suspend, fresh cached data shown immediately
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached2')).toBeInTheDocument()

    // No background refetch because data is still fresh (within staleTime)
    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
  })

  it('should not suspend and only refetch the stale query when one query has fresh and the other has stale cached data', async () => {
    const key1 = createKey()
    const key2 = createKey()

    setQueryData(queryClient, key1, 'cached1')
    setQueryData(queryClient, key2, 'cached2')

    // Advance past staleTime (min 1000ms in suspense) so key2 becomes stale before mount
    vi.advanceTimersByTime(1000)

    // Make key1 fresh again by resetting its data
    setQueryData(queryClient, key1, 'cached1')

    const queryFn1 = vi.fn<() => Promise<string>>(() =>
      sleep(20).then(() => 'data1'),
    )

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: queryFn1,
          },
          {
            queryKey: key2,
            queryFn: () => sleep(10).then(() => 'data2'),
          },
        ],
      })

      return (
        <div>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    // No suspend, cached data shown immediately
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached2')).toBeInTheDocument()

    // key1 is fresh, no refetch
    expect(queryFn1).toHaveBeenCalledTimes(0)

    // key2 background refetch completes
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()

    // key1 is still fresh, no refetch triggered
    expect(queryFn1).toHaveBeenCalledTimes(0)

    // after key2 refetch completes, key1 is still fresh with no refetch triggered
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()
    expect(queryFn1).toHaveBeenCalledTimes(0)
  })

  it('should not suspend and only refetch the stale query when one query has stale and the other has fresh cached data', async () => {
    const key1 = createKey()
    const key2 = createKey()

    setQueryData(queryClient, key1, 'cached1')
    setQueryData(queryClient, key2, 'cached2')

    // Advance past staleTime (min 1000ms in suspense) so key1 becomes stale before mount
    vi.advanceTimersByTime(1000)

    // Make key2 fresh again by resetting its data
    setQueryData(queryClient, key2, 'cached2')

    const queryFn2 = vi.fn<() => Promise<string>>(() =>
      sleep(20).then(() => 'data2'),
    )

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 'data1'),
          },
          {
            queryKey: key2,
            queryFn: queryFn2,
          },
        ],
      })

      return (
        <div>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    // No suspend, cached data shown immediately
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached2')).toBeInTheDocument()

    // key2 is fresh, no refetch
    expect(queryFn2).toHaveBeenCalledTimes(0)

    // key1 background refetch completes
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached2')).toBeInTheDocument()

    // key2 is still fresh, no refetch triggered
    expect(queryFn2).toHaveBeenCalledTimes(0)

    // after key1 refetch completes, key2 is still fresh with no refetch triggered
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached2')).toBeInTheDocument()
    expect(queryFn2).toHaveBeenCalledTimes(0)
  })

  it('should not suspend but refetch when all queries have stale cached data', async () => {
    const key1 = createKey()
    const key2 = createKey()

    setQueryData(queryClient, key1, 'cached1')
    setQueryData(queryClient, key2, 'cached2')

    // Advance past staleTime (min 1000ms in suspense) so data becomes stale before mount
    vi.advanceTimersByTime(1000)

    function Page() {
      const [result1, result2] = useSuspenseQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(20).then(() => 'data1'),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(10).then(() => 'data2'),
          },
        ],
      })

      return (
        <div>
          <div>data1: {result1.data}</div>
          <div>data2: {result2.data}</div>
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <Page />,
      <div>loading</div>,
    )

    // No suspend, stale cached data shown immediately with background refetch started
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached2')).toBeInTheDocument()

    // key2 background refetch completes
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data1: cached1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()

    // key1 background refetch completes
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()
  })
})
