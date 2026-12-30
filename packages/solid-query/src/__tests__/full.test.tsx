import { render } from '@solidjs/testing-library'
import { getQueryData, useQueryClient } from '@tanstack/solid-query'
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient as useFullClient,
} from '@tanstack/solid-query/full'
import { describe, expect, expectTypeOf, it } from 'vitest'

describe('full client', () => {
  it('shares one client between both entry points', () => {
    const client = new QueryClient()
    client.setQueryData(['key'], 'cached')

    function Page() {
      const current = useQueryClient()
      expectTypeOf(current).not.toHaveProperty('setQueryData')
      expect(current).toBe(client)
      expect(useFullClient()).toBe(current)
      return <span>{getQueryData<string>(current, ['key'])}</span>
    }

    const rendered = render(() => (
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>
    ))
    expect(rendered.getByText('cached')).toBeInTheDocument()
  })
})
