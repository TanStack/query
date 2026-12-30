import {
  QueryClient,
  QueryClientProvider,
  getQueryData,
  useQueryClient,
} from '@tanstack/preact-query'
import {
  QueryClientProvider as FullProvider,
  QueryClient as FullQueryClient,
  useQueryClient as useFullQueryClient,
} from '@tanstack/preact-query/full'
import { createKey } from '@tanstack/query-test-utils'
import { render } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'

describe('full client', () => {
  it('shares one client between both entry points', () => {
    const client = new FullQueryClient()
    const key = createKey()
    client.setQueryData(key, 'cached')

    function Page() {
      const current = useQueryClient()
      const full = useFullQueryClient()
      expect(current).toBe(client)
      expect(full).toBe(current)
      return <span>{getQueryData<string>(current, key)}</span>
    }

    const rendered = render(
      <FullProvider client={client}>
        <Page />
      </FullProvider>,
    )
    expect(rendered.getByText('cached')).toBeInTheDocument()
  })

  it('throws in development when a nested provider supplies a minimal client to the full hook', () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined)

    function Page() {
      useFullQueryClient()
      return null
    }

    expect(() =>
      render(
        <FullProvider client={new FullQueryClient()}>
          <QueryClientProvider client={new QueryClient()}>
            <Page />
          </QueryClientProvider>
        </FullProvider>,
      ),
    ).toThrow('requires a QueryClient from /full')
  })
})
