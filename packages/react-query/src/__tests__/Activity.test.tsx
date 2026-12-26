import { createKey, sleep } from '@tanstack/query-test-utils'
import { act } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  QueryClient,
  useQueries,
  useQuery,
  useSuspenseQueries,
  useSuspenseQuery,
} from '..'
import { renderWithClient, renderWithSuspense } from './utils'

type Options = {
  queryKey: Array<string>
  queryFn: () => Promise<string>
}

describe.each([
  {
    name: 'useQuery',
    useTestQuery: (options: Options) => useQuery(options).data,
  },
  {
    name: 'useSuspenseQuery',
    useTestQuery: (options: Options) => useSuspenseQuery(options).data,
  },
  {
    name: 'useQueries',
    useTestQuery: (options: Options) =>
      useQueries({ queries: [options] })[0].data,
  },
  {
    name: 'useSuspenseQueries',
    useTestQuery: (options: Options) =>
      useSuspenseQueries({ queries: [options] })[0].data,
  },
])('$name with Activity', ({ useTestQuery }) => {
  let queryClient: QueryClient

  beforeEach(() => {
    vi.useFakeTimers()
    queryClient = new QueryClient()
  })

  afterEach(() => {
    queryClient.clear()
    vi.useRealTimers()
  })

  it.each([
    { scenario: 'without a hidden render', hiddenLabel: 'data' },
    { scenario: 'after a hidden render', hiddenLabel: 'updated' },
  ])(
    'should only render on reveal if data changed $scenario',
    async ({ hiddenLabel }) => {
      const key = createKey()
      queryClient.setQueryDefaults(key, {
        staleTime: Infinity,
        refetchOnMount: false,
      })
      queryClient.setQueryData(key, 'a')
      const onRender = vi.fn<() => void>()

      const Page = React.memo(function Page({ label }: { label: string }) {
        const data = useTestQuery({
          queryKey: key,
          queryFn: () => Promise.resolve('a'),
        })
        onRender()
        return (
          <p>
            {label}: {data}
          </p>
        )
      })

      function page(mode: 'visible' | 'hidden', label: string) {
        return (
          <React.Activity mode={mode}>
            <Page label={label} />
          </React.Activity>
        )
      }

      const rendered = renderWithClient(queryClient, page('visible', 'data'))
      expect(rendered.getByText('data: a')).toBeVisible()

      await act(() => rendered.rerender(page('hidden', hiddenLabel)))
      expect(rendered.getByText(`${hiddenLabel}: a`)).not.toBeVisible()
      await queryClient.invalidateQueries({
        queryKey: key,
        refetchType: 'none',
      })
      onRender.mockClear()
      await act(() => rendered.rerender(page('visible', hiddenLabel)))
      expect(rendered.getByText(`${hiddenLabel}: a`)).toBeVisible()
      expect(onRender).not.toHaveBeenCalled()

      await act(() => rendered.rerender(page('hidden', 'data')))
      queryClient.setQueryData(key, 'b')
      await act(() => rendered.rerender(page('visible', 'data')))
      expect(rendered.getByText('data: b')).toBeVisible()
    },
  )

  it('should not fetch the old key when revealed after a hidden key change', async () => {
    const key = createKey()
    const fetched: Array<string> = []

    function Page({ filter }: { filter: string }) {
      const data = useTestQuery({
        queryKey: [...key, filter],
        queryFn: async () => {
          fetched.push(filter)
          await sleep(10)
          return filter
        },
      })

      return <p>data: {data}</p>
    }

    function App({
      mode,
      filter,
    }: {
      mode: 'visible' | 'hidden'
      filter: string
    }) {
      return (
        <React.Activity mode={mode}>
          <React.Suspense fallback="loading">
            <Page filter={filter} />
          </React.Suspense>
        </React.Activity>
      )
    }

    const rendered = await renderWithSuspense(
      queryClient,
      <App mode="visible" filter="a" />,
    )
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data: a')).toBeVisible()

    await act(() => rendered.rerender(<App mode="hidden" filter="b" />))
    // Hidden trees render without running effects. Also let suspense's minimum
    // staleTime elapse so that subscribing to the old key would refetch it.
    await act(() => vi.advanceTimersByTimeAsync(1100))
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: [...key, 'a'] })!
        .getObserversCount(),
    ).toBe(0)
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: [...key, 'b'] })!
        .getObserversCount(),
    ).toBe(0)

    await act(() => rendered.rerender(<App mode="visible" filter="b" />))
    await act(() => vi.advanceTimersByTimeAsync(50))

    expect(rendered.getByText('data: b')).toBeVisible()
    expect(fetched).toContain('b')
    expect(fetched.filter((filter) => filter === 'a')).toStrictEqual(['a'])
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: [...key, 'b'] })!
        .getObserversCount(),
    ).toBe(1)
  })
})
