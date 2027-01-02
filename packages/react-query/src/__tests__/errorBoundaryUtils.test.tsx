import { createKey, sleep } from '@tanstack/query-test-utils'
import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryCache, QueryClient, useQueries, useQuery } from '..'
import { renderWithClient } from './utils'

// Simulate a context read that unexpectedly returns `undefined`
vi.mock(import('../QueryErrorResetBoundary'), async (importOriginal) => ({
  ...(await importOriginal()),
  useQueryErrorResetBoundary: () => undefined as never,
}))

describe('errorBoundaryUtils', () => {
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

  it('should not crash useQuery when the error reset boundary is missing', async () => {
    const key = createKey()

    function Page() {
      const { data } = useQuery({
        queryKey: key,
        queryFn: () => sleep(10).then(() => 'data'),
        throwOnError: true,
      })
      return <div>{data ?? 'loading'}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data')).toBeInTheDocument()
  })

  it('should not crash useQueries when the error reset boundary is missing', async () => {
    const key = createKey()

    function Page() {
      const [{ data }] = useQueries({
        queries: [
          {
            queryKey: key,
            queryFn: () => sleep(10).then(() => 'data'),
            throwOnError: true,
          },
        ],
      })
      return <div>{data ?? 'loading'}</div>
    }

    const rendered = renderWithClient(queryClient, <Page />)

    expect(rendered.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(11))
    expect(rendered.getByText('data')).toBeInTheDocument()
  })
})
