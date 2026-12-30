import { QueryClient, QueryObserver, clear } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { flushMicrotasks, memoryBenchmark } from '../../harness'

const pages = range(100, (page) =>
  range(50, (row) => createIssue(page * 50 + row)),
)

const client = new QueryClient()

// The user has visited many pages and their queries stay in the cache. The
// issues exist before the run, so only the memory of the queries counts. The
// number grows if a query needs more memory or if something keeps the observers.
memoryBenchmark(
  'visit 100 pages, their 5,000 queries stay in the cache',
  () => {
    clear(client)

    return {
      async run() {
        for (const issues of pages) {
          const unsubscribes = issues.map((issue) =>
            new QueryObserver(client, {
              queryKey: ['issues', 'detail', issue.id],
              queryFn: () => Promise.resolve(issue),
            }).subscribe(() => {}),
          )
          await flushMicrotasks()
          unsubscribes.forEach((unsubscribe) => unsubscribe())
        }
      },
      verify() {
        const queries = client.getQueryCache().findAll({ type: 'inactive' })
        expect(queries.map((query) => query.state.data)).toEqual(pages.flat())
      },
    }
  },
)
