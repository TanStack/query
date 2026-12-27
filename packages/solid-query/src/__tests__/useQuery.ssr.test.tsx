import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary, Suspense } from 'solid-js'
import { render } from '@solidjs/testing-library'
import { QueryClient } from '@tanstack/query-core'
import { sleep } from '@tanstack/query-test-utils'
import { QueryClientProvider, createQuery } from '..'

vi.mock('solid-js/web', async (importOriginal) => ({
  ...((await importOriginal()) as any),
  isServer: true,
}))

describe('createQuery SSR', () => {
  it('rejects to the error boundary when a server query fails without data', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    function Page() {
      const query = createQuery(() => ({
        queryKey: ['ssr-error'],
        queryFn: async (): Promise<string> => {
          await sleep(10)
          throw new Error('SSR error')
        },
      }))
      return <div>{query.data}</div>
    }
    const rendered = render(() => (
      <QueryClientProvider client={queryClient}>
        <ErrorBoundary fallback={(err) => <div>{err.message}</div>}>
          <Suspense fallback={<div>loading</div>}>
            <Page />
          </Suspense>
        </ErrorBoundary>
      </QueryClientProvider>
    ))
    await vi.waitFor(() =>
      expect(rendered.getByText('SSR error')).toBeInTheDocument(),
    )
  })
})
