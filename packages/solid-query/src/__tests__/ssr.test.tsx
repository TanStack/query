// @vitest-environment node

import { Match, Switch } from 'solid-js'
import { renderToStringAsync } from 'solid-js/web'
import { describe, expect, it } from 'vitest'
import { QueryClient, QueryClientProvider, queryOptions, useQuery } from '..'

describe('useQuery SSR', () => {
  it('renders the settled result when only status fields are read', async () => {
    const fetchShellData = (slug: string) =>
      queryOptions({
        queryKey: ['shell-data', slug],
        queryFn: () => `ok: ${slug}`,
      })

    function Page() {
      const query = useQuery(() => fetchShellData('/'))

      return (
        <Switch>
          <Match when={query.isPending}>
            <span>PENDING</span>
          </Match>
          <Match when={query.isSuccess}>
            <span>Success: {query.data}</span>
          </Match>
        </Switch>
      )
    }

    const markup = await renderToStringAsync(() => (
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>
    ))

    expect(markup).toContain('Success:')
    expect(markup).toContain('ok: /')
    expect(markup).not.toContain('PENDING')
  })
})
