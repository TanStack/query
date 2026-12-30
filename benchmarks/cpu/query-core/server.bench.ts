// @vitest-environment node
import { QueryClient, dehydrate, query as runQuery } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark } from '../../harness'
import type { DehydratedState } from '@tanstack/query-core'

const issues = range(5, createIssue)
const pageQueries = range(10, (project) => ({
  queryKey: ['issues', 'list', { project }],
  queryFn: () => Promise.resolve(issues),
}))

// A server renders pages: every request creates a client, fetches its queries
// in parallel and dehydrates them. More work per client, fetch or dehydrated
// query shows up here.
benchmark('fetch and dehydrate 10 queries in each of 20 requests', () => {
  let dehydratedQueries = 0
  let lastState: DehydratedState | undefined

  return {
    async run() {
      for (let request = 0; request < 20; request++) {
        const client = new QueryClient({
          defaultOptions: { queries: { staleTime: 60_000 } },
        })
        await Promise.all(
          pageQueries.map((options) => runQuery(client, options)),
        )
        lastState = dehydrate(client)
        dehydratedQueries += lastState.queries.length
      }
    },
    verify() {
      expect(dehydratedQueries).toBe(200)
      expect(lastState?.queries.map((query) => query.state.data)).toEqual(
        range(10, () => issues),
      )
    },
  }
})
