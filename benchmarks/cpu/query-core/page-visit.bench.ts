import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { benchmark, flushMicrotasks } from '../../harness'

const pages = range(2, (page) =>
  range(50, (row) => createIssue(page * 50 + row)),
)

// The components of a page load one query each, then the user opens the next
// page. More work to create, fetch or leave a query shows up here.
benchmark('open and leave 2 pages with 50 queries each', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  const notifications = { pending: 0, success: 0, error: 0 }

  return {
    async run() {
      for (const issues of pages) {
        const unsubscribes = issues.map((issue) =>
          new QueryObserver(client, {
            queryKey: ['issues', 'detail', issue.id],
            queryFn: () => Promise.resolve(issue),
          }).subscribe((result) => {
            notifications[result.status]++
          }),
        )
        await flushMicrotasks()
        unsubscribes.forEach((unsubscribe) => unsubscribe())
      }
    },
    verify() {
      const queries = client.getQueryCache().findAll({ type: 'inactive' })
      expect(queries.map((query) => query.state.data)).toEqual(pages.flat())
      expect(notifications).toEqual({ pending: 100, success: 100, error: 0 })
    },
  }
})
