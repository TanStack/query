import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  IsRestoringProvider,
  QueryCache,
  QueryClient,
  defaultQueryFn,
  useQueries,
} from '@tanstack/react-query'
import { fireEvent, render } from '@testing-library/react'
import * as React from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithClient } from './utils'
import type {
  Query,
  QueryKey,
  QueryObserverResult,
  UseQueryResult,
} from '@tanstack/react-query'

describe('useQueries', () => {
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

  it('reads cache updates on an unrelated render while unsubscribed', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'first')
    const combine = (results: Array<QueryObserverResult>) =>
      results[0]!.data as string
    function Page() {
      const [count, setCount] = React.useState(0)
      const data = useQueries({
        queries: [{ queryKey: key, queryFn: defaultQueryFn }],
        subscribed: false,
        combine,
      })
      return (
        <button onClick={() => setCount(count + 1)}>
          {count}: {data}
        </button>
      )
    }
    const rendered = renderWithClient(queryClient, <Page />)
    queryClient.setQueryData(key, 'second')
    fireEvent.click(rendered.getByRole('button'))
    await vi.advanceTimersByTimeAsync(1)
    expect(rendered.getByText('1: second')).toBeInTheDocument()
  })

  it('runs a data effect once when changing a memoized selection with combine', async () => {
    const key = createKey()
    queryClient.setQueryData(key, [1, 2, 3])
    const effect = vi.fn<(data: Array<number>) => void>()
    const combine = (results: Array<QueryObserverResult>) =>
      results[0]!.data as Array<number>
    function Page() {
      const [minimum, setMinimum] = React.useState(1)
      const select = React.useCallback(
        (data: Array<number>) => data.filter((value) => value >= minimum),
        [minimum],
      )
      const data = useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => Promise.resolve([1, 2, 3]),
            select,
            staleTime: Infinity,
            structuralSharing: false,
          },
        ],
        combine,
      })
      React.useEffect(() => {
        effect(data)
      }, [data])
      return <button onClick={() => setMinimum(2)}>{data.join(',')}</button>
    }
    const rendered = renderWithClient(queryClient, <Page />)
    await vi.advanceTimersByTimeAsync(1)
    effect.mockClear()
    fireEvent.click(rendered.getByRole('button'))
    await vi.advanceTimersByTimeAsync(1)
    expect(rendered.getByText('2,3')).toBeInTheDocument()
    expect(effect).toHaveBeenCalledTimes(1)
    expect(effect).toHaveBeenCalledWith([2, 3])
  })

  it.each([true, false])(
    'reads updates between render and commit when subscribed is %s',
    async (subscribed) => {
      const keys = [createKey(), createKey()]
      queryClient.setQueryData(keys[0]!, 'first')
      queryClient.setQueryData(keys[1]!, 'second')
      const combine = (results: Array<QueryObserverResult>) =>
        results[0]!.data as string
      function Page() {
        const [index, setIndex] = React.useState(0)
        React.useLayoutEffect(() => {
          queryClient.setQueryData(keys[index]!, 'updated ' + index)
        }, [index])
        const data = useQueries({
          queries: [
            {
              queryKey: keys[index]!,
              queryFn: defaultQueryFn,
              staleTime: Infinity,
            },
          ],
          subscribed,
          combine,
        })
        return <button onClick={() => setIndex(1)}>{data}</button>
      }
      const rendered = renderWithClient(queryClient, <Page />)
      await vi.advanceTimersByTimeAsync(1)
      expect(rendered.getByText('updated 0')).toBeInTheDocument()
      fireEvent.click(rendered.getByRole('button'))
      await vi.advanceTimersByTimeAsync(1)
      expect(rendered.getByText('updated 1')).toBeInTheDocument()
    },
  )

  it.each([false, true])(
    'should settle after fetched data reaches an inline selector (throws: %s)',
    async (throws) => {
      const queryKey = createKey()
      const queryFn = () => sleep(10).then(() => 'fetched')
      let renders = 0

      function Page() {
        renders++
        const [{ data, error }] = useQueries({
          queries: [
            {
              queryKey,
              queryFn,
              select: (value: string) => {
                if (throws) throw new Error(value + ' with a select error')
                return new Set([value])
              },
            },
          ],
        })
        return <p>{error?.message ?? (data ? [...data].join() : 'pending')}</p>
      }

      const rendered = renderWithClient(queryClient, <Page />)
      expect(rendered.getByText('pending')).toBeInTheDocument()
      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(5)
      }
      expect(
        rendered.getByText(throws ? 'fetched with a select error' : 'fetched'),
      ).toBeInTheDocument()
      const settledRenders = renders

      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(5)
      }
      expect(renders).toBe(settledRenders)
    },
  )

  it('should return the correct states', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const results: Array<Array<UseQueryResult>> = []

    function Page() {
      const result = useQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 1),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(200).then(() => 2),
          },
        ],
      })
      results.push(result)

      return (
        <div>
          <div>
            data1: {String(result[0].data ?? 'null')}, data2:{' '}
            {String(result[1].data ?? 'null')}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(201)
    expect(rendered.getByText('data1: 1, data2: 2')).toBeInTheDocument()

    expect(results).toHaveLength(3)
    expect(results[0]).toMatchObject([{ data: undefined }, { data: undefined }])
    expect(results[1]).toMatchObject([{ data: 1 }, { data: undefined }])
    expect(results[2]).toMatchObject([{ data: 1 }, { data: 2 }])
  })

  it('should not optimistically show fetching when unsubscribed', () => {
    const key = createKey()
    const queryFn = vi.fn<() => Promise<string>>(() => Promise.resolve('data'))

    function Page() {
      const [query] = useQueries({
        queries: [{ queryKey: key, queryFn }],
        subscribed: false,
      })

      return (
        <div>
          <span>isFetching: {String(query.isFetching)}</span>
          <span>fetchStatus: {query.fetchStatus}</span>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(queryFn).not.toHaveBeenCalled()
    expect(
      queryClient.getQueryCache().find({ queryKey: key })!.observers,
    ).toHaveLength(0)
    rendered.getByText('isFetching: false')
    rendered.getByText('fetchStatus: idle')
  })

  it('should track newly read properties after removing notifyOnChangeProps', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'first')

    function Page({
      notifyAll,
      showData,
    }: {
      notifyAll?: boolean
      showData?: boolean
    }) {
      const [result] = useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => 'fetched',
            enabled: false,
            notifyOnChangeProps: notifyAll ? 'all' : undefined,
          },
        ],
      })

      return <div>{showData ? result.data : result.status}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)
    rendered.getByText('success')
    rendered.rerender(<Page notifyAll />)
    // The first render back in tracked mode reads data instead of status.
    rendered.rerender(<Page showData />)
    rendered.getByText('first')

    queryClient.setQueryData(key, 'second')
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('second')).toBeInTheDocument()
  })

  it('should track results', async () => {
    const key1 = createKey()
    const results: Array<Array<UseQueryResult>> = []
    let count = 0

    function Page() {
      const result = useQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () =>
              sleep(10).then(() => {
                count++
                return count
              }),
          },
        ],
      })
      results.push(result)

      return (
        <div>
          <div>data: {String(result[0].data ?? 'null')} </div>
          <button onClick={() => result[0].refetch()}>refetch</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: 1')).toBeInTheDocument()

    expect(results).toHaveLength(2)
    expect(results[0]).toMatchObject([{ data: undefined }])
    expect(results[1]).toMatchObject([{ data: 1 }])

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('data: 2')).toBeInTheDocument()

    // only one render for data update, no render for isFetching transition
    expect(results).toHaveLength(3)

    expect(results[2]).toMatchObject([{ data: 2 }])
  })

  it("should throw error if in one of queries' queryFn throws and throwOnError is in use", async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key1 = createKey()
    const key2 = createKey()
    const key3 = createKey()
    const key4 = createKey()

    function Page() {
      useQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () =>
              Promise.reject(
                new Error(
                  'this should not throw because throwOnError is not set',
                ),
              ),
          },
          {
            queryKey: key2,
            queryFn: () => Promise.reject(new Error('single query error')),
            throwOnError: true,
            retry: false,
          },
          {
            queryKey: key3,
            queryFn: () => Promise.resolve(2),
          },
          {
            queryKey: key4,
            queryFn: () =>
              Promise.reject(
                new Error('this should not throw because query#2 already did'),
              ),
            throwOnError: true,
            retry: false,
          },
        ],
      })

      return null
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            <div>error boundary</div>
            <div>{error.message}</div>
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('single query error')).toBeInTheDocument()
  })

  it("should throw error if in one of queries' queryFn throws and throwOnError function resolves to true", async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key1 = createKey()
    const key2 = createKey()
    const key3 = createKey()
    const key4 = createKey()

    function Page() {
      useQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () =>
              Promise.reject(
                new Error(
                  'this should not throw because throwOnError function resolves to false',
                ),
              ),
            throwOnError: () => false,
            retry: false,
          },
          {
            queryKey: key2,
            queryFn: () => Promise.resolve(2),
          },
          {
            queryKey: key3,
            queryFn: () => Promise.reject(new Error('single query error')),
            throwOnError: () => true,
            retry: false,
          },
          {
            queryKey: key4,
            queryFn: () =>
              Promise.reject(
                new Error('this should not throw because query#3 already did'),
              ),
            throwOnError: true,
            retry: false,
          },
        ],
      })

      return null
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <div>
            <div>error boundary</div>
            <div>{error.message}</div>
          </div>
        )}
      >
        <Page />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('error boundary')).toBeInTheDocument()
    expect(rendered.getByText('single query error')).toBeInTheDocument()
  })

  it('should throw the error of a select function if throwOnError is in use', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => 'data',
            select: () => {
              throw new Error('select error')
            },
            throwOnError: true,
          },
        ],
      })

      return null
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary
        fallbackRender={({ error }) => <div>{(error as Error).message}</div>}
      >
        <Page />
      </ErrorBoundary>,
    )

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('select error')).toBeInTheDocument()
  })

  it("should throw error if in one of queries' queryFn rejects with a falsy error and throwOnError is in use", async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const key = createKey()

    function Page() {
      useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => Promise.reject(),
            retry: false,
            throwOnError: true,
          },
        ],
      })

      return null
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

  it.each([
    {
      source: 'fetch',
      update: (queryKey: QueryKey) =>
        queryClient.query({
          queryKey,
          queryFn: () => Promise.resolve('invalid'),
        }),
    },
    {
      source: 'cache write',
      update: (queryKey: QueryKey) =>
        queryClient.setQueryData(queryKey, 'invalid'),
    },
  ])(
    'sends a combine error after a $source to the error boundary',
    async ({ update }) => {
      vi.spyOn(console, 'error').mockReturnValue(undefined)
      const queryKey = createKey()
      const combine = ([result]: Array<QueryObserverResult>) => {
        if (result?.data === 'invalid') {
          throw new Error('combine failed')
        }
        return 'waiting'
      }

      function Page() {
        const value = useQueries({
          queries: [{ queryKey, queryFn: () => 'invalid', enabled: false }],
          combine,
        })
        return <div>{value}</div>
      }

      const rendered = renderWithClient(
        queryClient,
        <ErrorBoundary
          fallbackRender={({ error }) => <div>{error.message}</div>}
        >
          <Page />
        </ErrorBoundary>,
      )
      rendered.getByText('waiting')

      await update(queryKey)
      await vi.advanceTimersByTimeAsync(0)

      expect(rendered.getByText('combine failed')).toBeInTheDocument()
      expect(queryClient.getQueryState(queryKey)).toMatchObject({
        status: 'success',
        data: 'invalid',
        error: null,
      })
    },
  )

  it('sends an error to the boundary when combined data stays the same', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const queryKey = createKey()

    function Page() {
      const data = useQueries({
        queries: [
          {
            queryKey,
            queryFn: () =>
              sleep(10).then(() => {
                throw new Error('query failed')
              }),
            retry: false,
            throwOnError: true,
          },
        ],
        combine: (results) => results.map((result) => result.data),
      })
      return <div>data: {String(data[0])}</div>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={({ error }) => <div>{error.message}</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('data: undefined')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('query failed')).toBeInTheDocument()
  })

  it('does not bring back a removed query to check its error', async () => {
    const removedKey = createKey()
    const key = createKey()

    function Page() {
      const count = useQueries({
        queries: [
          {
            queryKey: removedKey,
            queryFn: (): Promise<string> => Promise.reject(new Error('failed')),
            retry: false,
            throwOnError: (_error, query: Query<any, any, any, any>) =>
              query.state.errorUpdateCount > 1,
          },
          { queryKey: key, queryFn: () => 'data' },
        ],
        combine: (results) => results.filter(({ data }) => data).length,
      })

      return <div>loaded: {count}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('loaded: 1')).toBeInTheDocument()

    queryClient.removeQueries({ queryKey: removedKey })
    queryClient.setQueryData(key, 'new data')
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('loaded: 1')).toBeInTheDocument()
    expect(queryCache.find({ queryKey: removedKey })).toBeUndefined()
  })

  it('reports the query error before calling combine with a failed result', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    const queryKey = createKey()
    const queryError = new Error('query failed')
    const queryFn = () => Promise.reject(queryError)
    const onError = vi.fn<(error: Error) => void>()
    queryCache.config.onError = onError

    function Page() {
      const data = useQueries({
        queries: [
          {
            queryKey,
            queryFn,
            enabled: false,
            retry: false,
            throwOnError: true,
          },
        ],
        combine: ([result]) => {
          if (result.isError) {
            throw new Error('combine received a failed result')
          }
          return result.data
        },
      })
      return <div>data: {String(data)}</div>
    }

    const rendered = renderWithClient(
      queryClient,
      <ErrorBoundary fallbackRender={({ error }) => <div>{error.message}</div>}>
        <Page />
      </ErrorBoundary>,
    )

    expect(rendered.getByText('data: undefined')).toBeInTheDocument()
    await expect(
      queryClient.query({ queryKey, queryFn, retry: false }),
    ).rejects.toBe(queryError)
    await vi.advanceTimersByTimeAsync(0)
    expect(onError).toHaveBeenCalledWith(queryError, expect.anything())
    expect(rendered.getByText('query failed')).toBeInTheDocument()
  })

  it('should use provided custom queryClient', async () => {
    const key = createKey()
    const queryFn = async () => {
      return Promise.resolve('custom client')
    }

    function Page() {
      const queries = useQueries(
        {
          queries: [
            {
              queryKey: key,
              queryFn,
            },
          ],
        },
        queryClient,
      )

      return <div>data: {queries[0].data}</div>
    }

    const rendered = render(<Page></Page>)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: custom client')).toBeInTheDocument()
  })

  it('reads each query a few times when all queries update in one tick', async () => {
    const keys = Array.from({ length: 20 }, () => createKey())
    keys.forEach((key, index) => queryClient.setQueryData(key, index))
    const staleTime = vi.fn<() => number>(() => Infinity)

    function Page() {
      const results = useQueries({
        queries: keys.map((key) => ({
          queryKey: key,
          queryFn: () => Promise.resolve(0),
          staleTime,
        })),
      })

      return <div>data: {results.map((result) => result.data).join(',')}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText(/^data: 0,1,2,/)).toBeInTheDocument()

    staleTime.mockClear()
    keys.forEach((key, index) => queryClient.setQueryData(key, index + 100))
    await vi.advanceTimersByTimeAsync(0)

    expect(rendered.getByText(/^data: 100,101,102,/)).toBeInTheDocument()
    // One store notification per updated query reads all results each time,
    // which grows with the square of the number of queries.
    expect(staleTime.mock.calls.length).toBeLessThan(keys.length * 20)
  })

  it('should combine queries', async () => {
    const key1 = createKey()
    const key2 = createKey()

    function Page() {
      const queries = useQueries(
        {
          queries: [
            {
              queryKey: key1,
              queryFn: () => Promise.resolve('first result'),
            },
            {
              queryKey: key2,
              queryFn: () => Promise.resolve('second result'),
            },
          ],
          combine: (results) => {
            return {
              combined: true,
              res: results.map((res) => res.data).join(','),
            }
          },
        },
        queryClient,
      )

      return (
        <div>
          <div>
            data: {String(queries.combined)} {queries.res}
          </div>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(
      rendered.getByText('data: true first result,second result'),
    ).toBeInTheDocument()
  })

  it('should not return new instances when called without queries', async () => {
    const key = createKey()
    const ids: Array<number> = []
    let resultChanged = 0

    function Page() {
      const [count, setCount] = React.useState(0)
      const result = useQueries({
        queries: ids.map((id) => {
          return {
            queryKey: [key, id],
            queryFn: () => {
              return () => {
                return Promise.resolve({
                  id,
                  content: { value: Math.random() },
                })
              }
            },
          }
        }),
        combine: () => ({ empty: 'object' }),
      })

      React.useEffect(() => {
        resultChanged++
      }, [result])

      return (
        <div>
          <div>count: {count}</div>
          <div>data: {JSON.stringify(result)}</div>
          <button onClick={() => setCount((c) => c + 1)}>inc</button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: {"empty":"object"}')).toBeInTheDocument()
    expect(rendered.getByText('count: 0')).toBeInTheDocument()

    expect(resultChanged).toBe(1)

    fireEvent.click(rendered.getByRole('button', { name: /inc/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('count: 1')).toBeInTheDocument()
    // there should be no further effect calls because the returned object is structurally shared
    expect(resultChanged).toBe(1)
  })

  it('should not have infinite render loops with empty queries (#6645)', () => {
    let renderCount = 0

    function Page() {
      const result = useQueries({
        queries: [],
      })

      React.useEffect(() => {
        renderCount++
      })

      return <div>data: {JSON.stringify(result)}</div>
    }

    renderWithClient(queryClient, <Page />)

    expect(renderCount).toBe(1)
  })

  it('should only call combine with query results', async () => {
    const key1 = createKey()
    const key2 = createKey()

    function Page() {
      const result = useQueries({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(5).then(() => Promise.resolve('query1')),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(20).then(() => Promise.resolve('query2')),
          },
        ],
        combine: ([query1, query2]) => {
          return {
            data: { query1: query1.data, query2: query2.data },
          }
        },
      })

      return <div>data: {JSON.stringify(result)}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText(
        'data: {"data":{"query1":"query1","query2":"query2"}}',
      ),
    ).toBeInTheDocument()
  })

  it('should track property access through combine function', async () => {
    const key1 = createKey()
    const key2 = createKey()
    let count = 0
    const results: Array<unknown> = []

    function Page() {
      const queries = useQueries(
        {
          queries: [
            {
              queryKey: key1,
              queryFn: () =>
                sleep(5).then(() => Promise.resolve('first result ' + count)),
            },
            {
              queryKey: key2,
              queryFn: () =>
                sleep(50).then(() => Promise.resolve('second result ' + count)),
            },
          ],
          combine: (queryResults) => {
            return {
              combined: true,
              refetch: () => queryResults.forEach((res) => res.refetch()),
              res: queryResults
                .flatMap((res) => (res.data ? [res.data] : []))
                .join(','),
            }
          },
        },
        queryClient,
      )

      results.push(queries)

      return (
        <div>
          <div>
            data: {String(queries.combined)} {queries.res}
          </div>
          <button onClick={() => queries.refetch()}>refetch</button>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(51)
    expect(
      rendered.getByText('data: true first result 0,second result 0'),
    ).toBeInTheDocument()

    expect(results).toHaveLength(3)

    expect(results[0]).toStrictEqual({
      combined: true,
      refetch: expect.any(Function),
      res: '',
    })

    expect(results[1]).toStrictEqual({
      combined: true,
      refetch: expect.any(Function),
      res: 'first result 0',
    })

    expect(results[2]).toStrictEqual({
      combined: true,
      refetch: expect.any(Function),
      res: 'first result 0,second result 0',
    })

    count++

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(51)
    expect(
      rendered.getByText('data: true first result 1,second result 1'),
    ).toBeInTheDocument()

    const length = results.length

    expect([4, 5, 6]).toContain(results.length)

    expect(results[results.length - 1]).toStrictEqual({
      combined: true,
      refetch: expect.any(Function),
      res: 'first result 1,second result 1',
    })

    fireEvent.click(rendered.getByRole('button', { name: /refetch/i }))
    await vi.advanceTimersByTimeAsync(100)
    // no further re-render because data didn't change
    expect(results).toHaveLength(length)
  })

  it('should synchronously track properties of all observer even if a property (isLoading) is only accessed on one observer (#7000)', async () => {
    const key = createKey()
    const ids = [1, 2]

    function Page() {
      const { isLoading } = useQueries({
        queries: ids.map((id) => ({
          queryKey: [key, id],
          queryFn: () =>
            sleep(10).then(() => {
              if (id === 2) throw new Error('FAILURE')
              return { id, title: `Post ${id}` }
            }),
          retry: false,
        })),
        combine: (results) => {
          // this tracks data on all observers
          void results.forEach((result) => result.data)
          return {
            // .some aborts early, so `isLoading` might not be accessed (and thus tracked) on all observers
            // leading to missing re-renders
            isLoading: results.some((result) => result.isLoading),
          }
        },
      })

      return (
        <div>
          <p>Loading Status: {isLoading ? 'Loading...' : 'Loaded'}</p>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('Loading Status: Loading...')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByText('Loading Status: Loaded')).toBeInTheDocument()
  })

  it('should not have stale closures with combine (#6648)', async () => {
    const key = createKey()

    function Page() {
      const [count, setCount] = React.useState(0)
      const queries = useQueries(
        {
          queries: [
            {
              queryKey: key,
              queryFn: () => Promise.resolve('result'),
            },
          ],
          combine: (results) => {
            return {
              count,
              res: results.map((res) => res.data).join(','),
            }
          },
        },
        queryClient,
      )

      return (
        <div>
          <div>
            data: {String(queries.count)} {queries.res}
          </div>
          <button onClick={() => setCount((c) => c + 1)}>inc</button>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: 0 result')).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /inc/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: 1 result')).toBeInTheDocument()
  })

  it('should optimize combine if it is a stable reference', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const client = new QueryClient()

    const spy = vi.fn<(result: { combined: boolean; res: string }) => void>()
    let value = 0

    function Page() {
      const [state, setState] = React.useState(0)
      const queries = useQueries(
        {
          queries: [
            {
              queryKey: key1,
              queryFn: () => sleep(10).then(() => 'first result:' + value),
            },
            {
              queryKey: key2,
              queryFn: () => sleep(20).then(() => 'second result:' + value),
            },
          ],
          combine: React.useCallback((results: Array<QueryObserverResult>) => {
            const result = {
              combined: true,
              res: results.map((res) => res.data).join(','),
            }
            spy(result)
            return result
          }, []),
        },
        client,
      )

      return (
        <div>
          <div>
            data: {String(queries.combined)} {queries.res}
          </div>
          <button onClick={() => setState(state + 1)}>rerender</button>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText('data: true first result:0,second result:0'),
    ).toBeInTheDocument()

    // both pending, one pending, both resolved
    expect(spy).toHaveBeenCalledTimes(3)

    client.refetchQueries()

    await vi.advanceTimersByTimeAsync(21)
    // no increase because result hasn't changed
    expect(spy).toHaveBeenCalledTimes(3)

    fireEvent.click(rendered.getByRole('button', { name: /rerender/i }))

    // one extra call due to recomputing the combined result on rerender
    expect(spy).toHaveBeenCalledTimes(4)
    spy.mockClear()

    value = 1

    client.refetchQueries()

    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText('data: true first result:1,second result:1'),
    ).toBeInTheDocument()

    // Each new data value runs combine once, even while the other query refetches.
    expect(spy.mock.calls.map(([result]) => result.res)).toStrictEqual([
      'first result:1,second result:0',
      'first result:1,second result:1',
    ])
  })

  it('should re-run combine if the functional reference changes', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const client = new QueryClient()

    const spy =
      vi.fn<
        (result: { combined: boolean; state: number; res: string }) => void
      >()

    function Page() {
      const [state, setState] = React.useState(0)
      const queries = useQueries(
        {
          queries: [
            {
              queryKey: [key1],
              queryFn: () => sleep(10).then(() => 'first result'),
            },
            {
              queryKey: [key2],
              queryFn: () => sleep(20).then(() => 'second result'),
            },
          ],
          combine: React.useCallback(
            (results: Array<QueryObserverResult>) => {
              const result = {
                combined: true,
                state,
                res: results.map((res) => res.data).join(','),
              }
              spy(result)
              return result
            },
            [state],
          ),
        },
        client,
      )

      return (
        <div>
          <div>
            data: {String(queries.state)} {queries.res}
          </div>
          <button onClick={() => setState(state + 1)}>rerender</button>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText('data: 0 first result,second result'),
    ).toBeInTheDocument()

    // both pending, one pending, both resolved
    expect(spy).toHaveBeenCalledTimes(3)

    fireEvent.click(rendered.getByRole('button', { name: /rerender/i }))

    // state changed, re-run combine
    expect(spy).toHaveBeenCalledTimes(4)
  })

  it('should not re-render if combine returns a stable reference', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const client = new QueryClient()

    const queryFns: Array<string> = []
    let renders = 0

    function Page() {
      const data = useQueries(
        {
          queries: [
            {
              queryKey: [key1],
              queryFn: () =>
                sleep(10).then(() => {
                  queryFns.push('first result')
                  return 'first result'
                }),
            },
            {
              queryKey: [key2],
              queryFn: () =>
                sleep(20).then(() => {
                  queryFns.push('second result')
                  return 'second result'
                }),
            },
          ],
          combine: () => 'foo',
        },
        client,
      )

      renders++

      return (
        <div>
          <div>data: {data}</div>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('data: foo')).toBeInTheDocument()

    expect(queryFns).toStrictEqual(['first result', 'second result'])

    expect(renders).toBe(1)
  })

  it('should re-render once combine returns a different reference', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const key3 = createKey()

    const client = new QueryClient()

    let renders = 0

    function Page() {
      const data = useQueries(
        {
          queries: [
            {
              queryKey: [key1],
              queryFn: () => sleep(10).then(() => 'first result'),
            },
            {
              queryKey: [key2],
              queryFn: () => sleep(15).then(() => 'second result'),
            },
            {
              queryKey: [key3],
              queryFn: () => sleep(20).then(() => 'third result'),
            },
          ],
          combine: (results) => {
            const isPending = results.some((res) => res.isPending)

            return isPending ? 'pending' : 'foo'
          },
        },
        client,
      )

      renders++

      return (
        <div>
          <div>data: {data}</div>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: pending')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(rendered.getByText('data: foo')).toBeInTheDocument()

    // one with pending, one with foo
    expect(renders).toBe(2)
  })

  it('should stop loading when combine first reads isFetching after a refetch', async () => {
    const profileKey = createKey()
    const permissionsKey = createKey()
    queryClient.setQueryData(permissionsKey, 'allowed')

    function Page() {
      const loading = useQueries({
        queries: [
          {
            queryKey: profileKey,
            queryFn: () => sleep(20).then(() => 'profile'),
          },
          {
            queryKey: permissionsKey,
            queryFn: () => sleep(10).then(() => 'allowed'),
          },
        ],
        combine: ([profile, permissions]) =>
          profile.isPending || permissions.isFetching,
      })

      return <p>{loading ? 'Loading' : 'Ready'}</p>
    }

    const rendered = renderWithClient(queryClient, <Page />)
    expect(queryClient.isFetching()).toBe(2)

    await vi.advanceTimersByTimeAsync(10)
    expect(queryClient.isFetching()).toBe(1)
    expect(rendered.getByText('Loading')).toBeInTheDocument()

    await vi.advanceTimersByTimeAsync(11)
    expect(queryClient.isFetching()).toBe(0)
    expect(rendered.getByText('Ready')).toBeInTheDocument()
  })

  it('should track properties correctly with combine', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const key3 = createKey()

    const client = new QueryClient()

    function Page() {
      const data = useQueries(
        {
          queries: [
            {
              queryKey: [key1],
              queryFn: () => sleep(10).then(() => 'first result'),
            },
            {
              queryKey: [key2],
              queryFn: () => sleep(15).then(() => 'second result'),
            },
            {
              queryKey: [key3],
              queryFn: () => sleep(20).then(() => 'third result'),
            },
          ],
          combine: (results) => {
            if (results.find((r) => r.isPending)) {
              return 'pending'
            }
            return results.map((r) => r.data).join(', ')
          },
        },
        client,
      )

      return (
        <div>
          <div>data: {data}</div>
          <button
            onClick={() => {
              client.setQueryData([key1], 'first result updated')
            }}
          >
            update
          </button>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('data: pending')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText('data: first result, second result, third result'),
    ).toBeInTheDocument()

    fireEvent.click(rendered.getByRole('button', { name: /update/i }))
    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText(
        'data: first result updated, second result, third result',
      ),
    ).toBeInTheDocument()
  })

  it('should not re-run stable combine on unrelated re-render', async () => {
    const key1 = createKey()
    const key2 = createKey()

    const client = new QueryClient()

    const spy = vi.fn<(result: { combined: boolean; res: string }) => void>()

    function Page() {
      const [unrelatedState, setUnrelatedState] = React.useState(0)

      const queries = useQueries(
        {
          queries: [
            {
              queryKey: key1,
              queryFn: () => sleep(10).then(() => 'first result'),
            },
            {
              queryKey: key2,
              queryFn: () => sleep(20).then(() => 'second result'),
            },
          ],
          combine: React.useCallback((results: Array<QueryObserverResult>) => {
            const result = {
              combined: true,
              res: results.map((res) => res.data).join(','),
            }
            spy(result)
            return result
          }, []),
        },
        client,
      )

      return (
        <div>
          <div>
            data: {String(queries.combined)} {queries.res}
          </div>
          <div>unrelated: {unrelatedState}</div>
          <button onClick={() => setUnrelatedState((s) => s + 1)}>
            increment
          </button>
        </div>
      )
    }

    const rendered = render(<Page />)

    await vi.advanceTimersByTimeAsync(21)
    expect(
      rendered.getByText('data: true first result,second result'),
    ).toBeInTheDocument()

    // initial renders: both pending, one pending, both resolved
    expect(spy).toHaveBeenCalledTimes(3)

    fireEvent.click(rendered.getByRole('button', { name: /increment/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('unrelated: 1')).toBeInTheDocument()

    // combine should NOT re-run for unrelated re-render with stable reference
    expect(spy).toHaveBeenCalledTimes(3)

    fireEvent.click(rendered.getByRole('button', { name: /increment/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByText('unrelated: 2')).toBeInTheDocument()

    // still no extra calls to combine
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it('should not cause infinite re-renders when removing last query', async () => {
    let renderCount = 0
    const key1 = createKey()
    const key2 = createKey()

    function Page() {
      const [queries, setQueries] = React.useState([
        {
          queryKey: key1,
          queryFn: () => 'data1',
        },
        {
          queryKey: key2,
          queryFn: () => 'data2',
        },
      ])
      renderCount++

      const result = useQueries({ queries })

      return (
        <div>
          <div data-testid="render-count">renders: {renderCount}</div>
          <div data-testid="query-count">queries: {result.length}</div>
          <button
            onClick={() => {
              setQueries([
                {
                  queryKey: key1,
                  queryFn: () => 'data1',
                },
              ])
            }}
          >
            remove last
          </button>
          <button
            onClick={() => {
              setQueries([
                {
                  queryKey: key2,
                  queryFn: () => 'data2',
                },
              ])
            }}
          >
            remove first
          </button>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, <Page />)

    await vi.advanceTimersByTimeAsync(0)
    renderCount = 0

    fireEvent.click(rendered.getByRole('button', { name: /remove last/i }))
    await vi.advanceTimersByTimeAsync(100)
    expect(renderCount).toBeLessThan(10)
    expect(rendered.getByTestId('query-count').textContent).toBe('queries: 1')

    renderCount = 0

    fireEvent.click(rendered.getByRole('button', { name: /remove first/i }))
    await vi.advanceTimersByTimeAsync(100)
    expect(renderCount).toBeLessThan(10)
    expect(rendered.getByTestId('query-count').textContent).toBe('queries: 1')
  })

  it('should return correct results when queries count changes with stable combine reference', async () => {
    const combine = (results: Array<QueryObserverResult>) => results
    const key = createKey()

    const results: Array<{ n: number; length: number }> = []

    function Page() {
      const [n, setN] = React.useState(0)

      const queries = useQueries(
        {
          queries: [...Array(n).keys()].map((i) => ({
            queryKey: [...key, i],
            queryFn: () => i,
          })),
          combine,
        },
        queryClient,
      )

      results.push({ n, length: queries.length })

      return (
        <div>
          <span data-testid="n">{n}</span>
          <span data-testid="length">{queries.length}</span>
          <button onClick={() => setN(n + 1)}>Increase</button>
        </div>
      )
    }

    const rendered = render(<Page />)

    expect(rendered.getByTestId('n').textContent).toBe('0')
    expect(rendered.getByTestId('length').textContent).toBe('0')

    fireEvent.click(rendered.getByRole('button', { name: /increase/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByTestId('n').textContent).toBe('1')
    expect(rendered.getByTestId('length').textContent).toBe('1')

    fireEvent.click(rendered.getByRole('button', { name: /increase/i }))
    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByTestId('n').textContent).toBe('2')
    expect(rendered.getByTestId('length').textContent).toBe('2')

    results.forEach((result) => {
      expect(result).toHaveLength(result.n)
    })
  })

  it('should not fetch for the duration of the restoring period when isRestoring is true', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queryFn1 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data1'),
    )
    const queryFn2 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data2'),
    )

    function Page() {
      const results = useQueries({
        queries: [
          { queryKey: key1, queryFn: queryFn1 },
          { queryKey: key2, queryFn: queryFn2 },
        ],
      })

      return (
        <div>
          <div data-testid="status1">{results[0]?.status}</div>
          <div data-testid="status2">{results[1]?.status}</div>
          <div data-testid="fetchStatus1">{results[0]?.fetchStatus}</div>
          <div data-testid="fetchStatus2">{results[1]?.fetchStatus}</div>
          <div data-testid="data1">{results[0]?.data ?? 'undefined'}</div>
          <div data-testid="data2">{results[1]?.data ?? 'undefined'}</div>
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
    expect(rendered.getByTestId('status1')).toHaveTextContent('pending')
    expect(rendered.getByTestId('status2')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus1')).toHaveTextContent('idle')
    expect(rendered.getByTestId('fetchStatus2')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data1')).toHaveTextContent('undefined')
    expect(rendered.getByTestId('data2')).toHaveTextContent('undefined')
    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByTestId('status1')).toHaveTextContent('pending')
    expect(rendered.getByTestId('status2')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus1')).toHaveTextContent('idle')
    expect(rendered.getByTestId('fetchStatus2')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data1')).toHaveTextContent('undefined')
    expect(rendered.getByTestId('data2')).toHaveTextContent('undefined')
    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
  })

  it('should not fetch queries with different durations for the duration of the restoring period when isRestoring is true', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const queryFn1 = vi.fn<() => Promise<string>>(() =>
      sleep(10).then(() => 'data1'),
    )
    const queryFn2 = vi.fn<() => Promise<string>>(() =>
      sleep(20).then(() => 'data2'),
    )

    function Page() {
      const results = useQueries({
        queries: [
          { queryKey: key1, queryFn: queryFn1 },
          { queryKey: key2, queryFn: queryFn2 },
        ],
      })

      return (
        <div>
          <div data-testid="status1">{results[0]?.status}</div>
          <div data-testid="status2">{results[1]?.status}</div>
          <div data-testid="fetchStatus1">{results[0]?.fetchStatus}</div>
          <div data-testid="fetchStatus2">{results[1]?.fetchStatus}</div>
          <div data-testid="data1">{results[0]?.data ?? 'undefined'}</div>
          <div data-testid="data2">{results[1]?.data ?? 'undefined'}</div>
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
    expect(rendered.getByTestId('status1')).toHaveTextContent('pending')
    expect(rendered.getByTestId('status2')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus1')).toHaveTextContent('idle')
    expect(rendered.getByTestId('fetchStatus2')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data1')).toHaveTextContent('undefined')
    expect(rendered.getByTestId('data2')).toHaveTextContent('undefined')
    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(11)
    expect(rendered.getByTestId('status1')).toHaveTextContent('pending')
    expect(rendered.getByTestId('status2')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus1')).toHaveTextContent('idle')
    expect(rendered.getByTestId('fetchStatus2')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data1')).toHaveTextContent('undefined')
    expect(rendered.getByTestId('data2')).toHaveTextContent('undefined')
    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByTestId('status1')).toHaveTextContent('pending')
    expect(rendered.getByTestId('status2')).toHaveTextContent('pending')
    expect(rendered.getByTestId('fetchStatus1')).toHaveTextContent('idle')
    expect(rendered.getByTestId('fetchStatus2')).toHaveTextContent('idle')
    expect(rendered.getByTestId('data1')).toHaveTextContent('undefined')
    expect(rendered.getByTestId('data2')).toHaveTextContent('undefined')
    expect(queryFn1).toHaveBeenCalledTimes(0)
    expect(queryFn2).toHaveBeenCalledTimes(0)
  })

  it('should not fetch the previous keys when a hidden Activity with changed keys is revealed', async () => {
    const key = createKey()
    const queryFn = vi.fn<(filter: string) => Promise<string>>((filter) =>
      sleep(10).then(() => filter),
    )

    function Page({ filter }: { filter: string }) {
      const results = useQueries({
        queries: [
          {
            queryKey: [...key, filter],
            queryFn: () => queryFn(filter),
          },
        ],
      })

      return <div>data: {results[0].data}</div>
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

  it('should not bring back a removed query when it unmounts before an update is delivered', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'first')

    function Page() {
      useQueries({
        queries: [
          { queryKey: key, queryFn: () => 'data', staleTime: Infinity },
        ],
      })
      return null
    }

    const rendered = renderWithClient(queryClient, <Page />)
    queryClient.setQueryData(key, 'second')
    rendered.unmount()
    queryClient.clear()
    await vi.advanceTimersByTimeAsync(0)

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)
  })

  it('should not bring back a removed query when its last render is not committed yet', async () => {
    const key = createKey()
    queryClient.setQueryData(key, 'data')
    const queryFn = vi.fn<() => string>(() => 'new')

    function Page({ logout }: { logout?: () => void }) {
      useQueries({
        queries: [{ queryKey: key, queryFn, staleTime: Infinity }],
      })
      // Runs before the effects of the hook, like an event right after the render
      React.useLayoutEffect(() => logout?.(), [logout])
      return null
    }

    function App() {
      const [page, setPage] = React.useState('first')
      const logout = React.useCallback(() => {
        queryClient.clear()
        setPage('login')
      }, [])
      return page === 'login' ? (
        <div>login</div>
      ) : (
        <>
          <button onClick={() => setPage('last')}>render</button>
          <Page logout={page === 'last' ? logout : undefined} />
        </>
      )
    }

    const rendered = renderWithClient(queryClient, <App />)
    fireEvent.click(rendered.getByRole('button'))
    await vi.advanceTimersByTimeAsync(0)

    expect(rendered.getByText('login')).toBeInTheDocument()
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0)
    expect(queryFn).not.toHaveBeenCalled()
  })
})
