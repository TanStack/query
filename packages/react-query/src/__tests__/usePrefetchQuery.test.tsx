import { createKey, sleep } from '@tanstack/query-test-utils'
import { act, fireEvent } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryCache,
  QueryClient,
  noop,
  usePrefetchQuery,
  useQueryErrorResetBoundary,
  useSuspenseQuery,
} from '..'
import { renderWithClient } from './utils'
import type { QueryKey } from '..'

describe('usePrefetchQuery', () => {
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

  it('should prefetch query if query state does not exist', async () => {
    const queryOpts = {
      queryKey: createKey(),
      queryFn: vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'prefetchQuery'),
      ),
    }

    const componentQueryOpts = {
      ...queryOpts,
      queryFn: () => sleep(10).then(() => 'useSuspenseQuery'),
    }

    function Page() {
      const state = useSuspenseQuery(componentQueryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      usePrefetchQuery(queryOpts)

      return (
        <React.Suspense fallback="Loading...">
          <Page />
        </React.Suspense>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('Loading...')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: prefetchQuery')).toBeInTheDocument()
    expect(queryOpts.queryFn).toHaveBeenCalledTimes(1)
  })

  it('should not prefetch query if query state exists', async () => {
    const queryOpts = {
      queryKey: createKey(),
      queryFn: vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'The usePrefetchQuery hook is smart!'),
      ),
    }

    function Page() {
      const state = useSuspenseQuery(queryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      usePrefetchQuery(queryOpts)

      return (
        <React.Suspense fallback="Loading...">
          <Page />
        </React.Suspense>
      )
    }

    queryClient.query(queryOpts)
    await vi.advanceTimersByTimeAsync(10)
    queryOpts.queryFn.mockClear()
    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.queryByText('fetching: true')).not.toBeInTheDocument()
    expect(
      rendered.getByText('data: The usePrefetchQuery hook is smart!'),
    ).toBeInTheDocument()
    expect(queryOpts.queryFn).not.toHaveBeenCalled()
  })

  it('should not prefetch query if query state exists for a custom queryKeyHashFn', async () => {
    const queryOpts = {
      queryKey: createKey(),
      queryKeyHashFn: (queryKey: QueryKey) =>
        `custom:${JSON.stringify(queryKey)}`,
      queryFn: vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'The custom hash is respected!'),
      ),
    }

    function Page() {
      const state = useSuspenseQuery(queryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      usePrefetchQuery(queryOpts)

      return (
        <React.Suspense fallback="Loading...">
          <Page />
        </React.Suspense>
      )
    }

    void queryClient.query(queryOpts).catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    queryOpts.queryFn.mockClear()
    const rendered = renderWithClient(queryClient, <App />)

    expect(
      rendered.getByText('data: The custom hash is respected!'),
    ).toBeInTheDocument()
    expect(queryOpts.queryFn).not.toHaveBeenCalled()
  })

  it('should let errors fall through and not refetch failed queries', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'Not an error'),
    )

    const queryOpts = {
      queryKey: createKey(),
      queryFn,
    }

    // oxlint-disable-next-line vitest/prefer-mock-return-shorthand -- the promise must be created when the mock is called, not when it is set up
    queryFn.mockImplementationOnce(() =>
      sleep(10).then(() => {
        throw new Error('Oops! Server error!')
      }),
    )

    function Page() {
      const state = useSuspenseQuery(queryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      usePrefetchQuery(queryOpts)

      return (
        <ErrorBoundary fallbackRender={() => <div>Oops!</div>}>
          <React.Suspense fallback="Loading...">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    void queryClient.query(queryOpts).catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    queryFn.mockClear()
    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('Oops!')).toBeInTheDocument()
    expect(rendered.queryByText('data: Not an error')).not.toBeInTheDocument()
    expect(queryOpts.queryFn).not.toHaveBeenCalled()
  })

  it('should not create an endless loop when using inside a suspense boundary', async () => {
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'prefetchedQuery'),
    )

    const queryOpts = {
      queryKey: createKey(),
      queryFn,
    }

    function Prefetch({ children }: { children: React.ReactNode }) {
      usePrefetchQuery(queryOpts)
      return <>{children}</>
    }

    function Page() {
      const state = useSuspenseQuery(queryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      return (
        <React.Suspense>
          <Prefetch>
            <Page />
          </Prefetch>
        </React.Suspense>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: prefetchedQuery')).toBeInTheDocument()
    expect(queryOpts.queryFn).toHaveBeenCalledTimes(1)
  })

  it('should be able to recover from errors and try fetching again', async () => {
    const consoleErrorMock = vi.spyOn(console, 'error')
    consoleErrorMock.mockReturnValue(undefined)
    const queryFn = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'This is fine :dog: :fire:'),
    )

    const queryOpts = {
      queryKey: createKey(),
      queryFn,
    }

    // oxlint-disable-next-line vitest/prefer-mock-return-shorthand -- the promise must be created when the mock is called, not when it is set up
    queryFn.mockImplementationOnce(() =>
      sleep(10).then(() => {
        throw new Error('Oops! Server error!')
      }),
    )

    function Page() {
      const state = useSuspenseQuery(queryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      const { reset } = useQueryErrorResetBoundary()
      usePrefetchQuery(queryOpts)

      return (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={({ resetErrorBoundary }) => (
            <div>
              <div>Oops!</div>
              <button onClick={resetErrorBoundary}>Try again</button>
            </div>
          )}
        >
          <React.Suspense fallback="Loading...">
            <Page />
          </React.Suspense>
        </ErrorBoundary>
      )
    }

    void queryClient.query(queryOpts).catch(noop)
    await vi.advanceTimersByTimeAsync(10)
    queryFn.mockClear()

    const rendered = renderWithClient(queryClient, <App />)

    expect(rendered.getByText('Oops!')).toBeInTheDocument()

    fireEvent.click(rendered.getByText('Try again'))
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(
      rendered.getByText('data: This is fine :dog: :fire:'),
    ).toBeInTheDocument()
    expect(queryOpts.queryFn).toHaveBeenCalledTimes(1)
  })

  it('should not create a suspense waterfall if prefetch is fired', async () => {
    const firstQueryOpts = {
      queryKey: createKey(),
      queryFn: vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'Prefetch is nice!'),
      ),
    }

    const secondQueryOpts = {
      queryKey: createKey(),
      queryFn: vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'Prefetch is really nice!!'),
      ),
    }

    const thirdQueryOpts = {
      queryKey: createKey(),
      queryFn: vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'Prefetch does not create waterfalls!!'),
      ),
    }

    const Fallback = vi
      .fn<() => React.JSX.Element>()
      .mockReturnValue(<div>Loading...</div>)

    function FirstQuery({ children }: { children?: React.ReactNode }) {
      const state = useSuspenseQuery(firstQueryOpts)
      return (
        <div>
          <div>data: {String(state.data)}</div>
          {children}
        </div>
      )
    }

    function SecondQuery({ children }: { children?: React.ReactNode }) {
      const state = useSuspenseQuery(secondQueryOpts)
      return (
        <div>
          <div>data: {String(state.data)}</div>
          {children}
        </div>
      )
    }

    function ThirdQuery() {
      const state = useSuspenseQuery(thirdQueryOpts)
      return <div>data: {String(state.data)}</div>
    }

    function App() {
      usePrefetchQuery(firstQueryOpts)
      usePrefetchQuery(secondQueryOpts)
      usePrefetchQuery(thirdQueryOpts)

      return (
        <React.Suspense fallback={<Fallback />}>
          <FirstQuery>
            <SecondQuery>
              <ThirdQuery />
            </SecondQuery>
          </FirstQuery>
        </React.Suspense>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)

    expect(
      queryClient.getQueryState(firstQueryOpts.queryKey)?.fetchStatus,
    ).toBe('fetching')
    expect(
      queryClient.getQueryState(secondQueryOpts.queryKey)?.fetchStatus,
    ).toBe('fetching')
    expect(
      queryClient.getQueryState(thirdQueryOpts.queryKey)?.fetchStatus,
    ).toBe('fetching')
    expect(rendered.getByText('Loading...')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(rendered.getByText('data: Prefetch is nice!')).toBeInTheDocument()
    expect(
      rendered.getByText('data: Prefetch is really nice!!'),
    ).toBeInTheDocument()
    expect(
      rendered.getByText('data: Prefetch does not create waterfalls!!'),
    ).toBeInTheDocument()
    expect(Fallback).toHaveBeenCalledTimes(1)
    expect(firstQueryOpts.queryFn).toHaveBeenCalledTimes(1)
    expect(secondQueryOpts.queryFn).toHaveBeenCalledTimes(1)
    expect(thirdQueryOpts.queryFn).toHaveBeenCalledTimes(1)
  })
})
