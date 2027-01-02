import {
  QueryCache,
  QueryClient,
  QueryErrorResetBoundary,
  skipToken,
  streamedQuery,
  useQueryErrorResetBoundary,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/preact-query'
import { createKey, sleep } from '@tanstack/query-test-utils'
import { act, fireEvent } from '@testing-library/preact'
import { Suspense } from 'preact/compat'
import { useReducer, useState } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'
import { renderWithClient } from './utils'
import type {
  InfiniteData,
  UseSuspenseInfiniteQueryResult,
  UseSuspenseQueryResult,
} from '@tanstack/preact-query'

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

  /**
   * Preact Suspense handles the rerenders differently than React.
   * This test only checks for 4 renders (vs. React -> 6)
   * so, instead of state change reacting and updating (and also losing the state)
   * we abstract out the suspense
   */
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data: preview')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toMatchObject({
      isPlaceholderData: true,
      isFetching: true,
      status: 'success',
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(11)
    })

    expect(rendered.getByText('data: full')).toBeInTheDocument()
    expect(states.at(-1)).toMatchObject({
      isPlaceholderData: false,
      isFetching: false,
      status: 'success',
    })
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should render correctly when state is lifted above Suspense', async () => {
    const states: Array<UseSuspenseQueryResult<number>> = []

    let count = 0
    let renders = 0

    function TestApp() {
      // State lives here, ABOVE the Suspense boundary, so it does not get reset
      const [stateKey, setStateKey] = useState(createKey())

      return (
        <>
          <button
            aria-label="toggle"
            onClick={() => setStateKey(createKey())}
          />
          <Suspense fallback="loading">
            <Page stateKey={stateKey} />
          </Suspense>
        </>
      )
    }

    function Page({ stateKey }: { stateKey: Array<string> }) {
      renders++
      const state = useSuspenseQuery({
        queryKey: stateKey,
        queryFn: () => sleep(10).then(() => ++count),
      })

      states.push(state)

      return <div>data: {state.data}</div>
    }

    const rendered = renderWithClient(queryClient, <TestApp />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    fireEvent.click(rendered.getByLabelText('toggle'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: 2')).toBeInTheDocument()

    /**
     * In this pattern, renders will likely be 4 (2 for each successful mount)
     * Instead of React's 6 (where strict-mode changes the number of renders)
     */
    expect(renders).toBe(4)
    expect(states).toHaveLength(2)
    expect(states[0]).toMatchObject({ data: 1, status: 'success' })
    expect(states[1]).toMatchObject({ data: 2, status: 'success' })
  })

  it('should return the correct states for a successful infinite query', async () => {
    const key = createKey()
    const states: Array<UseSuspenseInfiniteQueryResult<InfiniteData<number>>> =
      []

    function Page({ multiplier }: { multiplier: number }) {
      const state = useSuspenseInfiniteQuery({
        queryKey: [`${key}_${multiplier}`],
        queryFn: ({ pageParam }) =>
          sleep(10).then(() => pageParam * multiplier),
        initialPageParam: 1,
        getNextPageParam: (lastPage) => lastPage + 1,
      })

      states.push(state)

      return <div>data: {state.data?.pages.join(',')}</div>
    }

    function TestApp() {
      const [multiplier, setMultiplier] = useState(1)

      return (
        <>
          <button onClick={() => setMultiplier(2)}>next</button>
          <Suspense fallback="loading">
            <Page multiplier={multiplier} />
          </Suspense>
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <TestApp />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    expect(states).toHaveLength(1)
    expect(states[0]).toMatchObject({
      data: { pages: [1], pageParams: [1] },
      status: 'success',
    })

    fireEvent.click(rendered.getByText('next'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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
      const [show, setShow] = useState(false)

      return (
        <>
          <Suspense fallback="loading">{show && <Page />}</Suspense>
          <button
            aria-label="toggle"
            onClick={() => setShow((prev) => !prev)}
          />
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.queryByText('rendered')).not.toBeInTheDocument()
    expect(queryCache.find({ queryKey: key })).toBeUndefined()

    fireEvent.click(rendered.getByLabelText('toggle'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    expect(queryCache.find({ queryKey: key })?.getObserversCount()).toBe(1)

    fireEvent.click(rendered.getByLabelText('toggle'))
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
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

    const rendered = renderWithClient(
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
            <Suspense fallback="loading">
              <Page />
            </Suspense>
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(70)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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

    const rendered = renderWithClient(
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
            <Suspense fallback="loading">
              <Page />
            </Suspense>
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    succeed = true

    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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
        <Suspense fallback="loading">
          <Component />
        </Suspense>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    expect(
      queryClient.getQueryCache().find({ queryKey: key })?.observers[0]?.options
        .staleTime,
    ).toBeTypeOf('function')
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
      const [key, setKey] = useState(key1)
      return (
        <div>
          <button
            onClick={() => {
              setKey(key2)
            }}
          >
            switch
          </button>
          <Suspense fallback="loading">
            <Component queryKey={key} />
          </Suspense>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText(`data: ${key1}`)).toBeInTheDocument()

    fireEvent.click(rendered.getByText('switch'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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
          <Suspense fallback="loading">
            <Page />
          </Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('retry')).toBeInTheDocument()

    succeed = true

    fireEvent.click(rendered.getByText('retry'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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
          <Suspense fallback="loading">
            <Page />
          </Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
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
          <Suspense fallback="loading">
            <Page />
          </Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
  })

  it('should error caught in error boundary without infinite loop', async () => {
    const consoleErrorMock = vi
      .spyOn(console, 'error')
      .mockReturnValue(undefined)
    const key = createKey()

    function Page({ succeed }: { succeed: boolean }) {
      const [nonce] = useState(0)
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
        </div>
      )
    }

    function App() {
      const { reset } = useQueryErrorResetBoundary()
      const [succeed, setSucceed] = useState(true)

      return (
        <div>
          <button
            aria-label="set-fail"
            onClick={() => {
              setSucceed(false)
            }}
          />
          <button
            aria-label="fail"
            onClick={() => {
              queryClient.resetQueries()
            }}
          />
          <ErrorBoundary
            onReset={reset}
            fallbackRender={() => <div>error boundary</div>}
          >
            <Suspense fallback="loading">
              <Page succeed={succeed} />
            </Suspense>
          </ErrorBoundary>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    // render suspense fallback (loading)
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // resolve promise -> render Page (rendered)
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    // change query result to error by updating state above Suspense
    fireEvent.click(rendered.getByLabelText('set-fail'))

    // reset query -> and throw error
    fireEvent.click(rendered.getByLabelText('fail'))
    // render error boundary fallback (error boundary)
    await vi.advanceTimersByTimeAsync(10)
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

    function Child({ keyVal }: { keyVal: number }) {
      const queryKeys = [keyVal, succeed]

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
        </div>
      )
    }

    function Page() {
      const [key, rerender] = useReducer((x) => x + 1, 0)

      return (
        <div>
          <button aria-label="fail" onClick={rerender}>
            fail
          </button>
          <Suspense fallback="loading">
            <Child keyVal={key} />
          </Suspense>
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
          <Page />
        </ErrorBoundary>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    // render suspense fallback (loading)
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // resolve promise -> render Page (rendered)
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    // change promise result to error
    succeed = false

    // change query key (state is above Suspense)
    fireEvent.click(rendered.getByLabelText('fail'))
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // render error boundary fallback (error boundary)
    await vi.advanceTimersByTimeAsync(10)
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('rendered')).toBeInTheDocument()

    expect(state).toMatchObject({
      data: 1,
      status: 'success',
    })
    // reducing 1 for strict mode render
    expect(renders).toBe(2)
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
          <Suspense fallback="loading">
            <Page />
          </Suspense>
        </ErrorBoundary>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    // render suspense fallback (loading)
    expect(rendered.getByText('loading')).toBeInTheDocument()
    // resolve promise -> render Page (rendered)
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('rendered data success')).toBeInTheDocument()

    // change promise result to error
    succeed = false

    // refetch
    fireEvent.click(rendered.getByRole('button', { name: 'refetch' }))
    // we are now in error state but still have data to show
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('rendered data error')).toBeInTheDocument()
  })

  it('should render placeholderData from queryClient defaults', async () => {
    const key = createKey()
    const queryClientWithPlaceholder = new QueryClient({
      defaultOptions: {
        queries: {
          placeholderData: (previousData: any) => previousData,
        },
      },
    })
    const states: Array<UseSuspenseQueryResult<number>> = []

    let count = 0

    function TestApp() {
      // State lives here, ABOVE the Suspense boundary, so it does not get reset
      const [stateKey, setStateKey] = useState(key)

      return (
        <>
          <button
            aria-label="toggle"
            onClick={() => setStateKey(createKey())}
          />
          <Suspense fallback="loading">
            <Page stateKey={stateKey} />
          </Suspense>
        </>
      )
    }

    function Page({ stateKey }: { stateKey: Array<string> }) {
      const state = useSuspenseQuery({
        queryKey: stateKey,
        queryFn: async () => sleep(10).then(() => ++count),
      })

      states.push(state)

      return <div>data: {String(state.data)}</div>
    }

    const rendered = renderWithClient(queryClientWithPlaceholder, <TestApp />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    fireEvent.click(rendered.getByLabelText('toggle'))
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(rendered.getByText('data: 1')).toBeInTheDocument()
    expect(states.at(-1)?.isPlaceholderData).toBe(true)
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: 2')).toBeInTheDocument()
  })

  it('should render without fetching until skipToken is replaced by a query function', async () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'fetched'),
    )

    function Page() {
      const [ready, setReady] = useState(false)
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('pending/idle')).toBeInTheDocument()
    expect(rendered.queryByText('loading')).not.toBeInTheDocument()
    expect(queryFn).not.toHaveBeenCalled()

    await act(() => {
      fireEvent.click(rendered.getByRole('button', { name: 'start' }))
    })

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('fetched')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(1)
  })

  it('should show initialData that was not there yet when the query failed', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    const listKey = createKey()

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () =>
          sleep(10).then((): string => {
            throw new Error('Error')
          }),
        retry: false,
        staleTime: Infinity,
        initialData: () => queryClient.getQueryData<string>(listKey),
      })
      return <div>{data}</div>
    }

    const open = () =>
      renderWithClient(
        queryClient,
        <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
          <Suspense fallback="loading">
            <Page />
          </Suspense>
        </ErrorBoundary>,
      )

    const failed = open()
    await vi.advanceTimersByTimeAsync(11)
    expect(failed.getByText('error boundary')).toBeInTheDocument()
    failed.unmount()

    queryClient.setQueryData(listKey, 'data from the list')

    const rendered = open()
    expect(rendered.getByText('data from the list')).toBeInTheDocument()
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
      const [id, setId] = useState(1)
      const { data } = useSuspenseQuery({
        queryKey: [key, id],
        queryFn,
        retry: false,
      })

      return <button onClick={() => setId(2)}>data: {data}</button>
    }

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    fireEvent.click(rendered.getByText('data: first'))
    expect(rendered.getByText('data: cached')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: fresh')).toBeInTheDocument()
  })

  it('should throw a cached error without a new fetch when the key changes to a failed query', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    const queryFn = vi.fn<(id: number) => Promise<string>>((id) =>
      sleep(10).then(() => {
        if (id === 2) throw new Error('Error')
        return 'data'
      }),
    )
    const getOptions = (id: number) => ({
      queryKey: [...key, id],
      queryFn: () => queryFn(id),
      retry: false,
    })

    queryClient.query(getOptions(2)).catch(() => undefined)
    await vi.advanceTimersByTimeAsync(11)

    function Page() {
      const [id, setId] = useState(1)
      const { data } = useSuspenseQuery(getOptions(id))
      return <button onClick={() => setId(2)}>{data}</button>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Suspense fallback="loading">
          <Page />
        </Suspense>
      </ErrorBoundary>,
    )
    await vi.advanceTimersByTimeAsync(11)
    expect(queryFn).toHaveBeenCalledTimes(2)

    fireEvent.click(rendered.getByText('data'))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(queryFn).toHaveBeenCalledTimes(2)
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

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={() => <div>error boundary</div>}>
        <Suspense fallback="loading">
          <Page />
        </Suspense>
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(rendered.getByText('count: 1')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(21)
    })
    expect(rendered.getByText('count: 2')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(21)
    })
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
          <Suspense fallback="loading">
            <Content />
          </Suspense>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('set data'))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: manual data')).toBeInTheDocument()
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

    const rendered = renderWithClient(
      streamedClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: chunk1')).toBeInTheDocument()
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

    const rendered = renderWithClient(
      queryClient,
      <Suspense fallback="loading">
        <Page />
      </Suspense>,
    )

    await vi.advanceTimersByTimeAsync(0)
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
          <Suspense fallback="loading">
            <Content />
          </Suspense>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('set undefined'))
    await vi.advanceTimersByTimeAsync(0)

    // Suspense should NOT release — setQueryData(undefined) doesn't satisfy
    // the query.state.data !== undefined guard in fetchOptimistic
    expect(rendered.getByText('loading')).toBeInTheDocument()
  })
})
