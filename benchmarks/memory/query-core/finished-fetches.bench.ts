import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { expect } from 'vitest'
import { createIssue, range } from '../../fixtures'
import { flushMicrotasks, memoryBenchmark } from '../../harness'

const issues = range(20, createIssue)

const client = new QueryClient()

// The user opens the same page again and again, and its queries refetch every
// time. The number grows if finished fetches or old observers stay in memory
// until V8 collects the whole heap.
memoryBenchmark(
  'open and leave a page with 20 queries 10 times',
  () => {
    client.clear()

    return {
      async run() {
        for (let visit = 0; visit < 10; visit++) {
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
        expect(queries.map((query) => query.state.data)).toEqual(issues)
        expect(queries.map((query) => query.state.dataUpdateCount)).toEqual(
          range(20, () => 10),
        )
      },
    }
  },
  'minor',
)
