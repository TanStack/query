import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryCache,
  QueryClient,
  useIsFetching,
  useQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { act, fireEvent, render } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithClient, setActTimeout } from './utils'
import type { Query } from '@tanstack/react-query'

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
    queryClient.setQueryData(key, -1)
    const isFetching = vi.spyOn(queryClient, 'isFetching')

    function Indicator() {
      return <div>{useIsFetching()}</div>
    }

    renderWithClient(queryClient, <Indicator />)
    isFetching.mockClear()

    for (let index = 0; index < 47; index++) {
      queryClient.setQueryData(key, index)
    }
    await vi.advanceTimersByTimeAsync(0)

    expect(isFetching).toHaveBeenCalledTimes(1)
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

  it('should not render endlessly when a query throws its error while a transition waits', async () => {
    const consoleMock = vi.spyOn(console, 'error').mockReturnValue(undefined)
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const loadingKey = createKey()
    const failed = {
      queryKey: createKey(),
      queryFn: (): Promise<string> => Promise.reject(new Error('failed')),
    }
    const nextPage = Promise.withResolvers<string>()
    let renders = 0

    function IsFetching() {
      return <div>isFetching: {useIsFetching()}</div>
    }

    function Loading() {
      const { data } = useSuspenseQuery({
        queryKey: loadingKey,
        queryFn: () => sleep(10).then(() => 'loaded'),
      })

      return <div>{data}</div>
    }

    function Failed() {
      return <div>{useSuspenseQuery(failed).data}</div>
    }

    function NextPage() {
      return <div>{React.use(nextPage.promise)}</div>
    }

    function Page() {
      const [isOpen, setIsOpen] = React.useState(false)
      const [isNextPage, setIsNextPage] = React.useState(false)

      if (++renders > 100) {
        throw new Error('Page renders endlessly')
      }

      return (
        <div>
          <button onClick={() => setIsOpen(true)}>open</button>
          <button
            onClick={() => React.startTransition(() => setIsNextPage(true))}
          >
            next
          </button>
          <IsFetching />
          {isOpen && (
            <>
              <React.Suspense fallback="loading">
                <Loading />
              </React.Suspense>
              <ErrorBoundary
                fallbackRender={({ error }) => (
                  <div>error: {(error as Error).message}</div>
                )}
              >
                <React.Suspense fallback="loading">
                  <Failed />
                </React.Suspense>
              </ErrorBoundary>
            </>
          )}
          {isNextPage && <NextPage />}
        </div>
      )
    }

    await queryClient.query(failed).catch(() => undefined)
    const rendered = renderWithClient(queryClient, <Page />)

    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'next' })),
    )
    await act(() =>
      fireEvent.click(rendered.getByRole('button', { name: 'open' })),
    )
    await act(() => vi.advanceTimersByTimeAsync(10))
    await act(() => nextPage.resolve('next page'))

    expect(renders).toBeLessThan(100)
    expect(rendered.getByText('loaded')).toBeInTheDocument()
    expect(rendered.getByText('error: failed')).toBeInTheDocument()
    expect(rendered.getByText('next page')).toBeInTheDocument()
    expect(rendered.getByText('isFetching: 0')).toBeInTheDocument()
    consoleMock.mockRestore()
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
})
