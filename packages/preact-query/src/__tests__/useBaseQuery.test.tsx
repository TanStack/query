import {
  QueryCache,
  QueryClient,
  clear,
  useQuery,
  useSuspenseQuery,
} from '@tanstack/preact-query'
import { createKey } from '@tanstack/query-test-utils'
import { Suspense } from 'preact/compat'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'
import { renderWithClient } from './utils'

describe('useBaseQuery', () => {
  let queryCache: QueryCache
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryCache = new QueryCache()
    queryClient = new QueryClient({ queryCache })
  })

  afterEach(() => {
    clear(queryClient)
    vi.useRealTimers()
  })

  it('should throw select errors on initialData to the error boundary on initial render with useSuspenseQuery', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    const renderedData: Array<unknown> = []

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey: key,
        queryFn: () => Promise.resolve({ a: { b: 'c' } }),
        initialData: { a: { b: 'c' } },
        select: (): string => {
          throw new Error('select failed')
        },
      })
      renderedData.push(data)
      return <div>{data}</div>
    }

    function App() {
      return (
        <ErrorBoundary
          fallbackRender={({ error }) => (
            <div>
              error boundary:{' '}
              {error instanceof Error ? error.message : String(error)}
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

    expect(
      rendered.getByText('error boundary: select failed'),
    ).toBeInTheDocument()
    expect(renderedData).toStrictEqual([])
  })

  it('should throw select errors on initialData to the error boundary on initial render with useQuery', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    const selectError = new Error('select failed')
    const throwOnError = vi.fn<(...args: Array<unknown>) => boolean>(() => true)

    function Page() {
      const { status } = useQuery({
        queryKey: key,
        queryFn: () => Promise.resolve('data'),
        initialData: 'bad',
        staleTime: Infinity,
        throwOnError,
        select: (): string => {
          throw selectError
        },
      })

      return <h1>{status}</h1>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            error boundary:{' '}
            {error instanceof Error ? error.message : String(error)}
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>,
    )

    expect(
      rendered.getByText('error boundary: select failed'),
    ).toBeInTheDocument()
    const cachedQuery = queryClient.getQueryCache().find({ queryKey: key })
    expect(cachedQuery).toBeDefined()
    expect(throwOnError).toHaveBeenCalledTimes(1)
    expect(throwOnError).toHaveBeenCalledWith(selectError, cachedQuery)
  })

  it('should throw select errors on placeholderData to the error boundary when no fetch is in flight with useQuery', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()
    const selectError = new Error('select failed')
    const throwOnError = vi.fn<(...args: Array<unknown>) => boolean>(() => true)

    function Page() {
      const { status } = useQuery({
        queryKey: key,
        queryFn: () => Promise.resolve('data'),
        placeholderData: 'bad',
        enabled: false,
        throwOnError,
        select: (): string => {
          throw selectError
        },
      })

      return <h1>{status}</h1>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            error boundary:{' '}
            {error instanceof Error ? error.message : String(error)}
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>,
    )

    expect(
      rendered.getByText('error boundary: select failed'),
    ).toBeInTheDocument()
    const cachedQuery = queryClient.getQueryCache().find({ queryKey: key })
    expect(cachedQuery).toBeDefined()
    expect(throwOnError).toHaveBeenCalledTimes(1)
    expect(throwOnError).toHaveBeenCalledWith(selectError, cachedQuery)
  })
})
