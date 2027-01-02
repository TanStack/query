import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryCache,
  QueryClient,
  QueryErrorResetBoundary,
  keepPreviousData,
  queryOptions,
  skipToken,
  streamedQuery,
  useQueryErrorResetBoundary,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { act, fireEvent } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithSuspense } from './utils'
import type {
  InfiniteData,
  UseSuspenseInfiniteQueryResult,
  UseSuspenseQueryResult,
} from '@tanstack/react-query'

describe('useSuspenseQuery', () => {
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

  it('should render the correct amount of times in Suspense mode', async () => {
    const key = createKey()
    const states: Array<UseSuspenseQueryResult<number>> = []

    let count = 0
    let renders = 0

    function Page() {
      renders++

      const [stateKey, setStateKey] = React.useState(key)

      const state = useSuspenseQuery({
        queryKey: stateKey,
        queryFn: () => sleep(10).then(() => ++count),
      })

      states.push(state)

      return (
        <div>
          <button
            aria-label="toggle"
            onClick={() => setStateKey(createKey())}
          />
          data: {String(state.data)}
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    await act(() => fireEvent.click(rendered.getByLabelText('toggle')))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: 2')).toBeInTheDocument()

    expect(renders).toBe(6)
    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: 1, status: 'success' })
    expect(states[1]).toMatchObject({ data: 2, status: 'success' })
  })

  it('should not create uncached promises for multiple queries in a transition', async () => {
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Item({ id, count }: { id: number; count: number }) {
      const { data } = useSuspenseQuery({
        queryKey: [key, id, count],
        queryFn: () => sleep(10).then(() => `data-${id}-${count}`),
      })

      return <div>{data}</div>
    }

    function Page() {
      const [count, setCount] = React.useState(0)

      return (
        <>
          <button
            onClick={() => React.startTransition(() => setCount(count + 1))}
          >
            next
          </button>
          <Item id={1} count={count} />
          <Item id={2} count={count} />
        </>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data-1-0')).toBeInTheDocument()
    expect(rendered.getByText('data-2-0')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('next'))
    })
    await act(() => vi.advanceTimersByTimeAsync(10))

    expect(rendered.getByText('data-1-1')).toBeInTheDocument()
    expect(rendered.getByText('data-2-1')).toBeInTheDocument()
    expect(
      consoleMock.mock.calls.some((call) =>
        call.some(
          (value) =>
            typeof value === 'string' && value.includes('uncached promise'),
        ),
      ),
    ).toBe(false)

    consoleMock.mockRestore()
  })

  it('should not warn when a suspense promise settles before a replay', async () => {
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const [id, setId] = React.useState(0)
      const { data } = useSuspenseQuery({
        queryKey: [key, id],
        queryFn: () => Promise.resolve(id),
      })

      return (
        <>
          <button onClick={() => React.startTransition(() => setId(1))}>
            next
          </button>
          <div>data: {data}</div>
        </>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    await act(() => {
      fireEvent.click(rendered.getByText('next'))
    })

    expect(rendered.getByText('data: 1')).toBeInTheDocument()
    expect(
      consoleMock.mock.calls.some((call) =>
        call.some(
          (value) =>
            typeof value === 'string' && value.includes('uncached promise'),
        ),
      ),
    ).toBe(false)

    consoleMock.mockRestore()
  })

  it('should not warn when two queries of a component settle at once', async () => {
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      const [id, setId] = React.useState(0)
      const first = useSuspenseQuery({
        queryKey: [key, 'first', id],
        queryFn: () => Promise.resolve('first'),
      })
      const second = useSuspenseQuery({
        queryKey: [key, 'second', id],
        queryFn: () => Promise.resolve('second'),
      })

      return (
        <button onClick={() => setId(id + 1)}>
          {first.data} {second.data} {id}
        </button>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    await act(() => {
      fireEvent.click(rendered.getByText('first second 0'))
    })

    expect(rendered.getByText('first second 1')).toBeInTheDocument()
    expect(
      consoleMock.mock.calls.some((call) =>
        call.some(
          (value) =>
            typeof value === 'string' && value.includes('uncached promise'),
        ),
      ),
    ).toBe(false)

    consoleMock.mockRestore()
  })

  it('should return the correct states for a successful infinite query', async () => {
    const key = createKey()
    const states: Array<UseSuspenseInfiniteQueryResult<InfiniteData<number>>> =
      []

    function Page() {
      const [multiplier, setMultiplier] = React.useState(1)
      const state = useSuspenseInfiniteQuery({
        queryKey: [`${key}_${multiplier}`],
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => pageParam * multiplier),
        initialPageParam: 1,
        getNextPageParam: (lastPage) => lastPage + 1,
      })

      states.push(state)

      return (
        <div>
          <button onClick={() => setMultiplier(2)}>next</button>
          data: {state.data?.pages.join(',')}
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    expect(states).toHaveLength(1)
    expect(states[0]).toMatchObject({
      data: { pages: [1], pageParams: [1] },
      status: 'success',
    })

    await act(() => {
      fireEvent.click(rendered.getByText('next'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: 2')).toBeInTheDocument()

    expect(states).toHaveLength(2)
    expect(states[1]).toMatchObject({
      data: { pages: [2], pageParams: [1] },
      status: 'success',
    })
  })

  it('should not call the queryFn twice when used in Suspense mode', async () => {
    const key = createKey()

    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data'),
    )

    function Page() {
      useSuspenseQuery({ queryKey: [key], queryFn })

      return <>rendered</>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should remove query instance when component unmounted', async () => {
    const key = createKey()

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
      })

      return <>rendered</>
    }

    function App() {
      const [show, setShow] = React.useState(false)

      return (
        <>
          <React.Suspense fallback="loading">{show && <Page />}</React.Suspense>
          <button
            aria-label="toggle"
            onClick={() => setShow((prev) => !prev)}
          />
        </>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.queryByText('rendered')).not.toBeInTheDocument()
    expect(queryCache.find({ queryKey: key })).toBeUndefined()

    await act(() => {
      fireEvent.click(rendered.getByLabelText('toggle'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    expect(queryCache.find({ queryKey: key })?.getObserversCount()).toBe(1)

    await act(() => {
      fireEvent.click(rendered.getByLabelText('toggle'))
    })
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.queryByText('rendered')).not.toBeInTheDocument()
    expect(queryCache.find({ queryKey: key })?.getObserversCount()).toBe(0)
  })

  // https://github.com/tannerlinsley/react-query/issues/468
  it('should reset error state if new component instances are mounted', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    let succeed = false

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retryDelay: 10,
      })

      return <div>rendered</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <ErrorBoundary
            onReset={reset}
            fallbackRender={({ resetErrorBoundary }) => (
              <div>
                <div>error boundary</div>
                <button
                  onClick={() => {
                    succeed = true
                    resetErrorBoundary()
                  }}
                >
                  retry
                </button>
              </div>
            )}
          >
            <Page />
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(70))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('retry'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    expect(consoleErrorMock.mock.calls[0]?.[1]).toStrictEqual(
      new Error('Suspense Error Bingo'),
    )
  })

  it('should retry fetch if the reset error boundary has been reset', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    let succeed = false

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retry: false,
      })
      return <div>rendered</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <ErrorBoundary
            onReset={reset}
            fallbackRender={({ resetErrorBoundary }) => (
              <div>
                <div>error boundary</div>
                <button
                  onClick={() => {
                    resetErrorBoundary()
                  }}
                >
                  retry
                </button>
              </div>
            )}
          >
            <Page />
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('retry'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    succeed = true

    await act(() => {
      fireEvent.click(rendered.getByText('retry'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()
  })

  it('should set staleTime when having passed a function', async () => {
    const key = createKey()
    let count = 0

    function Component() {
      const result = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ++count),
        staleTime: () => 60 * 1000,
      })
      return (
        <div>
          <span>data: {result.data}</span>
        </div>
      )
    }

    function Page() {
      return (
        <React.Suspense fallback="loading">
          <Component />
        </React.Suspense>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    expect(
      queryClient.getQueryCache().find({ queryKey: key })?.observers[0]?.options
        .staleTime,
    ).toBeTypeOf('function')
  })

  it('should not update the options of the observer when nothing changed', async () => {
    const options = queryOptions({
      queryKey: createKey(),
      queryFn: () => 'data',
      staleTime: 2000,
    })
    const events: Array<string> = []

    function Page() {
      return <div>{useSuspenseQuery(options).data}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)
    expect(rendered.getByText('data')).toBeInTheDocument()

    queryCache.subscribe((event) => events.push(event.type))
    rendered.rerender(
      <React.Suspense fallback="loading">
        <Page />
      </React.Suspense>,
    )

    expect(events).toStrictEqual([])
  })

  it('should suspend when switching to a new query', async () => {
    const key1 = createKey()
    const key2 = createKey()

    function Component(props: { queryKey: Array<string> }) {
      const result = useSuspenseQuery({
        queryKey: props.queryKey,
        queryFn: () => sleep(10).then(() => props.queryKey),
        retry: false,
      })
      return <div>data: {result.data}</div>
    }

    function Page() {
      const [key, setKey] = React.useState(key1)
      return (
        <div>
          <button
            onClick={() => {
              setKey(key2)
            }}
          >
            switch
          </button>
          <React.Suspense fallback="loading">
            <Component queryKey={key} />
          </React.Suspense>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText(`data: ${key1}`)).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('switch'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText(`data: ${key2}`)).toBeInTheDocument()
  })

  it('should retry fetch if the reset error boundary has been reset with global hook', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    let succeed = false

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retry: false,
      })
      return <div>rendered</div>
    }

    function App() {
      const { reset } = useQueryErrorResetBoundary()
      return (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={({ resetErrorBoundary }) => (
            <div>
              <div>error boundary</div>
              <button
                onClick={() => {
                  resetErrorBoundary()
                }}
              >
                retry
              </button>
            </div>
          )}
        >
          <React.Suspense fallback="loading">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('retry'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    succeed = true

    await act(() => {
      fireEvent.click(rendered.getByText('retry'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()
  })

  it('should throw errors to the error boundary by default', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => Promise.reject(new Error('Suspense Error a1x'))),
        retry: false,
      })
      return <div>rendered</div>
    }

    function App() {
      return (
        <ErrorBoundary
          fallbackRender={() => (
            <div>
              <div>error boundary</div>
            </div>
          )}
        >
          <React.Suspense fallback="loading">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should throw select errors to the error boundary by default', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ({ a: { b: 'c' } })),
        select: () => {
          throw new Error('foo')
        },
      })
      return <div>rendered</div>
    }

    function App() {
      return (
        <ErrorBoundary
          fallbackRender={() => (
            <div>
              <div>error boundary</div>
            </div>
          )}
        >
          <React.Suspense fallback="loading">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should render when select returns undefined', async () => {
    const key = createKey()

    function Page() {
      const { data, status } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ({ name: undefined })),
        select: (value) => value.name,
      })

      return (
        <div>
          {status}: {String(data)}
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('success: undefined')).toBeInTheDocument()
  })

  it('should not render without data when select fails after a reset', async () => {
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    let selectFails = true

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
        select: (value) => {
          if (selectFails) {
            throw new Error('select failed')
          }
          return value.toUpperCase()
        },
      })

      return <div>data: {data}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <ErrorBoundary
            onReset={reset}
            fallbackRender={({ resetErrorBoundary }) => (
              <button onClick={resetErrorBoundary}>retry</button>
            )}
          >
            <Page />
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>,
    )
    await act(() => vi.advanceTimersByTimeAsync(11))

    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('retry')).toBeInTheDocument()

    selectFails = false
    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('data: DATA')).toBeInTheDocument()

    consoleMock.mockRestore()
  })

  it('should error caught in error boundary without infinite loop', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    let succeed = true

    function Page() {
      const [nonce] = React.useState(0)
      const queryKeys = [`${key}-${succeed}`]
      const result = useSuspenseQuery({
        queryKey: queryKeys,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return nonce
          }),
        retry: false,
      })
      return (
        <div>
          <span>rendered</span> <span>{result.data}</span>
          <button aria-label="fail" onClick={() => queryClient.resetQueries()}>
            fail
          </button>
        </div>
      )
    }

    function App() {
      const { reset } = useQueryErrorResetBoundary()
      return (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={() => <div>error boundary</div>}
        >
          <React.Suspense fallback="loading">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    // render suspense fallback (loading)
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // resolve promise -> render Page (rendered)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    // change query key
    succeed = false

    // reset query -> and throw error
    await act(async () => {
      fireEvent.click(rendered.getByLabelText('fail'))
      await vi.advanceTimersByTimeAsync(0)
    })
    // render error boundary fallback (error boundary)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()

    expect(consoleErrorMock.mock.calls[0]?.[1]).toStrictEqual(
      new Error('Suspense Error Bingo'),
    )
  })

  it('should error caught in error boundary without infinite loop when query keys changed', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    let succeed = true

    function Page() {
      const [key, rerender] = React.useReducer((x) => x + 1, 0)
      const queryKeys = [key, succeed]

      const result = useSuspenseQuery({
        queryKey: queryKeys,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retry: false,
      })

      if (result.error) {
        throw result.error
      }

      return (
        <div>
          <span>rendered</span> <span>{result.data}</span>
          <button aria-label="fail" onClick={rerender}>
            fail
          </button>
        </div>
      )
    }

    function App() {
      const { reset } = useQueryErrorResetBoundary()
      return (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={() => <div>error boundary</div>}
        >
          <React.Suspense fallback="loading">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    // render suspense fallback (loading)
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // resolve promise -> render Page (rendered)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    // change promise result to error
    succeed = false

    // change query key
    await act(() => {
      fireEvent.click(rendered.getByLabelText('fail'))
    })
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // render error boundary fallback (error boundary)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('error boundary')).toBeInTheDocument()

    expect(consoleErrorMock.mock.calls[0]?.[1]).toStrictEqual(
      new Error('Suspense Error Bingo'),
    )
  })

  it('should render the correct amount of times in Suspense mode when gcTime is set to 0', async () => {
    const key = createKey()
    let state: UseSuspenseQueryResult<number, Error | null> | null = null

    let count = 0
    let renders = 0

    function Page() {
      renders++

      state = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ++count),
        gcTime: 0,
      })

      return (
        <div>
          <span>rendered</span>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    expect(state).toMatchObject({
      data: 1,
      status: 'success',
    })
    expect(renders).toBe(3)
  })

  it('should keep the data of a query with gcTime 0 until its siblings are ready', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'fast'),
    )

    function Fast() {
      const { data } = useSuspenseQuery({
        queryKey: [...key, 'fast'],
        queryFn,
        gcTime: 0,
      })
      return <div>{data}</div>
    }

    function Slow() {
      const { data } = useSuspenseQuery({
        queryKey: [...key, 'slow'],
        queryFn: () => sleep(100).then(() => 'slow'),
      })
      return <div>{data}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <>
        <Fast />
        <Slow />
      </>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(110))
    expect(rendered.getByText('fast')).toBeInTheDocument()
    expect(rendered.getByText('slow')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should ignore enabled and throwOnError from the default options', async () => {
    const key = createKey()
    queryClient.setDefaultOptions({
      queries: { enabled: false, throwOnError: true },
    })
    let succeed = true

    function Page() {
      const { data, status, refetch } = useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retry: false,
      })

      return (
        <button onClick={() => refetch()}>
          {data} {status}
        </button>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data success')).toBeInTheDocument()

    succeed = false
    fireEvent.click(rendered.getByText('data success'))
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data error')).toBeInTheDocument()
  })

  it('should not throw background errors to the error boundary', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    let succeed = true
    const key = createKey()

    function Page() {
      const result = useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then(() => {
            if (!succeed) throw new Error('Suspense Error Bingo')
            return 'data'
          }),
        retry: false,
      })

      return (
        <div>
          <span>
            rendered {result.data} {result.status}
          </span>
          <button onClick={() => result.refetch()}>refetch</button>
        </div>
      )
    }

    function App() {
      const { reset } = useQueryErrorResetBoundary()
      return (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={() => <div>error boundary</div>}
        >
          <React.Suspense fallback="loading">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <App />)

    // render suspense fallback (loading)
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // resolve promise -> render Page (rendered)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('rendered data success')).toBeInTheDocument()

    // change promise result to error
    succeed = false

    // refetch
    await act(() => {
      fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    })
    // we are now in error state but still have data to show
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('rendered data error')).toBeInTheDocument()
  })

  it('should refetch when switching to a query with data whose last refetch failed', async () => {
    const key = createKey()
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('refetch failed'))
      .mockResolvedValue('fresh')
    queryClient.setQueryData([key, 1], 'first')
    queryClient.setQueryData([key, 2], 'cached', {
      updatedAt: Date.now() - 5000,
    })
    await expect(
      queryClient.query({ queryKey: [key, 2], queryFn, retry: false }),
    ).rejects.toThrow('refetch failed')

    function Page() {
      const [id, setId] = React.useState(1)
      const { data } = useSuspenseQuery({
        queryKey: [key, id],
        queryFn,
        retry: false,
      })

      return <button onClick={() => setId(2)}>data: {data}</button>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    fireEvent.click(rendered.getByText('data: first'))
    expect(rendered.getByText('data: cached')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(rendered.getByText('data: fresh')).toBeInTheDocument()
  })

  it('should use cache-derived placeholderData without suspending', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<{ id: number; text: string }>>(() =>
      sleep(10).then(() => ({ id: 1, text: 'full' })),
    )
    const states: Array<UseSuspenseQueryResult<{ id: number; text: string }>> =
      []

    queryClient.setQueryData([...key, 'list'], [{ id: 1, text: 'preview' }])

    function Page() {
      const state = useSuspenseQuery({
        queryKey: [...key, 'detail', 1],
        queryFn,
        placeholderData: () =>
          queryClient
            .getQueryData<Array<{ id: number; text: string }>>([...key, 'list'])
            ?.find((item) => item.id === 1),
      })

      states.push(state)
      return <div>data: {state.data.text}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data: preview')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toMatchObject({
      isPlaceholderData: true,
      isFetching: true,
      status: 'success',
    })

    await act(() => vi.advanceTimersByTimeAsync(11))

    expect(rendered.getByText('data: full')).toBeInTheDocument()
    expect(states.at(-1)).toMatchObject({
      isPlaceholderData: false,
      isFetching: false,
      status: 'success',
    })
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should use keepPreviousData from queryClient defaults', async () => {
    const key = createKey()
    const queryClientWithPlaceholder = new QueryClient({
      defaultOptions: {
        queries: {
          placeholderData: keepPreviousData,
        },
      },
    })
    const states: Array<UseSuspenseQueryResult<number>> = []
    const fallback = vi.fn<() => React.JSX.Element>(() => <div>loading</div>)

    let count = 0

    function Page() {
      const [stateKey, setStateKey] = React.useState(key)

      const state = useSuspenseQuery({
        queryKey: stateKey,
        queryFn: () => sleep(10).then(() => ++count),
      })

      states.push(state)

      return (
        <div>
          <button
            aria-label="toggle"
            onClick={() => setStateKey(createKey())}
          />
          data: {String(state.data)}
        </div>
      )
    }

    const rendered = await renderWithSuspense(
      queryClientWithPlaceholder,
      <Page />,
      React.createElement(fallback),
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    expect(fallback).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByLabelText('toggle'))
    })
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data: 1')).toBeInTheDocument()
    expect(states.at(-1)).toMatchObject({
      data: 1,
      isPlaceholderData: true,
      isFetching: true,
    })
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: 2')).toBeInTheDocument()
    expect(states.at(-1)).toMatchObject({
      data: 2,
      isPlaceholderData: false,
      isFetching: false,
    })
    expect(fallback).toHaveBeenCalledTimes(1)
  })

  it('should suspend when placeholderData returns undefined', async () => {
    const key = createKey()

    function Page() {
      const state = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
        placeholderData: () => undefined,
      })

      return <div>data: {state.data}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: data')).toBeInTheDocument()
  })

  it('should stop suspending when placeholderData becomes defined', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(100).then(() => 'data'),
    )

    function Content({ showPlaceholder }: { showPlaceholder: boolean }) {
      const state = useSuspenseQuery({
        queryKey: key,
        queryFn,
        placeholderData: showPlaceholder ? 'placeholder' : undefined,
      })

      return <div>data: {state.data}</div>
    }

    function Page() {
      const [showPlaceholder, setShowPlaceholder] = React.useState(false)

      return (
        <div>
          <button onClick={() => setShowPlaceholder(true)}>
            show placeholder
          </button>
          <React.Suspense fallback="loading">
            <Content showPlaceholder={showPlaceholder} />
          </React.Suspense>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(() => {
      fireEvent.click(rendered.getByText('show placeholder'))
    })

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data: placeholder')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(101))
    expect(rendered.getByText('data: data')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should throw a placeholder-backed fetch error to the error boundary', async () => {
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>((): Promise<string> =>
      sleep(10).then(() => Promise.reject(new Error('failed'))),
    )

    function Page() {
      const state = useSuspenseQuery({
        queryKey: key,
        queryFn,
        placeholderData: 'placeholder',
        retry: false,
      })

      return <div>data: {state.data}</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <ErrorBoundary fallback={<div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('data: placeholder')).toBeInTheDocument()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(() => vi.advanceTimersByTimeAsync(11))

    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
    consoleMock.mockRestore()
  })

  it('should wait for the data when select fails for the placeholderData', async () => {
    const key = createKey()

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ({ name: 'data' })),
        placeholderData: null as unknown as { name: string },
        select: (value) => value.name,
      })

      return <div>data: {data}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: data')).toBeInTheDocument()
  })

  it('should render without fetching until skipToken is replaced by a query function', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'fetched'),
    )

    function Page() {
      const [ready, setReady] = React.useState(false)
      const result = useSuspenseQuery({
        queryKey: key,
        queryFn: ready ? queryFn : skipToken,
      })

      return (
        <>
          <button onClick={() => setReady(true)}>start</button>
          <div>{result.data ?? `${result.status}/${result.fetchStatus}`}</div>
        </>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('pending/idle')).toBeInTheDocument()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(queryFn).not.toHaveBeenCalled()

    await act(() => {
      fireEvent.click(rendered.getByRole('button', { name: 'start' }))
    })

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('fetched')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should not render for changes that the component does not read', async () => {
    const queryKey = createKey()
    let renders = 0

    function Page() {
      renders++
      const { isRefetching } = useSuspenseQuery({
        queryKey,
        queryFn: () => 'refetched',
        staleTime: Infinity,
      })

      return <div>refetching: {String(isRefetching)}</div>
    }

    queryClient.setQueryData(queryKey, 'first')
    await renderWithSuspense(queryClient, <Page />)
    await act(async () => {
      queryClient.setQueryData(queryKey, 'second')
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(renders).toBe(1)
  })

  it('should not render for the start of a refetch after skipToken was replaced', async () => {
    const queryKey = createKey()
    let renders = 0

    function Page() {
      renders++
      const [ready, setReady] = React.useState(false)
      const { data } = useSuspenseQuery({
        queryKey,
        queryFn: ready ? () => sleep(10).then(() => 'fetched') : skipToken,
      })

      return <button onClick={() => setReady(true)}>{data ?? 'start'}</button>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)
    await act(() => {
      fireEvent.click(rendered.getByRole('button', { name: 'start' }))
    })
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('fetched')).toBeInTheDocument()

    renders = 0
    queryClient.invalidateQueries({ queryKey })
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(renders).toBe(0)
  })

  it('should throw a cached error without data when queryFn is skipToken', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const queryKey = createKey()
    const error = new Error('query failed')

    await expect(
      queryClient.query({
        queryKey,
        queryFn: () => Promise.reject(error),
        retry: false,
      }),
    ).rejects.toBe(error)

    function Page() {
      useSuspenseQuery({ queryKey, queryFn: skipToken })
      return <div>page</div>
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <ErrorBoundary fallback={<div>error boundary</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should observe cached data while queryFn is skipToken', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'cached')

    function Page() {
      const { data } = useSuspenseQuery<string>({
        queryKey: key,
        queryFn: skipToken,
      })

      return <div>{data}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)
    expect(rendered.getByText('cached')).toBeInTheDocument()

    await act(async () => {
      queryClient.setQueryData(key, 'updated')
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(rendered.getByText('updated')).toBeInTheDocument()
  })

  it('should properly refresh data when refetchInterval is set', async () => {
    const key = createKey()
    let count = 0

    function Page() {
      const state = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => ++count),
        refetchInterval: 10,
      })

      return <div>count: {state.data}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('count: 1')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('count: 2')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('count: 3')).toBeInTheDocument()

    expect(count).toBeGreaterThanOrEqual(3)
  })

  it('should release suspense when setQueryData is called while fetch is in-flight', async () => {
    const key = createKey()

    function Content() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10000).then(() => 'fetched'),
      })
      return <div>data: {data}</div>
    }

    function Page() {
      return (
        <div>
          <button onClick={() => queryClient.setQueryData(key, 'manual data')}>
            set data
          </button>
          <React.Suspense fallback="loading">
            <Content />
          </React.Suspense>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('set data'))
    })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(rendered.getByText('data: manual data')).toBeInTheDocument()
    expect(queryClient.isFetching()).toBe(1)
    expect(queryCache.hasListeners()).toBe(false)
  })

  it('should release suspense when streamedQuery receives first chunk', async () => {
    const key = createKey()

    async function* numberGenerator() {
      await sleep(10)
      yield 'chunk1'
      await sleep(10)
      yield 'chunk2'
    }

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: streamedQuery({
          streamFn: () => numberGenerator(),
        }),
      })
      return <div>data: {data}</div>
    }

    const streamedClient = new QueryClient({
      queryCache,
    })

    const rendered = await renderWithSuspense(streamedClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: chunk1')).toBeInTheDocument()
    expect(streamedClient.isFetching()).toBe(1)
    expect(queryCache.hasListeners()).toBe(false)

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: chunk1chunk2')).toBeInTheDocument()
  })

  it('should release suspense when setQueryData is called before component mounts', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'preloaded')

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10000).then(() => 'fetched'),
      })
      return <div>data: {data}</div>
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(rendered.getByText('data: preloaded')).toBeInTheDocument()
  })

  it('should NOT release suspense when setQueryData is called with undefined', async () => {
    const key = createKey()

    function Content() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => sleep(10000).then(() => 'fetched'),
      })
      return <div>data: {data}</div>
    }

    function Page() {
      return (
        <div>
          <button onClick={() => queryClient.setQueryData(key, undefined)}>
            set undefined
          </button>
          <React.Suspense fallback="loading">
            <Content />
          </React.Suspense>
        </div>
      )
    }

    const rendered = await renderWithSuspense(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()

    await act(() => {
      fireEvent.click(rendered.getByText('set undefined'))
    })
    await act(() => vi.advanceTimersByTimeAsync(0))

    // Suspense should NOT release, because the query still has no data
    expect(rendered.getByText('loading')).toBeInTheDocument()
  })
})
