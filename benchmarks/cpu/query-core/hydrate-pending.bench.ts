import { QueryClient, dehydrate, hydrate } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const pages = range(8, (page) =>
  range(20, (row) => createIssue(page * 20 + row)),
)

// A server does not wait for its queries. It sends them with their promises, so
// that the page can already show the rest. More work to take over a running
// query shows up here.
benchmark('hydrate 8 pages of 20 pending queries', () => {
  const states = pages.map((issues) => {
    const serverClient = new QueryClient()
    for (const issue of issues) {
      void serverClient.query({
        queryKey: ['issues', 'detail', issue.id],
        queryFn: () => Promise.resolve(issue),
      })
    }
    return dehydrate(serverClient, { shouldDehydrateQuery: () => true })
  })
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })

  return {
    async run() {
      for (const state of states) {
        hydrate(client, state)
        await flushMicrotasks()
      }
    },
    verify() {
      expect(states.flatMap(({ queries }) => queries)).toHaveLength(160)
      for (const { state, promise } of states.flatMap(
        ({ queries }) => queries,
      )) {
        expect(state.status).toBe('pending')
        expect(promise).toBeDefined()
      }
      const queries = client.getQueryCache().getAll()
      expect(queries.map((query) => query.state.data)).toEqual(pages.flat())
    },
  }
})
