import { createKey, sleep } from '@tanstack/query-test-utils'
import {
  QueryClient,
  QueryClientProvider,
  getQueryData,
  isFetching,
  setQueryData,
  useMutation,
  useQueries,
  useQuery,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { act, render, renderHook } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QueryFunction } from '@tanstack/react-query'

describe('changing the QueryClient', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should reuse fresh provider caches without remounting the component', () => {
    const queryKey = createKey()
    const queryFn = vi.fn<() => Promise<number>>()
    const clients = [new QueryClient(), new QueryClient(), new QueryClient()]
    clients.forEach((client, index) =>
      setQueryData(client, queryKey, index + 1),
    )

    function Page() {
      const { data } = useSuspenseQuery({
        queryKey,
        queryFn,
        staleTime: Infinity,
      })
      const [initial] = React.useState(data)
      return (
        <div>
          initial: {initial}, current: {data}
        </div>
      )
    }

    const page = (client: QueryClient) => (
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>
    )
    const rendered = render(page(clients[0]!))
    expect(rendered.getByText('initial: 1, current: 1')).toBeVisible()

    for (const index of [1, 2, 1, 0]) {
      rendered.rerender(page(clients[index]!))
      expect(
        rendered.getByText(`initial: 1, current: ${index + 1}`),
      ).toBeVisible()
      clients.forEach((client, i) => {
        expect(
          client.getQueryCache().find({ queryKey })!.getObserversCount(),
        ).toBe(i === index ? 1 : 0)
      })
    }
    expect(queryFn).not.toHaveBeenCalled()
  })

  it('should pass the new client to queryFn when the client changes', () => {
    const a = new QueryClient()
    const b = new QueryClient()
    const queryKey = createKey()
    const queryFn = vi.fn<QueryFunction<string>>(() => 'data')

    const { rerender } = renderHook(
      (client: QueryClient) => useQuery({ queryKey, queryFn }, client),
      { initialProps: a },
    )
    expect(queryFn.mock.lastCall?.[0].client).toBe(a)

    rerender(b)
    expect(queryFn.mock.lastCall?.[0].client).toBe(b)
  })

  it.each(['useQuery', 'useQueries'])(
    '%s should isolate an in-flight request when the explicit client changes',
    async (hook) => {
      const a = new QueryClient()
      const b = new QueryClient()
      const queryKey = createKey()
      const queryFn = vi.fn<() => Promise<string>>(() =>
        sleep(10).then(() => 'A'),
      )
      const options = { queryKey, queryFn, staleTime: Infinity }
      setQueryData(b, queryKey, 'B')

      const useData =
        hook === 'useQuery'
          ? (client: QueryClient) => useQuery(options, client).data
          : (client: QueryClient) =>
              useQueries({ queries: [options] }, client)[0].data
      const { result, rerender } = renderHook(useData, { initialProps: a })
      expect(queryFn).toHaveBeenCalledTimes(1)
      rerender(b)
      expect(result.current).toBe('B')
      expect(a.getQueryCache().find({ queryKey })!.getObserversCount()).toBe(0)
      expect(b.getQueryCache().find({ queryKey })!.getObserversCount()).toBe(1)

      await act(() => vi.advanceTimersByTimeAsync(11))
      expect(getQueryData(a, queryKey)).toBe('A')
      expect(result.current).toBe('B')
      setQueryData(b, queryKey, 'updated B')
      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(result.current).toBe('updated B')

      rerender(a)
      expect(result.current).toBe('A')
      expect(queryFn).toHaveBeenCalledTimes(1)
    },
  )

  it('should keep observing the committed client while a switch suspends', async () => {
    const a = new QueryClient()
    const b = new QueryClient()
    const queryKey = createKey()
    setQueryData(a, queryKey, 'A')

    function Page({ client }: { client: QueryClient }) {
      const { data } = useSuspenseQuery(
        {
          queryKey,
          queryFn: () => sleep(10).then(() => 'B'),
          staleTime: Infinity,
        },
        client,
      )
      return <div>{data}</div>
    }

    const rendered = render(<Page client={a} />)
    await act(() =>
      React.startTransition(() => rendered.rerender(<Page client={b} />)),
    )
    expect(isFetching(b)).toBe(1)
    expect(rendered.getByText('A')).toBeVisible()
    setQueryData(a, queryKey, 'updated A')
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(rendered.getByText('updated A')).toBeVisible()
    expect(b.getQueryCache().find({ queryKey })!.getObserversCount()).toBe(0)

    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('B')).toBeVisible()
    expect(a.getQueryCache().find({ queryKey })!.getObserversCount()).toBe(0)
  })

  it('should start idle and mutate on the new client', async () => {
    const a = new QueryClient()
    const b = new QueryClient()
    const onSuccess = vi.fn<() => void>()
    const { result, rerender } = renderHook(
      (client: QueryClient) =>
        useMutation({ mutationFn: () => sleep(10) }, client),
      { initialProps: a },
    )

    result.current.mutate(undefined, { onSuccess })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(result.current.status).toBe('pending')
    rerender(b)
    expect(result.current.status).toBe('idle')
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(result.current.status).toBe('idle')
    expect(onSuccess).not.toHaveBeenCalled()
    expect(a.getMutationCache().getAll()[0]!.state.status).toBe('success')

    result.current.mutate()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(result.current.status).toBe('success')
    expect(a.getMutationCache().getAll()).toHaveLength(1)
    expect(b.getMutationCache().getAll()).toHaveLength(1)
  })
})
