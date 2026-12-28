import {
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  dehydrate,
  environmentManager,
  useQuery,
} from '@tanstack/react-query'
import { renderToString } from 'react-dom/server'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'

environmentManager.setIsServer(() => true)

const issues = range(20, createIssue)
const loaderClient = new QueryClient()
for (const issue of issues) {
  loaderClient.setQueryData(['issues', 'detail', issue.id], issue)
}
const state = dehydrate(loaderClient)

function Row({ id }: { id: number }) {
  const { data } = useQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: () => Promise.resolve(createIssue(id)),
    staleTime: 60_000,
  })
  return <li>{data?.title}</li>
}

function Page({ client }: { client: QueryClient }) {
  return (
    <QueryClientProvider client={client}>
      <HydrationBoundary state={state}>
        {issues.map(({ id }) => (
          <Row key={id} id={id} />
        ))}
      </HydrationBoundary>
    </QueryClientProvider>
  )
}

// A server renders a page after a loader has fetched its queries. More work in
// the first render of a hook or in `HydrationBoundary` shows up here.
benchmark('render a page with 20 queries on the server, 8 times', () => {
  let pages: Array<string>

  return {
    run() {
      pages = range(8, () =>
        renderToString(<Page client={new QueryClient()} />),
      )
    },
    verify() {
      const page = issues.map((issue) => `<li>${issue.title}</li>`).join('')
      expect(pages).toEqual(range(8, () => page))
    },
  }
})
