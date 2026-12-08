import {
  clearQueryClient,
  getQueryData,
  placeholderData,
  select,
  setQueryData,
} from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { act, fireEvent, render } from '@testing-library/preact'
import { Suspense, startTransition, useTransition } from 'preact/compat'
import { useEffect, useRef, useState } from 'preact/hooks'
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
import {
  QueryClient,
  skipToken,
  suspenseQueryOptions,
  useQuery,
  useSuspenseQueries,
} from '..'
import { ErrorBoundary } from './ErrorBoundary'
import { renderWithClient } from './utils'
import type { UseSuspenseQueryOptions, UseSuspenseQueryResult } from '..'

describe('useSuspenseQueries', () => {
  let queryClient: QueryClient
  const onSuspend = vi.fn<() => void>()
  const onQueriesResolution = vi.fn<(result: unknown) => void>()

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    clearQueryClient(queryClient)
    onSuspend.mockClear()
    onQueriesResolution.mockClear()
    vi.useRealTimers()
  })

  function SuspenseFallback() {
    useEffect(() => {
      onSuspend()
    }, [])

    return <div>loading</div>
  }

  it('should suspend on mount', () => {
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

      useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    render(
      <Suspense fallback={<SuspenseFallback />}>
        <Page />
      </Suspense>,
    )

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

      useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    render(
      <Suspense fallback={<SuspenseFallback />}>
        <Page />
      </Suspense>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(onQueriesResolution).toHaveBeenCalledTimes(1)
    expect(onQueriesResolution).toHaveBeenLastCalledWith([1, 2])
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

      useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    render(
      <Suspense fallback={<SuspenseFallback />}>
        <Page />
      </Suspense>,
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

      useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    const { rerender } = render(
      <Suspense fallback={<SuspenseFallback />}>
        <Page queries={initQueries} />
      </Suspense>,
    )

    rerender(
      <Suspense fallback={<SuspenseFallback />}>
        <Page queries={nextQueries} />
      </Suspense>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(onSuspend).toHaveBeenCalledWith()
    // the test for onQueriesResolution is React-specific and not applicable to Preact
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

      useEffect(() => {
        onQueriesResolution(queriesResults)
      }, [queriesResults])

      return null
    }

    const { rerender } = render(
      <Suspense fallback={<SuspenseFallback />}>
        <Page queries={initQueries} />
      </Suspense>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })

    rerender(
      <Suspense fallback={<SuspenseFallback />}>
        <Page queries={nextQueries} />
      </Suspense>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(onSuspend).toHaveBeenCalledTimes(2)
    expect(onQueriesResolution).toHaveBeenCalledTimes(2)
    expect(onQueriesResolution).toHaveBeenLastCalledWith([3, 4, 5, 6])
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()

    expect(spy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30)
    expect(rendered.getByText('data')).toBeInTheDocument()

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith([
      expect.objectContaining({ data: { value: 10 } }),
      expect.objectContaining({ data: { value: 20 } }),
      expect.objectContaining({ data: { value: 30 } }),
    ])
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
        select: select((data: any) => data.name),
      }
    }

    function getAge() {
      return {
        ...getUserData(),
        select: select((data: any) => data.age),
      }
    }

    function App() {
      renderCount++
      const [{ data }, { data: data2 }] = useSuspenseQueries({
        queries: [getName(), getAge()],
      })

      useEffect(() => {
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

    renderWithClient(
      queryClient,
      <Suspense fallback={<SuspenseFallback />}>
        <App />
      </Suspense>,
    )

    await vi.advanceTimersByTimeAsync(localDuration)
    expect(onSuspend).toHaveBeenCalledWith()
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<Fallback />}>
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(20)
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
      const ref = useRef(Math.random())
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<Fallback />}>
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(20)
    expect(rendered.getByText('data: 1,2')).toBeInTheDocument()

    expect(refs).toHaveLength(2)
    expect(refs[0]).toBe(refs[1])
  })

  // this addresses the following issue:
  // https://github.com/TanStack/query/issues/6344
  it('should suspend on offline when query changes, and data should not be undefined', async () => {
    function Page({ id }: { id: number }) {
      const { data } = useQuery(
        suspenseQueryOptions({
          queryKey: [id],
          queryFn: () => sleep(10).then(() => `Data ${id}`),
        }),
      )

      // defensive guard here
      if (data === undefined) {
        throw new Error('data cannot be undefined')
      }

      return <div>{data}</div>
    }

    function TestApp() {
      const [id, setId] = useState(0)

      return (
        <>
          <button onClick={() => setId((prev) => prev + 1)}>fetch</button>
          <Suspense fallback={<div>loading</div>}>
            <Page id={id} />
          </Suspense>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <TestApp />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('Data 0')).toBeInTheDocument()

    // go offline
    document.dispatchEvent(new CustomEvent('offline'))

    fireEvent.click(rendered.getByText('fetch'))
    // Preact unmounts the new state variable at the Suspense Boundary
    // You will not have the old data once a key changes offline
    expect(rendered.getByText('loading')).toBeInTheDocument()

    // go back online
    document.dispatchEvent(new CustomEvent('online'))

    // Some assertions removed to account for the synchronous execution
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    // query should resume
    // Preact unmounts the new state variable at the Suspense Boundary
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
            // Preact's error path dereferences the thrown value (`if (e.then)`), so a
            // literal `undefined` error crashes the framework. `0` is just an arbitrary
            // falsy value that's safe to dereference (`(0).then` is `undefined`, not a
            // crash) — any falsy primitive other than `null`/`undefined` would do.
            queryFn: () => sleep(10).then(() => Promise.reject(0)),
            retry: false,
          },
        ],
      })

      return <div>data: {String(query.data)}</div>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Suspense fallback="loading">
          <Page />
        </Suspense>
      </ErrorBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should throw error when queryKey changes and new query fails', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    function Page({ fail }: { fail: boolean }) {
      const { data } = useQuery(
        suspenseQueryOptions({
          queryKey: [key, fail],
          queryFn: () =>
            sleep(10).then(() => {
              if (fail) throw new Error('Suspense Error Bingo')
              return 'data'
            }),
          retry: 0,
        }),
      )

      return <div>rendered: {data}</div>
    }

    function TestApp() {
      const [fail, setFail] = useState(false)

      return (
        <>
          <button onClick={() => setFail(true)}>trigger fail</button>
          <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
            <Suspense fallback="loading">
              <Page fail={fail} />
            </Suspense>
          </ErrorBoundary>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <TestApp />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('rendered: data')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('trigger fail'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()

    expect(consoleErrorMock.mock.calls[0]?.[1]).toStrictEqual(
      new Error('Suspense Error Bingo'),
    )
  })

  it('should keep previous data when wrapped in a transition', async () => {
    const key = createKey()

    function Page({ count, isPending }: { count: number; isPending: boolean }) {
      const { data } = useQuery(
        suspenseQueryOptions({
          queryKey: [key, count],
          queryFn: () => sleep(10).then(() => `data${count}`),
        }),
      )

      return <div>{isPending ? 'pending' : data}</div>
    }

    function TestApp() {
      const [count, setCount] = useState(0)
      const [isPending, startTransition] = useTransition()

      return (
        <>
          <button onClick={() => startTransition(() => setCount((c) => c + 1))}>
            inc
          </button>
          <Suspense fallback="loading">
            <Page count={count} isPending={isPending} />
          </Suspense>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <TestApp />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data0')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('inc'))
    // Expect no concurrent updates in Preact
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data1')).toBeInTheDocument()
  })

  it('should not request old data inside transitions (issue #6486)', async () => {
    const key = createKey()
    let queryFnCount = 0

    function App() {
      const [count, setCount] = useState(0)

      return (
        <div>
          <button onClick={() => startTransition(() => setCount(count + 1))}>
            inc
          </button>
          <Suspense fallback="loading">
            <Page count={count} />
          </Suspense>
        </div>
      )
    }

    function Page({ count }: { count: number }) {
      const { data } = useQuery(
        suspenseQueryOptions({
          queryKey: [key, count],
          queryFn: () =>
            sleep(10).then(() => {
              queryFnCount++
              return `data${count}`
            }),
        }),
      )

      return (
        <div>
          <div>{String(data)}</div>
        </div>
      )
    }

    const rendered = renderWithClient(
      queryClient,

      <App />,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data0')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('inc'))
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data1')).toBeInTheDocument()

    expect(queryFnCount).toBe(2)
  })

  it('should render placeholderData from queryClient defaults', async () => {
    const key = createKey()
    const queryClientWithPlaceholder = new QueryClient({
      defaultOptions: {
        queries: {
          placeholderData: placeholderData('preview'),
        },
      },
    })

    function Page({ count, isPending }: { count: number; isPending: boolean }) {
      const [{ data }] = useSuspenseQueries({
        queries: [
          {
            queryKey: [key, count],
            queryFn: () => sleep(10).then(() => `data${count}`),
          },
        ],
      })

      return (
        <div>
          <div>{isPending ? 'pending' : data}</div>
        </div>
      )
    }

    function TestApp() {
      const [count, setCount] = useState(0)
      const [isPending, startTransition] = useTransition()

      return (
        <>
          <button onClick={() => startTransition(() => setCount((c) => c + 1))}>
            inc
          </button>
          <Suspense fallback="loading">
            <Page count={count} isPending={isPending} />
          </Suspense>
        </>
      )
    }

    const rendered = renderWithClient(queryClientWithPlaceholder, <TestApp />)

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('preview')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('data0')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('inc'))
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('preview')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('data1')).toBeInTheDocument()
  })

  it('should show error boundary even with gcTime:0 (#7853)', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    let count = 0

    function Page() {
      useQuery(
        suspenseQueryOptions({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              count++
              throw new Error('Query failed')
            }),
          gcTime: 0,
          retry: false,
        }),
      )

      return null
    }

    function App() {
      return (
        <Suspense fallback="loading">
          <ErrorBoundary
            fallbackRender={() => {
              return <div>There was an error!</div>
            }}
          >
            <Page />
          </ErrorBoundary>
        </Suspense>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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
          <Suspense fallback="loading">
            <Component />
          </Suspense>
        )
      }

      function Component() {
        const { data } = useQuery(
          suspenseQueryOptions({
            queryKey: key,
            queryFn: () => sleep(3000).then(() => 'data'),
            gcTime: 1000,
          }),
        )

        return <div>{data}</div>
      }

      function Page2() {
        return <div>page2</div>
      }

      function App() {
        const [show, setShow] = useState(true)

        return (
          <div>
            {show ? <Page /> : <Page2 />}
            <button onClick={() => setShow(false)}>hide</button>
          </div>
        )
      }

      const rendered = renderWithClient(queryClient, <App />)

      expect(rendered.getByText('loading')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('hide'))
      expect(rendered.getByText('page2')).toBeInTheDocument()
      // wait for query to be resolved
      await vi.advanceTimersByTimeAsync(3000)
      expect(getQueryData(queryClient, key)).toBe('data')
      // wait for gc
      await vi.advanceTimersByTimeAsync(1000)
      expect(getQueryData(queryClient, key)).toBeUndefined()
    })
  })

  it('should log an error when skipToken is passed as queryFn', () => {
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
        <Suspense fallback="loading">
          <Page />
        </Suspense>
      )
    }

    renderWithClient(queryClient, <App />)

    expect(consoleErrorMock).toHaveBeenCalledWith(
      'skipToken is not allowed for useSuspenseQueries',
    )
  })

  it('should log an error when skipToken is used in development environment', () => {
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

    renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(consoleErrorMock).toHaveBeenCalledWith(
      'skipToken is not allowed for useSuspenseQueries',
    )
    process.env.NODE_ENV = envCopy
  })

  it('should not log an error when skipToken is used in production environment', () => {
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

    renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<div>loading</div>}>
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()

    // key2 resolves: suspend lifts, key1 shows cached data, key2 shows fresh data
    await vi.advanceTimersByTimeAsync(1000)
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<div>loading</div>}>
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()

    // key1 resolves: suspend lifts, key1 shows fresh data, key2 shows cached data
    await vi.advanceTimersByTimeAsync(2000)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: cached')).toBeInTheDocument()

    // key2 stale timer fires, triggering background refetch
    await vi.advanceTimersByTimeAsync(1000)

    // key2 background refetch completes: key2 updates to fresh data
    await vi.advanceTimersByTimeAsync(1000)
    expect(rendered.getByText('data1: data1')).toBeInTheDocument()
    expect(rendered.getByText('data2: data2')).toBeInTheDocument()
  })

  it('should not suspend and not refetch when all queries have fresh cached data', () => {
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<div>loading</div>}>
        <Page />
      </Suspense>,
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<div>loading</div>}>
        <Page />
      </Suspense>,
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<div>loading</div>}>
        <Page />
      </Suspense>,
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback={<div>loading</div>}>
        <Page />
      </Suspense>,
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
