import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryCache,
  QueryClient,
  QueryErrorResetBoundary,
  useQueries,
  useQuery,
  useQueryErrorResetBoundary,
  useSuspenseQueries,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { act, fireEvent, renderHook } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithClient, renderWithSuspense } from './utils'

describe('QueryErrorResetBoundary', () => {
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

  describe('useQuery', () => {
    it('should retry fetch if the reset error boundary has been reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()

      let succeed = false

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      await act(() => {
        fireEvent.click(rendered.getByText('retry'))
      })
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should not throw error if query is disabled', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()

      let succeed = false

      function Page() {
        const { data, status } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          enabled: !succeed,
          throwOnError: true,
        })

        return (
          <div>
            <div>status: {status}</div>
            <div>{data}</div>
          </div>
        )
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      await act(() => {
        fireEvent.click(rendered.getByText('retry'))
      })
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('status: error')).toBeInTheDocument()
    })

    it('should not throw error if query is disabled, and refetch if query becomes enabled again', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()

      let succeed = false

      function Page() {
        const [enabled, setEnabled] = React.useState(false)
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          enabled,
          throwOnError: true,
        })

        React.useEffect(() => {
          setEnabled(true)
        }, [])

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      await act(() => {
        fireEvent.click(rendered.getByText('retry'))
      })
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should throw error if query is disabled and manually refetch', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()

      function Page() {
        const { data, refetch, status, fetchStatus } = useQuery<string>({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => Promise.reject(new Error('Error'))),
          retry: false,
          enabled: false,
          throwOnError: true,
        })

        return (
          <div>
            <button onClick={() => refetch()}>refetch</button>
            <div>
              status: {status}, fetchStatus: {fetchStatus}
            </div>
            <div>{data}</div>
          </div>
        )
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      expect(
        rendered.getByText('status: pending, fetchStatus: idle'),
      ).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(11)
      expect(
        rendered.getByText('status: pending, fetchStatus: idle'),
      ).toBeInTheDocument()

      fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
    })

    it('should not retry fetch if the reset error boundary has not been reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()

      let succeed = false

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          {() => (
            <ErrorBoundary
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

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
    })

    it('should retry fetch if the reset error boundary has been reset and the query contains data from a previous fetch', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()

      let succeed = false

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
          initialData: 'initial',
        })

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      expect(rendered.getByText('initial')).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should not retry fetch if the reset error boundary has not been reset after a previous reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()

      let succeed = false
      let shouldReset = false

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <ErrorBoundary
              onReset={() => {
                if (shouldReset) {
                  reset()
                }
              }}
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

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = false
      shouldReset = true

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true
      shouldReset = false

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()

      succeed = true
      shouldReset = true

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should keep a reset until the failed component mounts, even if others update', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const headerKey = createKey()
      let succeed = false
      queryClient.setQueryData(headerKey, 'header')

      function Header() {
        const { data } = useQuery({
          queryKey: headerKey,
          queryFn: () => 'data',
          enabled: false,
        })
        return <div>{data}</div>
      }

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <>
              <button onClick={reset}>reset</button>
              <Header />
              <ErrorBoundary
                fallbackRender={({ resetErrorBoundary }) => (
                  <button onClick={() => resetErrorBoundary()}>retry</button>
                )}
              >
                <Page />
              </ErrorBoundary>
            </>
          )}
        </QueryErrorResetBoundary>,
      )
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true
      fireEvent.click(rendered.getByText('reset'))
      queryClient.setQueryData(headerKey, 'new header')
      await vi.advanceTimersByTimeAsync(0)
      expect(rendered.getByText('new header')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should keep a reset until the failed component mounts, even if one without a subscription renders again', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const headerKey = createKey()
      let succeed = false

      function Header() {
        const [count, setCount] = React.useState(0)
        useQuery({
          queryKey: headerKey,
          queryFn: () => 'data',
          subscribed: false,
        })
        return (
          <button onClick={() => setCount(count + 1)}>count: {count}</button>
        )
      }

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <>
              <button onClick={reset}>reset</button>
              <Header />
              <ErrorBoundary
                fallbackRender={({ resetErrorBoundary }) => (
                  <button onClick={() => resetErrorBoundary()}>retry</button>
                )}
              >
                <Page />
              </ErrorBoundary>
            </>
          )}
        </QueryErrorResetBoundary>,
      )
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true
      fireEvent.click(rendered.getByText('reset'))
      fireEvent.click(rendered.getByText('count: 0'))
      expect(rendered.getByText('count: 1')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should keep a reset until the failed component subscribes', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      let succeed = false

      function Page({ subscribed }: { subscribed: boolean }) {
        const { data, status } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
          subscribed,
        })

        return (
          <div>
            <div>status: {status}</div>
            <div>{data}</div>
          </div>
        )
      }

      const app = (subscribed: boolean) => (
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <ErrorBoundary
              onReset={reset}
              fallbackRender={({ resetErrorBoundary }) => (
                <button onClick={() => resetErrorBoundary()}>retry</button>
              )}
            >
              <Page subscribed={subscribed} />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>
      )

      const rendered = renderWithClient(queryClient, app(true))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true
      rendered.rerender(app(false))
      fireEvent.click(rendered.getByText('retry'))
      expect(rendered.getByText('status: error')).toBeInTheDocument()

      rendered.rerender(app(true))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should throw again on error after the reset error boundary has been reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()
      let fetchCount = 0

      function Page() {
        const { data } = useQuery<string>({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              fetchCount++
              throw new Error('Error')
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()

      expect(fetchCount).toBe(3)
    })

    it('should never render the component while the query is in error state', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()
      let fetchCount = 0
      let renders = 0

      function Page() {
        const { data } = useSuspenseQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              fetchCount++
              if (fetchCount > 2) return 'data'
              throw new Error('Error')
            }),
          retry: false,
        })

        renders++

        return <div>{data}</div>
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

      await act(() => {
        fireEvent.click(rendered.getByText('retry'))
      })
      expect(rendered.getByText('loading')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(10))
      expect(rendered.getByText('data')).toBeInTheDocument()

      expect(fetchCount).toBe(3)
      expect(renders).toBe(1)
    })

    it('should render children', () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      function Page() {
        return (
          <div>
            <span>page</span>
          </div>
        )
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          <Page />
        </QueryErrorResetBoundary>,
      )

      expect(rendered.getByText('page')).toBeInTheDocument()
    })

    it('should show error boundary when using tracked queries even though we do not track the error field', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      const key = createKey()

      let succeed = false

      function Page() {
        const { data } = useQuery({
          queryKey: key,
          queryFn: () =>
            sleep(10).then(() => {
              if (!succeed) throw new Error('Error')
              return 'data'
            }),
          retry: false,
          throwOnError: true,
        })

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      await act(() => {
        fireEvent.click(rendered.getByText('retry'))
      })
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should refetch after error when staleTime is Infinity and previous data exists (#9728)', async () => {
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>()
      let count = 0

      queryFn.mockImplementation(async () => {
        await sleep(10)
        count++
        if (count === 2) {
          throw new Error('Error ' + count)
        }
        return 'Success ' + count
      })

      function Page() {
        const [_count, setCount] = React.useState(0)

        React.useEffect(() => {
          setCount(1)
        }, [])

        const { data, refetch } = useQuery({
          queryKey: key,
          queryFn,
          retry: false,
          staleTime: Infinity,
          throwOnError: true,
        })

        return (
          <div>
            <div>Data: {data}</div>
            <button onClick={() => refetch()}>Refetch</button>
          </div>
        )
      }

      const rendered = renderWithClient(
        queryClient,
        <React.StrictMode>
          <QueryErrorResetBoundary>
            {({ reset }) => (
              <ErrorBoundary
                onReset={reset}
                fallbackRender={({ resetErrorBoundary }) => (
                  <div>
                    <div>Status: error</div>
                    <button onClick={resetErrorBoundary}>Retry</button>
                  </div>
                )}
              >
                <Page />
              </ErrorBoundary>
            )}
          </QueryErrorResetBoundary>
        </React.StrictMode>,
      )

      // 1. First mount -> fetching -> Success
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('Data: Success 1')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(1)

      // 2. Click Refetch -> Triggers fetch -> Fails (Error 2) -> ErrorBoundary
      fireEvent.click(rendered.getByText('Refetch'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('Status: error')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(2)

      // 3. Click Retry -> Remounts
      // Because staleTime is Infinity and we have Data from (1),
      // AND we are in Error state.
      fireEvent.click(rendered.getByText('Retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('Data: Success 3')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(3)
    })
  })

  describe('useQueryErrorResetBoundary', () => {
    it('should tell whether the boundary was reset', () => {
      const { result } = renderHook(() => useQueryErrorResetBoundary(), {
        wrapper: QueryErrorResetBoundary,
      })
      expect(result.current.isReset()).toBe(false)

      result.current.reset()
      expect(result.current.isReset()).toBe(true)

      result.current.clearReset()
      expect(result.current.isReset()).toBe(false)
    })
  })

  describe('useQueries', () => {
    it('should retry fetch if the reset error boundary has been reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()

      let succeed = false

      function Page() {
        const [{ data }] = useQueries({
          queries: [
            {
              queryKey: key,
              queryFn: () =>
                sleep(10).then(() => {
                  if (!succeed) throw new Error('Error')
                  return 'data'
                }),
              retry: false,
              throwOnError: true,
              retryOnMount: () => true,
            },
          ],
        })

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should keep a reset until the failed component mounts, even if one without a subscription renders again', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const headerKey = createKey()
      let succeed = false

      function Header() {
        const [count, setCount] = React.useState(0)
        useQueries({
          queries: [{ queryKey: headerKey, queryFn: () => 'data' }],
          subscribed: false,
        })
        return (
          <button onClick={() => setCount(count + 1)}>count: {count}</button>
        )
      }

      function Page() {
        const [{ data }] = useQueries({
          queries: [
            {
              queryKey: key,
              queryFn: () =>
                sleep(10).then(() => {
                  if (!succeed) throw new Error('Error')
                  return 'data'
                }),
              retry: false,
              throwOnError: true,
            },
          ],
        })

        return <div>{data}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <>
              <button onClick={reset}>reset</button>
              <Header />
              <ErrorBoundary
                fallbackRender={({ resetErrorBoundary }) => (
                  <button onClick={() => resetErrorBoundary()}>retry</button>
                )}
              >
                <Page />
              </ErrorBoundary>
            </>
          )}
        </QueryErrorResetBoundary>,
      )
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true
      fireEvent.click(rendered.getByText('reset'))
      fireEvent.click(rendered.getByText('count: 0'))
      expect(rendered.getByText('count: 1')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should keep a reset until the failed component subscribes', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      let succeed = false

      function Page({ subscribed }: { subscribed: boolean }) {
        const [{ data, status }] = useQueries({
          queries: [
            {
              queryKey: key,
              queryFn: () =>
                sleep(10).then(() => {
                  if (!succeed) throw new Error('Error')
                  return 'data'
                }),
              retry: false,
              throwOnError: true,
            },
          ],
          subscribed,
        })

        return (
          <div>
            <div>status: {status}</div>
            <div>{data}</div>
          </div>
        )
      }

      const app = (subscribed: boolean) => (
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <ErrorBoundary
              onReset={reset}
              fallbackRender={({ resetErrorBoundary }) => (
                <button onClick={() => resetErrorBoundary()}>retry</button>
              )}
            >
              <Page subscribed={subscribed} />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>
      )

      const rendered = renderWithClient(queryClient, app(true))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('retry')).toBeInTheDocument()

      succeed = true
      rendered.rerender(app(false))
      fireEvent.click(rendered.getByText('retry'))
      expect(rendered.getByText('status: error')).toBeInTheDocument()

      rendered.rerender(app(true))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('data')).toBeInTheDocument()
    })

    it('should not retry fetch if the reset error boundary has not been reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => Promise.reject(new Error('Error'))),
      )

      function Page() {
        const [{ data }] = useQueries({
          queries: [
            {
              queryKey: key,
              queryFn,
              retry: false,
              throwOnError: true,
            },
          ],
        })

        return <div>{data}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <QueryErrorResetBoundary>
          {() => (
            <ErrorBoundary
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

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(1)
    })

    it('should throw again on error after the reset error boundary has been reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => Promise.reject(new Error('Error'))),
      )

      function Page() {
        const [{ data }] = useQueries({
          queries: [
            {
              queryKey: key,
              queryFn,
              retry: false,
              throwOnError: true,
            },
          ],
        })

        return <div>{data}</div>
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
              <Page />
            </ErrorBoundary>
          )}
        </QueryErrorResetBoundary>,
      )

      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()

      fireEvent.click(rendered.getByText('retry'))
      await vi.advanceTimersByTimeAsync(11)
      expect(rendered.getByText('error boundary')).toBeInTheDocument()
      expect(queryFn).toHaveBeenCalledTimes(2)
    })

    it('should retry fetch with suspense if the reset error boundary has been reset', async () => {
      const key = createKey()
      vi.spyOn(console, 'error').mockReturnValue(undefined)

      let succeed = false

      function Page() {
        const [{ data }] = useSuspenseQueries({
          queries: [
            {
              queryKey: key,
              queryFn: () =>
                sleep(10).then(() => {
                  if (!succeed) throw new Error('Error')
                  return 'data'
                }),
              retry: false,
              retryOnMount: () => true,
            },
          ],
        })

        return <div>{data}</div>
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

      succeed = true

      await act(() => {
        fireEvent.click(rendered.getByText('retry'))
      })
      expect(rendered.getByText('loading')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(10))
      expect(rendered.getByText('data')).toBeInTheDocument()
    })
  })

  describe('useSuspenseQuery', () => {
    it('should retry a failed query only once when two boundaries are reset', async () => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const key = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => {
          throw new Error('Error')
        }),
      )

      function Page() {
        const { data } = useSuspenseQuery({
          queryKey: key,
          queryFn,
          retry: false,
        })

        return <div>{data}</div>
      }

      function PageWithBoundary() {
        return (
          <QueryErrorResetBoundary>
            {({ reset }) => (
              <ErrorBoundary
                onReset={reset}
                fallbackRender={({ resetErrorBoundary }) => (
                  <button onClick={() => resetErrorBoundary()}>retry</button>
                )}
              >
                <Page />
              </ErrorBoundary>
            )}
          </QueryErrorResetBoundary>
        )
      }

      const rendered = await renderWithSuspense(
        queryClient,
        <>
          <PageWithBoundary />
          <PageWithBoundary />
        </>,
      )
      await act(() => vi.advanceTimersByTimeAsync(10))
      expect(queryFn).toHaveBeenCalledTimes(1)

      await act(() => {
        rendered.getAllByText('retry').forEach((button) => {
          fireEvent.click(button)
        })
      })
      await act(() => vi.advanceTimersByTimeAsync(30))
      expect(rendered.getAllByText('retry')).toHaveLength(2)
      expect(queryFn).toHaveBeenCalledTimes(2)
    })
  })
})
