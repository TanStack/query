import { fireEvent, render } from '@solidjs/testing-library'
import * as QueryCore from '@tanstack/query-core'
import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  IsRestoringProvider,
  QueriesObserver,
  QueryCache,
  QueryClient,
  useQueries,
} from '@tanstack/solid-query'
import { createRenderEffect, createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithClient } from './utils'
import type { UseQueryResult } from '@tanstack/solid-query'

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

  it('should return the correct states', async () => {
    const key1 = createKey()
    const key2 = createKey()
    const results: Array<Array<UseQueryResult>> = []

    function Page() {
      const result = useQueries(() => ({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 1),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(100).then(() => 2),
          },
        ],
      }))

      createRenderEffect(() => {
        results.push([{ ...result[0] }, { ...result[1] }])
      })

      return (
        <div>
          <div>
            data1: {String(result[0].data ?? 'null')}, data2:{' '}
            {String(result[1].data ?? 'null')}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(100)
    expect(rendered.getByText('data1: 1, data2: 2')).toBeInTheDocument()

    expect(results).toHaveLength(3)
    expect(results[0]).toMatchObject([{ data: undefined }, { data: undefined }])
    expect(results[1]).toMatchObject([{ data: 1 }, { data: undefined }])
    expect(results[2]).toMatchObject([{ data: 1 }, { data: 2 }])
  })

  it('should not change state if unmounted', async () => {
    const states: Array<UseQueryResult['status']> = []
    const key1 = createKey()

    // We have to mock the QueriesObserver to not unsubscribe
    // the listener when the component is unmounted
    class QueriesObserverMock extends QueriesObserver {
      override subscribe(listener: any) {
        super.subscribe(listener)
        return () => void 0
      }
    }

    vi.spyOn(QueryCore, 'QueriesObserver').mockImplementation(function (
      client: InstanceType<typeof QueryCore.QueryClient>,
      queries: Array<QueryCore.QueryObserverOptions>,
    ) {
      return new QueriesObserverMock(client, queries)
    })

    function Queries() {
      const queries = useQueries(() => ({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 1),
          },
        ],
      }))
      createRenderEffect(() => {
        states.push(queries[0].status)
      })

      return (
        <div>
          <span>queries</span>
        </div>
      )
    }

    function Page() {
      const [mounted, setMounted] = createSignal(true)

      return (
        <div>
          <button onClick={() => setMounted(false)}>unmount</button>
          {mounted() && <Queries />}
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)
    expect(states).toStrictEqual(['pending'])

    fireEvent.click(rendered.getByText('unmount'))
    expect(queryClient.getQueryState(key1)?.status).toBe('pending')

    await vi.advanceTimersByTimeAsync(20)
    expect(queryClient.getQueryState(key1)?.status).toBe('success')
    expect(states).toStrictEqual(['pending'])
  })

  it('should use provided custom queryClient', async () => {
    const key = createKey()
    const queryFn = () => sleep(10).then(() => 'custom client')

    function Page() {
      const queries = useQueries(
        () => ({
          queries: [
            {
              queryKey: key,
              queryFn,
            },
          ],
        }),
        () => queryClient,
      )

      return <div>data: {queries[0].data}</div>
    }

    const rendered = render(() => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByText('data: custom client')).toBeInTheDocument()
  })

  it('should support a combine function that returns a shape other than the results array', async () => {
    const key1 = queryKey()
    const key2 = queryKey()

    function Page() {
      const result = useQueries(() => ({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 1),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(20).then(() => 2),
          },
        ],
        combine: (results) => ({
          data: results.map((queryResult) => queryResult.data),
          pending: results.some((queryResult) => queryResult.isPending),
        }),
      }))

      return (
        <div>
          <div data-testid="data">{JSON.stringify(result.data)}</div>
          <div data-testid="pending">{String(result.pending)}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByTestId('data')).toHaveTextContent('[null,null]')
    expect(rendered.getByTestId('pending')).toHaveTextContent('true')

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByTestId('data')).toHaveTextContent('[1,null]')
    expect(rendered.getByTestId('pending')).toHaveTextContent('true')

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByTestId('data')).toHaveTextContent('[1,2]')
    expect(rendered.getByTestId('pending')).toHaveTextContent('false')
  })

  it('should keep a combine function that returns the results array array-like', async () => {
    const key1 = queryKey()
    const key2 = queryKey()

    function Page() {
      const result = useQueries(() => ({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 1),
          },
          {
            queryKey: key2,
            queryFn: () => sleep(20).then(() => 2),
          },
        ],
        combine: (results) => results,
      }))

      return (
        <div>
          <div data-testid="isArray">{String(Array.isArray(result))}</div>
          <div data-testid="length">{result.length}</div>
          <div data-testid="data">
            {JSON.stringify(result.map((r) => r.data))}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(0)
    expect(rendered.getByTestId('isArray')).toHaveTextContent('true')
    expect(rendered.getByTestId('length')).toHaveTextContent('2')
    expect(rendered.getByTestId('data')).toHaveTextContent('[null,null]')

    await vi.advanceTimersByTimeAsync(20)
    expect(rendered.getByTestId('data')).toHaveTextContent('[1,2]')
  })

  it('should not throw when the shape returned by combine changes', async () => {
    const key1 = queryKey()

    function Page() {
      const [asArray, setAsArray] = createSignal(true)

      const result = useQueries(() => ({
        queries: [
          {
            queryKey: key1,
            queryFn: () => sleep(10).then(() => 1),
          },
        ],
        combine: (
          results,
        ):
          | Array<UseQueryResult<number, Error>>
          | { data: Array<number | undefined> } =>
          asArray()
            ? results
            : { data: results.map((queryResult) => queryResult.data) },
      }))

      return (
        <div>
          <button onClick={() => setAsArray(false)}>to object</button>
          <div data-testid="keys">{Object.keys(result).join(',')}</div>
          <div data-testid="data">
            {JSON.stringify(
              'data' in result ? result.data : (result[0]?.data ?? null),
            )}
          </div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => <Page />)

    await vi.advanceTimersByTimeAsync(10)
    expect(rendered.getByTestId('keys')).toHaveTextContent('0')
    expect(rendered.getByTestId('data')).toHaveTextContent('1')

    fireEvent.click(rendered.getByRole('button', { name: /to object/i }))

    expect(rendered.getByTestId('keys')).toHaveTextContent('data')
    expect(rendered.getByTestId('data')).toHaveTextContent('[1]')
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
      const results = useQueries(() => ({
        queries: [
          { queryKey: key1, queryFn: queryFn1 },
          { queryKey: key2, queryFn: queryFn2 },
        ],
      }))

      return (
        <div>
          <div data-testid="status1">{results[0].status}</div>
          <div data-testid="status2">{results[1].status}</div>
          <div data-testid="fetchStatus1">{results[0].fetchStatus}</div>
          <div data-testid="fetchStatus2">{results[1].fetchStatus}</div>
          <div data-testid="data1">{results[0].data ?? 'undefined'}</div>
          <div data-testid="data2">{results[1].data ?? 'undefined'}</div>
        </div>
      )
    }

    const rendered = renderWithClient(queryClient, () => (
      <IsRestoringProvider value={() => true}>
        <Page />
      </IsRestoringProvider>
    ))

    await vi.advanceTimersByTimeAsync(0)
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
})
